import type { Sled } from '../physics/sled.ts'
import type { Prop, Release, WindMode } from '../types.ts'
import { clamp, mix } from '../../shared/math.ts'

// Gusts travel across the slope. The high canopy sees the open flow.
// Near the ground a porous windbreak forms downstream of each spruce.
export function openWind(
  x: number,
  d: number,
  time: number,
  condition: WindMode = 'variable',
  gale = 0,
) {
  // Positive crosswind blows toward the right of the downhill view.
  if (condition === 'calm') return 0
  if (condition === 'left') return -6.5
  if (condition === 'right') return 6.5
  const front = 1.53 * time - 0.184 * x + 0.063 * d + 0.45 * Math.sin(0.11 * d + 0.41 * time)
  const gust = Math.max(0, Math.cos(front))
  const squall = Math.sin(0.44 * time + 0.051 * d)
  const natural =
    2.35 + 2.85 * squall + 5.9 * gust * gust + 0.61 * Math.sin(3.1 * time + 0.32 * d - 0.39 * x)
  if (condition === 'breeze') return 1.1 + 0.18 * natural
  if (condition === 'gusty') return 5.6 + 0.91 * natural
  return natural + gale * (8.1 - natural * 0.16)
}

const cols = 25,
  rows = 33,
  cell = 2

export class WindField {
  condition: WindMode
  gale: number
  time: number
  x: number
  d: number
  flow: Float32Array
  exposed: Float32Array
  constructor() {
    this.condition = 'variable'
    this.gale = 0
    this.flow = new Float32Array(cols * rows)
    this.exposed = new Float32Array(cols * rows)
    this.time = this.x = this.d = 0
  }
  update(time: number, s: Pick<Sled, 'x' | 'd'>, trees: Prop[]) {
    this.time = time
    this.x = Math.floor(s.x / cell) * cell - 24
    this.d = Math.floor(s.d / cell) * cell - 14
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        this.flow[j * cols + i] = openWind(
          this.x + i * cell,
          this.d + j * cell,
          time,
          this.condition,
          this.gale,
        )
      }
    }
    // Reuse the same gust samples at altitude, before adding tree shelter.
    this.exposed.set(this.flow)
    for (const tree of trees) {
      // Bare birches let most of a gust pass between the branches.
      const density = tree.type === 'Birch' ? 0.18 : 0.61
      const r = tree.scale
      const cx = (tree.x - this.x) / cell,
        cy = (tree.d - this.d) / cell
      // Use a smooth lateral profile, with a longer lee at larger trees.
      for (let j = Math.max(0, Math.ceil(cy - 2 * r)); j <= Math.min(rows - 1, cy + 2 * r); j++) {
        const side = 1 - ((j - cy) / (2 * r)) ** 2
        for (let i = Math.max(0, Math.ceil(cx - 5 * r)); i <= Math.min(cols - 1, cx + 5 * r); i++) {
          const k = j * cols + i
          const downwind = (Math.sign(this.flow[k]) * (i - cx)) / r
          if (downwind < -0.95) continue
          const shelter =
            density *
            side *
            side *
            Math.min(1, 1.05 + downwind * 1.1) *
            (1 - Math.max(0, downwind) * 0.2)
          this.flow[k] *= 1 - shelter
        }
      }
    }
  }
  at(x: number, d: number, above = 0) {
    const u = (x - this.x) / cell,
      v = (d - this.d) / cell
    if (u < 0 || v < 0 || u >= cols - 1 || v >= rows - 1)
      return openWind(x, d, this.time, this.condition, this.gale)
    const i = Math.floor(u),
      j = Math.floor(v),
      k = i + j * cols
    const f = this.flow
    const near = mix(mix(f[k], f[k + 1], u - i), mix(f[k + cols], f[k + cols + 1], u - i), v - j)
    const high = clamp((above - 0.6) / 8, 0, 1)
    if (!high) return near
    const e = this.exposed
    const open = mix(mix(e[k], e[k + 1], u - i), mix(e[k + cols], e[k + cols + 1], u - i), v - j)
    return mix(near, open, high)
  }
}

// Bend at the crown and flex at the outer boughs, with inertia and a
// damped kick when the sled brushes the needles or strikes the trunk.
export function sway(
  p: Prop,
  field: Pick<WindField, 'time' | 'at'>,
  dt: number,
  release: Release | null,
): asserts p is Prop & Required<Pick<Prop, 'bend' | 'flex' | 'charge'>> {
  const time = field.time
  const velocity = field.at(p.x, p.d, 6 * p.scale)
  const phase = p.x * 7.251 + p.d * 2.39
  const gust = Math.abs(velocity)
  const target = velocity * (0.045 + 0.019 * Math.sin(phase))
  p.bend ??= 0
  p.bendRate ??= 0
  p.charge ??= 1
  p.shock ??= 0
  const spring = 4.9 + Math.sin(phase)
  p.bendRate += ((target - p.bend) * spring ** 2 - p.bendRate * spring * 1.14) * dt
  p.bend += p.bendRate * dt
  p.shock *= Math.exp(-dt * 3.7)
  p.charge = Math.min(1, p.charge + dt * 0.022)
  p.flex =
    Math.sin(time * 4.3 + phase) * gust * 0.009 + p.shock * Math.cos((time - (p.touched ?? 0)) * 18)
  // Release once on a rising gust. Snow takes time to collect again.
  if (
    release &&
    gust > 7.55 + Math.cos(phase) * 1.3 &&
    p.charge > 0.87 &&
    Math.abs(p.bendRate) > 0.22
  ) {
    p.charge -= 0.27
    release(p, 0.31, Math.sign(velocity), velocity, false)
  }
}

export function knock(
  p: Prop,
  s: Sled,
  force: number,
  field: Pick<WindField, 'time' | 'at'>,
  release: Release,
) {
  const side = Math.sign(s.x - p.x) || 1
  const wind = field.at(p.x, p.d, 2)
  p.touched = field.time
  p.shock = -side * force
  p.bendRate = (p.bendRate ?? 0) - side * force * 3.4
  const shed = Math.min(p.charge ?? 1, force)
  p.charge = Math.max(0, (p.charge ?? 1) - shed)
  if (shed > 0.04) {
    const k = side === 1 ? 0 : 1
    s.coating[k] = Math.min(1, s.coating[k] + shed * 2.1)
    s.coating[1 - k] = Math.min(1, s.coating[1 - k] + shed * 0.36)
    release(p, shed, side, wind, true)
  }
}

export function resetTree(p: Prop) {
  p.shock = p.bend = p.bendRate = p.flex = p.touched = 0
  p.charge = 1
  p.brushed = false
}
