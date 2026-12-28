import { clamp, mix, smooth, unit } from '../shared/math.ts'

// Positions use metres along the descent, offsets are relative to the
// marked trail. Both the renderer and collision checks use these same bodies.
export const escapes = {
  pass: {
    id: 'avalanche',
    kind: 'escape',
    name: 'Avalanche',
    distance: 960,
    marks: [44, 42, 40],
    brief:
      'Outrun the avalanche for 960 m. Dodge ice breaking across the trail and reach the green flares before your lead runs out.',
  },
  plunge: {
    id: 'rockslide',
    kind: 'escape',
    name: 'Rockslide',
    distance: 1440,
    marks: [44, 40, 36],
    brief:
      'Race 1.44 km to the green flares. Watch for boulders bouncing across the road. If the slide catches you, the run ends.',
  },
} as const

// Integrate a linear increase in speed. The front has its own clock, so
// taking a good line buys real time to recover from a collision.
function ramp(t: number, duration: number) {
  if (t <= 0) return 0
  return t < duration ? (t * t) / (2 * duration) : t - duration / 2
}
export function front(snow: boolean, t: number) {
  return snow
    ? -34 + 12 * t + 11 * ramp(t, 12) + 5 * ramp(t - 28, 6)
    : -52 + 17 * t + 17 * ramp(t, 5) + 6 * ramp(t - 30, 6)
}

export type Block = {
  offset: number
  d: number
  height: number
  radius: number
  hit: boolean
}
const routes = [
  // Crossing distance, bank of origin and lateral offset of the largest block.
  [
    [108, -1, 1],
    [216, 1, 3],
    [330, 1, -2],
    [459, -1, -1],
    [582, 1, 2],
    [710, -1, 0],
    [824, 1, -1],
    [903, -1, -2],
  ],
  [
    [154, 1, 1],
    [302, -1, -4],
    [466, -1, 2],
    [598, 1, 0],
    [752, -1, 3],
    [924, 1, -1],
    [1066, -1, -2],
    [1196, 1, 2],
    [1350, 1, -1],
  ],
]

export class Escape {
  readonly snow: boolean
  readonly finish: number
  readonly blocks: Block[] = []
  private readonly crossings: number[][]
  private index = 0
  private start = -1
  private oldOffset = 0
  private oldAir = 0
  distance = 0
  time = 0
  gap: number
  lookingBack = false
  closing = false
  strike = 0
  hitTime = 0
  end = ''

  constructor(snow: boolean) {
    this.snow = snow
    this.finish = (snow ? escapes.pass : escapes.plunge).distance
    this.crossings = routes[snow ? 0 : 1]
    this.gap = -front(snow, 0)
  }

  get pressure() {
    return smooth(1 - this.gap / (this.snow ? 66 : 95))
  }

  get bank() {
    return this.start < 0 ? 0 : this.crossings[this.index][1]
  }

  get warning() {
    if (this.hitTime > 0) return 'Impact'
    if (this.start < 0 || this.blocks.every((b) => b.hit || b.d + b.radius + 2 < this.distance))
      return ''
    return (this.snow ? 'Ice' : 'Rocks') + (this.bank < 0 ? ' from left' : ' from right')
  }

  // Each fall triggers on approach. A slower rider can let the rocks pass,
  // but the pursuing front never waits for them.
  private debris(offset: number, air: number) {
    const row = this.crossings[this.index]
    if (!row) return
    const [cross, side, target] = row
    if (this.start < 0) {
      if (cross - this.distance > (this.snow ? 68 : 108)) return
      this.start = this.time
      for (let i = 0; i < 3; i++) {
        const radius = (this.snow ? 1.28 : 1.62) * [1, 0.64, 0.44][i]
        this.blocks.push({ offset: 0, d: cross, height: 0, radius, hit: false })
      }
    }
    const age = this.time - this.start
    const contact = this.snow ? 2.55 : 2.46
    if (age > 5.2 || this.distance > cross + 33) {
      this.blocks.length = 0
      this.index++
      this.start = -1
      return
    }
    for (let i = 0; i < this.blocks.length; i++) {
      const b = this.blocks[i]
      const t = age - contact - i * 0.29
      const across = this.snow ? 7.5 : 10.8
      b.offset = target - side * (across * t + i * 6.4)
      b.d = cross + t * (this.snow ? 5.4 : 8.1) - i * 3.8
      // Ballistic hops shorten as energy is lost on each bounce.
      const period = (this.snow ? 0.87 : 1.24) - 0.08 * i
      const phase = (age + i * 0.21) % period
      b.height =
        4.905 * phase * (period - phase) * unit(1 - age / 5.2) + 5 * Math.max(0, 1 - age) ** 2
      if (b.hit || this.hitTime > 0) continue
      const width = this.snow ? 0.41 : 0.95
      const dx = Math.max(0, Math.abs(b.offset - offset) - width)
      const dz = Math.max(0, Math.abs(b.d - this.distance) - (this.snow ? 0.65 : 1.82))
      if (
        dx * dx + dz * dz > b.radius ** 2 ||
        air > b.height + b.radius * 1.65 ||
        air + 1.4 < b.height
      )
        continue
      b.hit = true
      this.strike = offset > b.offset ? 1 : -1
      this.hitTime = 1.05
    }
  }

  advance(dt: number, d: number, offset: number, air: number) {
    this.strike = 0
    if (this.end || dt <= 0) return
    const from = this.distance
    const previous = this.gap
    const time = this.time
    // Sweep the path between samples, even on a hitch. Stop at the
    // actual finish crossing so a later catch in the same frame can't win.
    const steps = Math.ceil(dt * 120)
    const finish = d >= this.finish ? clamp((this.finish - from) / (d - from), 0, 1) : 1
    for (let i = 1; i <= steps; i++) {
      const f = Math.min(finish, i / steps)
      this.time = time + f * dt
      this.distance = d >= this.finish && f === finish ? this.finish : mix(from, d, f)
      this.gap = this.distance - front(this.snow, this.time)
      this.hitTime = Math.max(0, this.hitTime - dt / steps)
      this.debris(mix(this.oldOffset, offset, f), mix(this.oldAir, air, f))
      if (this.gap <= 0) this.end = 'Caught'
      else if (d >= this.finish && f === finish) this.end = 'Finished'
      if (this.end) break
    }
    this.closing = this.gap < previous
    this.oldOffset = offset
    this.oldAir = air
  }
}
