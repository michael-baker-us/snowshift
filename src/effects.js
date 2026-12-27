import * as T from 'three/webgpu'
import { flurries } from './flurries.js'
import { random } from './pass.js'
import { crystals } from './crystals.js'
import { mist } from './mist.js'
import { launch } from './spray.js'
import { clumps } from './clumps.js'

export function effects(scene, powder, weather, wake, options) {
  const { renderer, phone, mistScene, ice, spindrift, depth } = options
  const fragments = clumps(scene, wake, ice)
  const dust = mist(mistScene, spindrift, weather, depth, phone)
  const grains = crystals(scene, renderer, weather, phone, options.snowHeight)
  let impact = 0
  const stamp = document.createElement('canvas')
  stamp.width = stamp.height = 128
  const c = stamp.getContext('2d')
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
  const snow = flurries(scene, weather, wake, powder, texture, phone)
  let rand = random(28937)
  const debris = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 48)
  const chunks = []
  const scratch = new T.Object3D()
  debris.frustumCulled = false
  debris.count = 0
  scene.add(debris)

  return {
    reset() {
      chunks.length = 0
      impact = 0
      rand = random(28937)
      snow.reset()
      grains.reset()
      dust.reset()
      fragments.reset()
    },
    contact(s, h) {
      grains.tick(h)
      const speed = Math.hypot(s.v, s.vx)
      if (s.ground && (speed > 0.3 || impact)) {
        for (let i = 0; i < 2; i++) {
          const event = launch(s, s.runners[i], impact)
          fragments.emit(event, i, h, impact)
          dust.emit(event, i, h, impact)
          grains.emit(event)
        }
      }
      dust.advance(s, h, weather.flow, wake)
      impact = 0
    },
    hit(p, force, s) {
      impact = Math.max(impact, force)
      if (!p?.broken) return
      for (let i = 0; i < 17; i++) {
        chunks.push({
          x: p.x + rand() - 0.5,
          y: p.y + rand() * 1.6,
          d: p.d,
          vx: rand() * 15 - 7,
          vy: rand() * 8,
          v: s.v * (0.25 + rand() * 0.68),
          age: 0,
          len: rand() * 0.76 + 0.16,
          col: [0xfa4514, 0xffffff, 0x673e2b][i % 3],
        })
      }
    },
    release(tree, force, side, velocity, contact) {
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
    update(s, dt, time, playing) {
      if (!playing) dust.advance(s, dt, weather.flow, wake)
      grains.update(s, s.wind * 0.49)
      dust.update()
      fragments.update(s, dt, weather.flow)
      snow.update(s, dt, time)
      debris.count = 0
      for (let j = chunks.length - 1; j >= 0; j--) {
        const p = chunks[j]
        p.age += dt
        if (p.age > 1.35 || debris.count === 48) {
          chunks.splice(j, 1)
          continue
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy -= 13 * dt
        p.d += p.v * dt
        scratch.position.set(p.x, p.y, -p.d)
        scratch.scale.set(p.len, 0.084, 0.15)
        scratch.rotation.set(p.age * 7, p.vx + p.age, p.age * p.vx)
        scratch.updateMatrix()
        debris.setColorAt(debris.count, new T.Color(p.col))
        debris.setMatrixAt(debris.count++, scratch.matrix)
      }
      if (debris.count) debris.instanceMatrix.needsUpdate = debris.instanceColor.needsUpdate = true
    },
  }
}
