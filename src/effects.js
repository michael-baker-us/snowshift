import * as T from 'three/webgpu'
import {
  instancedDynamicBufferAttribute,
  positionView,
  smoothstep,
  texture as sample,
  vec3,
  vec2,
  uv,
  mix,
} from 'three/tsl'
import { height, center, random } from './pass.js'
import { crystals } from './crystals.js'
import { mist } from './mist.js'
import { launch } from './spray.js'

import { clumps } from './clumps.js'

export function effects(scene, powder, weather, wake, options) {
  const { renderer, phone, mistScene, ice, spindrift, depth } = options
  const fragments = clumps(scene, wake, ice)
  const dust = mist(mistScene, spindrift, weather, depth, phone)
  const grains = crystals(scene, renderer, weather, phone, options.snowHeight)
  let impact = 0,
    previousWind = 0,
    wind = 0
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
  const max = phone ? 560 : 890
  const position = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3)
  const style = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4)
  const sizes = instancedDynamicBufferAttribute(style)
  const snowflakes = new T.SpriteNodeMaterial({ map: texture, depthWrite: false, transparent: true })
  snowflakes.positionNode = instancedDynamicBufferAttribute(position)
  snowflakes.scaleNode = sizes.xz
  snowflakes.rotationNode = sizes.w
  snowflakes.opacityNode = sizes.y.mul(smoothstep(0.42, 2.3, positionView.z.negate()))
  const glow = mix(vec3(0.54, 0.71, 1.06), vec3(1.73, 1.49, 1.16), weather.sun)
  snowflakes.colorNode = sample(texture).mul(glow.mul(1.22).add(weather.spill))
  const flurries = new T.Sprite(snowflakes)
  flurries.count = max
  flurries.frustumCulled = false
  scene.add(flurries)
  // Shallow spindrift in world space. A moving, stretched second octave breaks
  // up the sheet of blowing snow before it reaches either side of the trail.
  const phase = weather.wind.mul(0.037)
  const veil = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const gustCount = 24
  const seeds = random(414)
  const gustPositions = new T.InstancedBufferAttribute(new Float32Array(gustCount * 3), 3)
  const gustScales = new T.InstancedBufferAttribute(new Float32Array(gustCount * 2), 2)
  const offsets = Array.from({ length: gustCount }, (_, i) => {
    const phase = seeds() * 36
    gustScales.setXY(i, 6 + seeds() * 8, 0.6 + seeds() * 1.21)
    return phase
  })
  veil.positionNode = instancedDynamicBufferAttribute(gustPositions)
  veil.scaleNode = instancedDynamicBufferAttribute(gustScales)
  const gust = new T.Sprite(veil)
  gust.count = gustCount
  gust.frustumCulled = false
  scene.add(gust)
  const wisp = sample(powder, uv().mul(vec2(0.58, 0.16)).sub(vec2(phase, 0))).g
  const swirl = sample(
    powder,
    uv()
      .mul(vec2(1.8, 0.49))
      .sub(vec2(phase.mul(2.3), 0)),
  ).g
  veil.colorNode = glow
  veil.opacityNode = sample(texture, uv())
    .a.mul(smoothstep(1.43, 1.86, wisp.add(swirl)))
    .mul(0.158)
  const rand = random(28937)
  const flakes = Array.from({ length: max }, () => [
    rand() * 23,
    rand() * 14,
    rand() * 22,
    0.007 + rand() ** 5 * 0.026,
    rand() * 6.28,
    rand() * 0.7 + 0.47,
  ])
  const debris = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 48)
  const chunks = []
  const scratch = new T.Object3D()
  debris.frustumCulled = false
  debris.count = 0
  scene.add(debris)

  return {
    reset() {
      chunks.length = 0
      impact = previousWind = wind = 0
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
      dust.advance(s, h, wind, wake)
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
    update(s, dt, time) {
      wind = dt > 0 ? Math.max(-3, Math.min(3, (0.46 * (weather.wind.value - previousWind)) / dt)) : 0
      previousWind = weather.wind.value
      grains.update(s, wind)
      dust.update()
      fragments.update(s, dt)
      for (let i = 0; i < gustCount; i++) {
        const number = Math.floor((s.d - 6 - i * 3) / 72) + 1
        const d = number * 72 + i * 3
        const x = center(d) + ((weather.wind.value + offsets[i]) % 36) - 18
        gustPositions.setXYZ(i, x, height(x, d) + 0.32, -d)
      }
      gustPositions.needsUpdate = true
      let i = 0
      for (const [x, y, z, size, phase, fall] of flakes) {
        position.setXYZ(
          i,
          ((x + weather.wind.value * 0.39 + 0.31 * Math.sin(time * fall * 2.4 + phase) - s.x + 230) %
            23) -
            11.5 +
            s.x,
          ((((y - time * fall - s.y) % 14) + 14) % 14) + s.y - 3,
          ((z + s.d) % 22) - s.d - 14,
        )
        style.setXYZW(
          i++,
          size,
          0.65 + 0.25 * Math.sin(phase + time * 4.6),
          size * (1.24 + 0.021 * s.v),
          0.37 + Math.sin(phase + time) * 0.5,
        )
      }
      flurries.count = i
      style.needsUpdate = position.needsUpdate = true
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
