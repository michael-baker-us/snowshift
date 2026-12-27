// Horizontal metres downhill are d = -world.z. Heights in metres.
export const clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a))
export const mix = (a, b, t) => a + (b - a) * t
export const approach = (a, b, rate, dt) => mix(a, b, 1 - Math.exp(-rate * dt))
export const center = (d) => 6 * Math.sin(d * 0.019) - 3 * Math.sin(d * 0.034) + 8 * Math.sin(d * 0.008)
const sq = (x) => x * x
export function height(x, d) {
  const u = x - center(d)
  const edge = Math.max(0, Math.abs(u) - 7.8)
  const bank = ((edge * edge) / (20 + edge)) * 0.54 * (1 + 0.37 * Math.sin(0.07 * d + 0.11 * x))
  const swell =
    0.96 * Math.sin(d * 0.071) +
    0.5 * Math.cos(d * 0.143 + 0.095 * x) +
    0.2 * Math.sin(x * 0.41 + d * 0.203)
  // Repeated, staggered wind lips with a steeper downhill face.
  const n = Math.floor((d + 12) / 64)
  const t = d - 64 * n
  const lip =
    n > 0 && Math.abs(t) < 12
      ? 2.15 * Math.exp(-sq(t / (t > 0 ? 3 : 6)) - sq((u - 4.8 * Math.sin(n * 3.9)) / 4.8))
      : 0
  return (
    -0.315 * d + swell + bank + lip + 0.045 * Math.sin(0.8 * x + 0.4 * d) * Math.sin(0.39 * x - 0.43 * d)
  )
}
export function grade(x, d) {
  return [
    (height(x + 0.62, d) - height(x - 0.62, d)) / 1.24,
    (height(x, d + 0.94) - height(x, d - 0.94)) / 1.88,
  ]
}
export function random(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}

export const length = 72
export function section(index) {
  const rand = random(92573 + index * 829)
  const base = index * length,
    props = []
  function add(type, u, t, scale = 1, yaw = 0) {
    const d = base + t,
      x = center(d) + u
    const p = { type, x, d, y: height(x, d), scale, yaw }
    props.push(p)
    return p
  }
  if (index === 0) {
    add('Lodge', 12, 26, 1.04, -0.48)
    add('Spruce', -9.7, 7, 1.27)
    add('Spruce', 10.8, 8, 1.15)
    add('Spruce', -8.8, 21, 0.85)
    add('Rock', -6.8, 18, 1.53)
    add('Rock', -5.4, 19, 0.69)
    add('Rock', 8.4, 12, 1.19)
    add('Fence', 4.7, 40, 1, -0.15)
    add('Rock', -2.6, 53, 1.5)
  } else if (index > 0) {
    if (index % 3 !== 1) {
      const side = index % 2 === 0 ? -1 : 1
      add('Lodge', side * 12, 32, 0.9 + rand() * 0.32, -side * 0.48)
    }
    for (let t = 9; t < 68; t += 16 + rand() * 7) {
      const u = (rand() - 0.5) * 15
      const type = rand()
      if (type < 0.32) add('Fence', u, t, 1, rand() * 0.6 - 0.3)
      else if (type < 0.62) add('Spruce', u, t, 0.61 + rand() * 0.34)
      else {
        add('Rock', u, t, 1.1 + rand() * 0.87, rand() * 6)
        add('Rock', u + 1.2, t + 0.45, 0.8, rand() * 6)
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const t = i * 24 + (index === 0 ? 7 : 5)
      add('Flag', side * (index === 0 && i === 0 ? 5.7 : 8.25), t, 1, side === 1 ? Math.PI : 0)
    }
    for (let i = 0; i < 47; i++) {
      const t = rand() * length,
        u = side * (9.6 + rand() ** 1.35 * 26)
      if (index === 0 && t < 9) continue
      const x = center(t + base) + u
      if (props.some((p) => sq(p.x - x) + sq(p.d - t - base) < (p.type === 'Lodge' ? 47 : 10))) continue
      add(i % 7 ? 'Spruce' : 'Rock', u, t, 0.6 + rand() * (i % 7 ? 0.94 : 2.6), rand() * 6)
    }
  }
  return props
}

export const tick = 1 / 120
export class Sled {
  constructor() {
    Object.assign(this, {
      x: 0,
      d: 0,
      y: height(0, 0),
      vx: 0,
      v: 0,
      vy: 0,
      steer: 0,
      roll: 0,
      yaw: 0,
      pitch: Math.atan(grade(0, 0)[1]),
      ground: true,
      hit: 0,
      compression: 0,
      travel: 0,
    })
  }
  step(input, props, impact) {
    const h = tick
    const [gx, gd] = grade(this.x, this.d)
    const g = 9.81
    this.steer = approach(this.steer, input.turn, 10, h)
    this.hit = Math.max(0, this.hit - h)
    this.compression *= Math.exp(-h * 9)
    if (this.ground) {
      // Project gravity onto the slope. Runners resist lateral slip.
      const gravity = g / (1 + gx * gx + gd * gd)
      const a = -gd * gravity - 0.055 - 0.0024 * this.v * this.v - (input.brake ? 10 : 0)
      // A low-speed assist lets the sled start on the uphill face of a lip.
      this.v = Math.max(0, this.v + h * (input.brake ? a : Math.max(a, 2 - this.v)))
      const target = this.steer * Math.min(15, this.v * 0.66)
      const grip = clamp((target - this.vx) * 3.5, -21, 21)
      this.vx += h * (grip - gx * gravity * 1.45 * Math.min(1, this.v))
      this.v *= Math.exp(-h * 0.005 * Math.abs(this.vx))
      this.vy = gx * this.vx + gd * this.v
    } else this.vy -= h * g
    const previousX = this.x
    this.d += h * this.v
    this.x += h * this.vx
    this.y += h * this.vy
    // Deep powder beyond the piste pushes the sled back down the bank.
    const offset = this.x - center(this.d)
    if (Math.abs(offset) > 10) {
      const s = Math.sign(offset)
      this.vx -= s * h * 30 * (Math.abs(offset) - 10)
      if (Math.abs(offset) > 12.4) {
        this.x = center(this.d) + s * 12.4
        this.vx = -s * Math.abs(this.vx) * 0.4
      }
    }
    const floor = height(this.x, this.d)
    const gap = this.y - floor
    if (gap <= 0.00063) {
      const landing = gx * this.vx + gd * this.v - this.vy
      if (!this.ground && landing > 1.4) {
        this.compression = Math.min(1, landing * 0.12)
        impact(null, this.compression)
      }
      this.ground = true
      this.y = floor
    } else this.ground = false
    this.travel += h * Math.hypot(this.v, this.vx, this.vy)
    const yaw = Math.atan2(-this.vx, Math.max(this.v, 5))
    this.yaw = approach(this.yaw, yaw, 7, h)
    this.pitch = approach(
      this.pitch,
      Math.atan(this.ground ? gd * Math.cos(yaw) - gx * Math.sin(yaw) : this.vy / Math.max(4, this.v)),
      this.ground ? 14 : 4,
      h,
    )
    this.roll = approach(
      this.roll,
      Math.atan(gx * Math.cos(yaw) + gd * Math.sin(yaw)) - this.steer * 0.056,
      8,
      h,
    )
    for (const p of props) {
      if (p.broken || Math.abs(p.d - this.d) > 6) continue
      const dx = this.x - p.x,
        dd = p.d - this.d
      const fence = p.type === 'Fence' || p.type === 'Flag'
      if (fence) {
        if (
          Math.abs(dx) < (p.type === 'Flag' ? 1.04 : 2.52) &&
          Math.abs(dd) < 1.16 &&
          this.y < p.y + 1.48
        ) {
          p.broken = true
          this.v *= 0.94
          impact(p, 0.44)
        }
        continue
      }
      const stone = p.type === 'Rock',
        lodge = p.type === 'Lodge'
      const r = (stone ? 0.93 : lodge ? 3.9 : 0.34) * p.scale + 0.97
      if (sq(dx) + sq(dd) > r * r || (stone && this.y > p.y + 1.06 * p.scale)) continue
      // Resolve lateral overlap even during the impact cooldown. Route around
      // the inner edge of obstacles near the banks to avoid trapping a runner.
      const local = p.x - center(p.d)
      const sign = Math.abs(local) + r > 11.3 ? -Math.sign(local) : dx >= 0 ? 1 : -1
      const separation = Math.sqrt(Math.max(0, r * r - dd * dd))
      this.x = clamp(p.x + sign * separation, previousX - 21 * h, previousX + 21 * h)
      this.y = Math.max(this.y, height(this.x, this.d))
      if (dd < 0 || this.hit > 0 || p.struck) continue
      p.struck = true
      this.v *= 0.57
      this.vx = sign * Math.max(6, Math.abs(this.vx) * 0.7)
      this.hit = 0.48
      impact(p, 0.97)
    }
  }
}
