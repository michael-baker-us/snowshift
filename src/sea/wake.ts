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
  turn: number
}

// The red channel holds aeration. Green stores signed displacement relative
// to still water. Segments keep their original heading as the ship turns.
export function wash(field: DebrisField | null, styled = false) {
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

  function paint(b: Cutter) {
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
    trail.push({
      x: b.x,
      z: b.z,
      s,
      c,
      time: b.time,
      speed: b.speed,
      rpm: b.rpm,
      turn: styled ? Math.tanh(b.yawRate * speed * 0.44) : 0,
    })
    while (b.time - trail[0].time > duration) trail.shift()
    for (const p of trail) {
      const age = b.time - p.time
      const decay = (1 - age / duration) ** 1.45
      const velocity = Math.abs(p.speed)
      const momentum = Math.min(1, velocity * 0.116) * decay
      // Distinct screw wash and displacement waves. The leading ridge
      // travels out along the old beam, followed by a trough and a smaller crest.
      const spread = age * velocity * 0.34
      const origin = p.speed < 0 ? -7.6 : 4.8
      const width = 1.32 + 0.105 * age
      const aft = 10 + age * p.rpm * 2.7
      for (const side of [-1, 1]) {
        // Each crest retains the helm load it had at launch. The outside
        // shoulder spreads faster and the screw wash trails the old arc.
        const outward = 1 - side * p.turn * 0.38
        const energy = momentum * outward
        const beam = 3.22 + spread * outward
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
          side * (1.24 + age * 0.32) -
          p.turn * Math.min(3.7, age * 1.54) +
          0.58 * Math.sin(3.8 * p.time + side)
        stamp(
          p.x - aft * p.s + off * p.c,
          p.z + aft * p.c + off * p.s,
          2.15 + age * 0.42,
          (184 * Math.sqrt(Math.abs(p.rpm)) + 18 * velocity) * decay,
        )
      }
    }
    const power = clamp(speed * 0.113 + b.slam * 0.55, 0, 1)
    for (let f = -10; f <= 10; f++) {
      const width = 3.05 - Math.max(0, f - 4) * 0.45
      for (const side of [-1, 1]) {
        const r = side * width
        stamp(
          b.x + f * s + r * c,
          b.z - f * c + r * s,
          1.66 + 0.53 * b.slam,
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
