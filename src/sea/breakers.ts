import * as T from 'three/webgpu'
import { instancedDynamicBufferAttribute as dynamic, smoothstep, texture, uv, vec3 } from 'three/tsl'
import { random, unit } from '../shared/math.ts'
import { faceHeight, grade } from './ride.ts'
import { islands, shore } from './chart.ts'
import type { Cutter } from './navigation.ts'
import type { Atmosphere } from './sky.ts'
import { surfaceAt, waveHeight } from './swell.ts'

// Probe a moving neighbourhood, not the whole chart. Emit only during
// run-up. The airborne plume outlives the crest that launched it.
export function breakers(chop: T.Texture, air: Atmosphere, phone: boolean, riding = false) {
  const rand = random(813)
  const count = phone ? 340 : 620
  const positions = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)
  const shapes = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  const style = dynamic<'vec4'>(shapes)
  const mat = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  mat.positionNode = dynamic<'vec3'>(positions)
  mat.scaleNode = style.xy
  mat.rotationNode = style.w
  const radius = uv().sub(0.5).length()
  const grain = texture(chop, uv().mul(0.34)).b
  mat.opacityNode = smoothstep(0.02, 0.49, radius)
    .oneMinus()
    .mul(smoothstep(0.26, 0.78, grain))
    .mul(style.z)
  mat.colorNode = vec3(1.15, 1.21, 1.24).mul(air.ambient)
  const mesh = new T.Sprite(mat)
  mesh.frustumCulled = false
  mesh.count = count
  if (riding) {
    // Seed separate plumes of wind-blown spray across the steep faces.
    // Each patch passes under the boat before it wraps behind the camera.
    const jets = Array.from({ length: count }, () => ({
      x: rand() * 430,
      z: rand() * 430,
      phase: rand(),
      period: 1.7 + rand() * 2,
      up: rand() ** 2 * 9,
      r: 5 + rand() * 13,
    }))
    function update(b: Cutter) {
      for (let i = 0; i < count; i++) {
        const jet = jets[i]
        const t = (b.time / jet.period + jet.phase) % 1
        const x = jet.x + 430 * Math.round((b.x - jet.x) / 430) + t * 6
        const z = jet.z + 430 * Math.round((b.z - 158 - jet.z) / 430) - t * 11
        const d = Math.hypot(x - b.x, z - b.z)
        const pulse = unit((d - 24) / 55) * unit((208 - Math.abs(x - b.x)) / 45) * unit((360 - d) / 75)
        const strength = pulse * unit((grade({ x, z, time: b.time }) - 0.84) * 2.1)
        if (strength === 0) {
          shapes.setXYZW(i, 0, 0, 0, 0)
          continue
        }
        const y = faceHeight(x, z, b) + jet.up * 4 * t * (1 - t)
        positions.setXYZ(i, x, y, z)
        const r = jet.r * (0.6 + t)
        shapes.setXYZW(i, 1.47 * r, r, strength * 0.57 * Math.sin(t * Math.PI), jet.phase * 6 + t)
      }
      positions.needsUpdate = shapes.needsUpdate = true
    }
    return { mesh, update }
  }
  const drops = Array.from({ length: count }, () => ({
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dz: 0,
    age: 2,
    life: 0,
    r: 0,
    up: 0,
    strength: 0,
  }))
  const rocks = islands.flatMap((p) => {
    const n = Math.ceil(p.radius * 0.78)
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * (i + rand())) / n
      const r = shore(p, a) + 2
      const dx = Math.cos(a),
        dz = Math.sin(a)
      return { x: p.x + dx * r, z: p.z + dz * r, dx, dz, previous: 0 }
    })
  })
  let next = 0,
    last = -1
  function emit(
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    strength: number,
    coastal: boolean,
  ) {
    const n = coastal ? 5 : 3
    for (let i = 0; i < n; i++) {
      const p = drops[next]
      next = (next + 1) % count
      const spread = (rand() - 0.5) * 6
      p.x = x + dz * spread
      p.y = y + 0.03
      p.z = z - dx * spread
      p.age = 0
      p.life = (0.49 + rand() * 0.58) * (coastal ? 1.32 : 1)
      p.strength = strength * (coastal ? 0.58 : 0.36)
      p.up = (0.2 + strength * rand()) * (coastal ? 6.1 : 1.25)
      p.dx = dx * (1 + rand() * 2)
      p.dz = dz * (1 + rand() * 2)
      p.r = (1 + rand() * 1.8) * (coastal ? 1.68 : 0.96)
    }
  }
  function update(b: Cutter, dt: number) {
    if (b.time < last || !dt) {
      last = -1
      for (const p of drops) p.age = 2
    }
    if (b.time - last >= 0.11) {
      for (const p of rocks) {
        if ((p.x - b.x) ** 2 + (p.z - b.z) ** 2 > 172 ** 2) continue
        const y = waveHeight(p.x, p.z, b.time, b.swell)
        const impact = unit(((y - p.previous) / Math.max(0.09, b.time - last)) * 0.48) * unit(y * 0.65)
        p.previous = y
        if (impact > 0.23) emit(p.x, y, p.z, p.dx, p.dz, impact, true)
      }
      for (let i = 0; i < (phone ? 90 : 160); i++) {
        const a = rand() * Math.PI * 2,
          r = 12 + rand() * 103
        const w = surfaceAt(b.x + r * Math.cos(a), b.z + r * Math.sin(a), b.time, b.swell)
        const strength = unit((w.compression - 0.126) * 9) * unit(w.y * 0.77)
        if (strength > 0.16) emit(w.x, w.y, w.z, 0.51, 0.86, strength, false)
      }
      last = b.time
    }
    for (let i = 0; i < count; i++) {
      const p = drops[i]
      p.age += dt
      if (p.age >= p.life) {
        shapes.setXYZW(i, 0, 0, 0, 0)
        continue
      }
      const t = p.age / p.life
      const drift = p.age * p.age * air.storm.value * 3
      positions.setXYZ(
        i,
        p.x + p.dx * p.age + drift * 0.63,
        p.y + 4 * t * (1 - t) * p.up,
        p.z + p.dz * p.age + drift,
      )
      const r = p.r * (0.5 + 1.3 * t)
      shapes.setXYZW(i, r * 1.68, r, p.strength * (1 - t), t * 0.37)
    }
    positions.needsUpdate = shapes.needsUpdate = true
  }
  return { mesh, update }
}
