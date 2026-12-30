import type { Display } from '../rendering/renderer.ts'
import type { SnowHeight } from '../rendering/renderTypes.ts'
import type { SnowWake } from '../surface/wake.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Sled } from '../physics/sled.ts'
import type { Prop } from '../types.ts'
import * as T from 'three/webgpu'
import { flurries } from './flurries.ts'
import { random } from '../../shared/math.ts'
import { particleFloor, blanket, powderDepth } from '../terrain/heightfield.ts'
import { crystals } from './crystals.ts'
import { mist } from './mist.ts'
import { launch, trackSpray, powderFan } from './spray.ts'
import { clumps } from './clumps.ts'

interface EffectOptions {
  view: T.Frustum
  snowHeight: SnowHeight
  display: Display
  spindrift: T.Texture
  mistScene: T.Scene
  depth?: T.Texture
  ice: T.BufferGeometry
}
interface Debris {
  settled?: boolean
  x: number
  y: number
  d: number
  vx: number
  vy: number
  v: number
  age: number
  len: number
  thick: number
  spin: number
  col: T.Color
}

// Split the ends along the grain. Keep both cut faces light and let the
// instance tint supply the wood, paint or pole colour.
function splinter() {
  const geo = new T.BoxGeometry()
  const pos = geo.attributes.position
  const colors = []
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const cut = Math.abs(geo.attributes.normal.getX(i)) > 0
    pos.setXYZ(i, x + y * 0.18 + z * x * 0.31, y * (0.85 - x * 0.51), z * (0.75 - x * 0.95))
    colors.push(...(cut ? [1, 0.94, 0.77] : y > 0 ? [0.88, 0.77, 0.67] : [0.54, 0.43, 0.39]))
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

export function effects(
  scene: T.Object3D,
  powder: T.Texture,
  weather: Air,
  wake: SnowWake,
  options: EffectOptions,
) {
  const { display, mistScene, ice, spindrift, depth } = options
  const { style, compact: phone } = display
  const dust = mist(mistScene, spindrift, weather, depth, phone, style !== 'original')
  const fragments = clumps(scene, wake, ice, dust.shed, style !== 'original')
  const grains = crystals(scene, display, weather, options.snowHeight)
  let impact = 0
  let trackSide = 0
  const stamp = document.createElement('canvas')
  stamp.width = stamp.height = 128
  const c = stamp.getContext('2d')!
  const fade = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [stop, alpha] of [
    [0, 1],
    [0.5, 0.78],
    [0.78, 0.32],
    [1, 0],
  ])
    fade.addColorStop(stop, 'rgba(255,255,255,' + alpha + ')')
  c.fillStyle = fade
  c.fillRect(0, 0, 128, 128)
  const texture = new T.CanvasTexture(stamp)
  const snow = flurries(scene, weather, wake, powder, texture, phone, style === 'miniature')
  let rand = random(28937)
  const debris = new T.InstancedMesh(
    splinter(),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 }),
    48,
  )
  const chunks: Debris[] = []
  const scratch = new T.Object3D()
  debris.frustumCulled = false
  // The empty pool is compiled before the first impact. Allocate its colour
  // attribute now so the pipeline includes the paint and wood tints.
  debris.setColorAt(0, new T.Color())
  debris.instanceColor!.setUsage(T.DynamicDrawUsage)
  debris.instanceMatrix.setUsage(T.DynamicDrawUsage)
  debris.receiveShadow = true
  debris.count = 0
  scene.add(debris)

  return {
    compile: grains.compile,
    reset() {
      chunks.length = 0
      trackSide = 0
      impact = 0
      rand = random(28937)
      snow.reset()
      grains.reset()
      dust.reset()
      fragments.reset()
    },
    contact(s: Sled, h: number) {
      grains.tick(h)
      const speed = Math.hypot(s.v, s.vx)
      if (s.ground && !s.grind && (speed > 0.3 || impact)) {
        for (let i = 0; i < 2; i++) {
          if (s.skiing && !s.runners[i].load) continue
          // Alternate one blade with one side of the track at 120 Hz.
          // The mobile GPU launch buffer still receives two events per tick.
          const event =
            s.motor && i === trackSide
              ? trackSpray(s, s.runners[i].side, impact)
              : launch(s, s.runners[i], impact)
          if (style !== 'original') powderFan(event, s, impact)
          fragments.emit(event, i, h, impact)
          dust.emit(event, i, h, impact)
          grains.emit(event)
        }
        trackSide = 1 - trackSide
      }
      dust.advance(s, h, weather.flow, wake)
      impact = 0
    },
    hit(p: Prop | null, force: number, s: Sled) {
      impact = Math.max(impact, force)
      if (!p?.broken) return
      const flag = p.type === 'Flag'
      for (let i = 0; i < (flag ? 6 : 20); i++) {
        const plank = i < 6
        const thick = flag ? 0.048 : plank ? 0.07 + 0.04 * rand() : 0.017 + 0.03 * rand()
        chunks.push({
          x: p.x + (rand() - 0.5) * (flag ? 0.08 : 2.7),
          y: p.y + 0.36 + rand() * (flag ? 2.14 : 0.96),
          d: p.d,
          vx: rand() * 15 - 7,
          vy: rand() * 8,
          v: s.v * (0.25 + rand() * 0.68),
          age: 0,
          len: plank ? 0.31 + rand() * (flag ? 0.22 : 0.53) : 0.09 + rand() * 0.24,
          thick,
          spin: rand() * 14 + 4,
          col: new T.Color(
            flag
              ? i % 2
                ? 0xc5331a
                : 0xffefda
              : plank
                ? [0xd8411b, 0xfff5e4, 0x804920][i % 3]
                : 0xce9055,
          ),
        })
      }
    },
    release(tree: Prop, force: number, side: number, velocity: number, contact: boolean) {
      // A glancing pass strips the low branches nearest the sled. A direct
      // impact shakes a second, higher tier loose on the other side.
      const layers = contact && force > 0.48 ? 2 : 1
      for (let i = 0; i < layers; i++) {
        const level = contact ? 1.52 + i * 2.35 : 3.2 + rand() * 3.45
        const dir = i === 0 ? side : -side
        const x = tree.x + dir * (2.14 - level * 0.14) * tree.scale
        const d = tree.d - (contact ? 0.75 : 0.27) * tree.scale
        const y = tree.y + level * tree.scale
        const energy = force / (1 + i)
        dust.release(x, y, d, energy, velocity, dir)
        fragments.release(x, y, d, energy, velocity, dir)
      }
    },
    update(
      s: Sled,
      dt: number,
      time: number,
      playing: boolean,
      camera: T.PerspectiveCamera,
      rush: number,
    ) {
      if (!playing) dust.advance(s, dt, weather.flow, wake)
      grains.update(s, s.wind * 0.49)
      fragments.update(s, dt, weather.flow)
      dust.update(s, camera)
      snow.update(s, dt, time, camera.position, rush, options.view)
      debris.count = 0
      for (let j = chunks.length - 1; j >= 0; j--) {
        const p = chunks[j]
        p.age += dt
        if (p.age > 4 || s.d - p.d > 12 || debris.count === 48) {
          chunks.splice(j, 1)
          continue
        }
        if (!p.settled) {
          p.x += p.vx * dt
          p.vy -= 9.81 * dt
          p.y += p.vy * dt
          p.d += p.v * dt
          const floor =
            particleFloor(p.x, p.d, p.y) + blanket(powderDepth(p.x, p.d)) + wake.offset(p.x, p.d)
          if (p.y < floor && p.vy < 0) {
            p.settled = true
            p.y = floor
          }
        }
        scratch.position.set(p.x, p.y, -p.d)
        scratch.scale
          .set(p.len, p.thick, p.thick * 1.35)
          .multiplyScalar(Math.min(1, (4 - p.age) * 2))
        scratch.rotation.set(
          p.settled ? -0.26 : p.age * p.spin,
          p.vx + Math.min(p.age, 1),
          p.settled ? 0 : p.age * p.vx,
        )
        scratch.updateMatrix()
        debris.setColorAt(debris.count, p.col)
        debris.setMatrixAt(debris.count++, scratch.matrix)
      }
      if (debris.count) debris.instanceMatrix.needsUpdate = debris.instanceColor!.needsUpdate = true
    },
  }
}
