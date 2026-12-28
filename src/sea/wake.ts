import type { GrandPrix } from '../game/grandPrix.ts'
import * as T from 'three/webgpu'
import { float, positionWorld, smoothstep, texture, uniform, vec2 } from 'three/tsl'
import { clamp } from '../shared/math.ts'
import { blink, type DebrisField } from './hazards.ts'
import type { Cutter } from './navigation.ts'

const size = 320
const density = 2.25 // texels per metre
const scale = density / size
const duration = 14
interface Segment {
  x: number
  z: number
  s: number
  c: number
  time: number
  speed: number
  rpm: number
  contact: number
  turn: number
  length: number
}

// The red channel holds aeration. Green stores signed displacement relative
// to still water. Segments keep their original heading as the ship turns.
export function wash(field: DebrisField | null) {
  // On the tsunami, store contact shading and buoy light in the extra channels.
  const channels = field ? 4 : 2
  const data = new Uint8Array(size * size * channels)
  const map = new T.DataTexture(data, size, size, field ? T.RGBAFormat : T.RGFormat)
  map.minFilter = map.magFilter = T.LinearFilter
  const centre = uniform(new T.Vector2())
  const trail: Segment[] = []
  let last = -1

  function stamp(x: number, z: number, r: number, foam: number, lift = 0, shadow = 0, light = 0) {
    const cx = (x - centre.value.x) * density + size / 2 - 0.5
    const cz = (z - centre.value.y) * density + size / 2 - 0.5
    r *= density
    for (let i = Math.max(0, Math.floor(cz - r)); i < Math.min(size, cz + r); i++) {
      const q = (i - cz) ** 2
      for (let j = Math.max(0, Math.floor(cx - r)); j < Math.min(size, cx + r); j++) {
        const a = 1 - ((j - cx) ** 2 + q) / (r * r)
        if (a <= 0) continue
        const index = channels * (i * size + j)
        data[index] = Math.max(data[index], Math.min(255, a * foam))
        if (shadow) data[index + 2] = Math.max(data[index + 2], a * shadow)
        if (light) data[index + 3] = Math.max(data[index + 3], a * a * light)
        if (lift && a * a * Math.abs(lift) > Math.abs(data[index + 1] - 128))
          data[index + 1] = 128 + Math.round(a * a * lift)
      }
    }
  }

  function paint(b: Cutter, fleet?: GrandPrix) {
    if (b.time - last < 0.042 && b.time >= last) return
    if (b.time < last) trail.length = 0
    last = b.time
    data.fill(0)
    for (let i = 0; i < data.length; i += channels) {
      data[i + 1] = 128
    }
    centre.value.set(b.x, b.z)
    const s = Math.sin(b.heading),
      c = Math.cos(b.heading)
    const speed = Math.abs(b.speed)
    const length = b.hull.length * Math.cos(b.pitch)
    const beamScale = b.hull.beam
    // Fill the distance between samples at speed without increasing
    // the texture upload rate or leaving dots on a steep face.
    const from = trail[trail.length - 1] ?? b
    const steps = clamp(Math.ceil(Math.hypot(b.x - from.x, b.z - from.z) / 1.45), 1, 4)
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      trail.push({
        x: from.x + (b.x - from.x) * t,
        z: from.z + (b.z - from.z) * t,
        s,
        c,
        length,
        contact: from.contact + (b.contact - from.contact) * t,
        time: from.time + (b.time - from.time) * t,
        speed: b.speed,
        rpm: b.rpm,
        turn: Math.tanh(b.yawRate * speed * 0.33),
      })
    }
    while (b.time - trail[0].time > duration) trail.shift()
    for (const p of trail) {
      if (Math.abs(p.z - b.z) > 110 || Math.abs(p.x - b.x) > 110) continue
      const age = b.time - p.time
      const decay = p.contact * (1 - age / duration) ** 1.45
      if (decay < 0.008) continue
      const velocity = Math.abs(p.speed)
      const momentum = Math.min(1, velocity * 0.116) * decay
      // Distinct screw wash and displacement waves. The leading ridge
      // travels out along the old beam, followed by a trough and a smaller crest.
      const spread = age * velocity * 0.34
      const origin = (p.speed < 0 ? -7.6 : 4.8) * p.length
      const width = 1.32 + 0.105 * age
      const aft = 10 * p.length + age * p.rpm * 2.7
      for (const side of [-1, 1]) {
        // Each crest retains the helm load it had at launch. The outside
        // shoulder spreads faster and the screw wash trails the old arc.
        const outward = 1 - side * p.turn * 0.38
        const energy = momentum * outward
        const beam = 3.22 * beamScale + spread * outward
        const x = p.x + p.s * origin + side * beam * p.c
        const z = p.z - p.c * origin + side * beam * p.s
        stamp(x, z, width, 246 * energy, 87 * energy)
        stamp(x - side * width * p.c, z - side * width * p.s, width, 80 * energy, -38 * energy)
        if (beam > 6)
          stamp(
            x - side * 2.3 * width * p.c,
            z - side * 2.3 * width * p.s,
            width,
            114 * energy,
            34 * energy,
          )
        const off =
          side * ((b.model === 'orca' ? 2.18 : 1.24) * beamScale + age * 0.32) -
          p.turn * Math.min(3.7, age * 1.54) +
          0.58 * Math.sin(3.8 * p.time + side)
        stamp(
          p.x - aft * p.s + off * p.c,
          p.z + aft * p.c + off * p.s,
          2.15 * beamScale + age * 0.42,
          (184 * Math.sqrt(Math.abs(p.rpm)) + 18 * velocity) * decay,
        )
      }
    }
    // Put rival prop wash and diverging bow waves in the same height
    // and aeration texture as the player. No additional water passes.
    if (fleet)
      for (const r of fleet.rivals) {
        if (Math.abs(r.d + b.z) > 125 || Math.abs(r.x - b.x) > 120) continue
        const sin = Math.sin(r.yaw),
          cos = Math.cos(r.yaw)
        const force = clamp(r.speed / 17, 0.22, 1)
        for (let k = 0; k < 36; k++) {
          const behind = k * 1.43 - 3
          const strength = force * (1 - k / 36) ** 1.6
          const x = r.x - sin * behind,
            z = -r.d + cos * behind
          if (k >= 6) stamp(x, z, 2.2 + k * 0.11, 327 * strength, -62 * strength)
          for (const side of [-1, 1]) {
            const width = side * (2.1 + k * 0.38)
            stamp(x + cos * width, z + sin * width, 1.76 + 0.043 * k, 294 * strength, 83 * strength)
          }
        }
      }
    const power = b.contact * clamp(speed * 0.113 + b.slam * 0.55, 0, 1)
    for (let f = -10; f <= 10; f++) {
      const width = 3.05 - Math.max(0, f - 4) * 0.45
      for (const side of [-1, 1]) {
        const r = side * width * beamScale
        stamp(
          b.x + f * length * s + r * c,
          b.z - f * length * c + r * s,
          1.66 * beamScale + 0.53 * b.slam,
          345 * power,
          f > 4 ? 82 * power : 0,
        )
      }
    }
    if (field)
      for (const h of field.hazards) {
        if (Math.abs(h.x - b.x) > 90 || Math.abs(h.z - b.z) > 90) continue
        const length = h.wreck ? 14 * h.scale : 0
        const age = h.struck < 0 ? 0 : b.time - h.struck
        if (age > 1.2) continue
        const r = (h.wreck ? 7.2 : 4.5) + age * 8
        if (!age && !h.wreck) stamp(h.x, h.z, 11, 0, 0, 0, 52 + 203 * blink(h, b.time))
        for (let i = -length; i <= length; i += 3) {
          stamp(
            h.x + i * Math.sin(h.heading),
            h.z - i * Math.cos(h.heading),
            r,
            (325 + age * 320) * (1 - age * 0.8),
            68,
            age ? 0 : 174,
          )
        }
      }
    map.needsUpdate = true
  }
  const coords = (p: T.Node<'vec2'>) => p.sub(centre).mul(scale).add(0.5)
  const fade = (uv: T.Node<'vec2'>) =>
    smoothstep(0.38, 0.49, uv.x.sub(0.5).abs().max(uv.y.sub(0.5).abs())).oneMinus()
  const uv = coords(positionWorld.xz)
  const sample = (x: number, z: number) => texture(map, uv.add(vec2(x / size, z / size))).g
  const slope = vec2(sample(1, 0).sub(sample(-1, 0)), sample(0, 1).sub(sample(0, -1)))
    .mul(density * 0.5)
    .mul(fade(uv))
  function displacement(p: T.Node<'vec2'>) {
    const uv = coords(p)
    return texture(map, uv)
      .level(float(0))
      .g.sub(128 / 255)
      .mul(fade(uv))
  }
  const wash = texture(map, uv).mul(fade(uv))
  return { paint, displacement, slope, value: wash.r, shadow: wash.b, light: wash.a }
}
