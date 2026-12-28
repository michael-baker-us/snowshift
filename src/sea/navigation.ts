import { approach, clamp } from '../shared/math.ts'
import { islands, shore } from './chart.ts'

// Metres, seconds and radians. North is -Z, positive helm turns to starboard.
// Cross seas riding on a longer swell. The second harmonic sharpens
// the crests. The water vertex shader consumes these same coefficients.
export const waves = [
  [84, 0.99, 0.31, 0.4],
  [53, 0.77, -0.21, 2.4],
  [37, 0.53, 0.72, 5.7],
  [26, 0.37, -0.68, 0.7],
  [18, 0.25, 0.09, 3.7],
  [13, 0.19, 1.18, 5.3],
  [10, 0.134, -0.51, 4.5],
  [7.6, 0.111, 0.46, 1.4],
  [5.8, 0.079, -1.17, 3.33],
  [4.4, 0.061, 0.8, 5.25],
  [3.6, 0.05, -0.18, 1.85],
  [2.7, 0.034, 0.24, 0.3],
].map(([length, a, b, phase]) => {
  const k = (Math.PI * 2) / length
  return { a, x: k * Math.sin(b), z: k * Math.cos(b), omega: Math.sqrt(9.81 * k), phase }
})
export function waveHeight(x: number, z: number, t: number, swell: number) {
  let y = 0
  for (const w of waves) {
    const s = Math.sin(w.x * x + w.z * z - w.omega * t + w.phase)
    y += w.a * (s + 0.18 * (s * s - 0.5))
  }
  return y * swell
}

export const step = 1 / 90
export class Cutter {
  x = 0
  z = 0
  y = 0
  vx = 0
  vz = -3.8
  vy = 0
  heading = 0
  yawRate = 0
  pitch = 0
  roll = 0
  pitchRate = 0
  rollRate = 0
  rudder = 0
  throttle = 0.29
  rpm = 0.29
  speed = 3.8
  slam = 0
  hit = 0
  distance = 0
  time = 0
  swell = 1.04
  // Sample at the keel and on both chines. Small ripples at a single
  // point should not throw the entire ship off a crest.
  support() {
    const s = Math.sin(this.heading),
      c = Math.cos(this.heading)
    const sea = (r: number, f: number) =>
      waveHeight(this.x + r * c + f * s, this.z + r * s - f * c, this.time, this.swell)
    const fl = sea(-1.9, 7.3),
      fr = sea(1.9, 7.3),
      al = sea(-2.2, -7.3),
      ar = sea(2.2, -7.3)
    const l = sea(-3, 0),
      r = sea(3, 0)
    const heave = (fl + fr + al + ar + 2 * (l + r)) / 8
    const pitch = Math.atan((fl + fr - al - ar) / 29.2)
    const roll = Math.atan((fr - fl + ar - al + 2 * (r - l)) / 20.2)
    return { heave, pitch, roll }
  }
  constructor() {
    const sea = this.support()
    this.y = sea.heave
    this.roll = sea.roll
    this.pitch = sea.pitch
  }
  advance(steer: number, seaState: number, rocks = islands) {
    const dt = step
    this.time += dt
    this.hit = Math.max(0, this.hit - dt)
    this.swell = approach(this.swell, seaState, 0.52, dt)
    this.rudder = approach(this.rudder, clamp(steer, -1, 1), 4.6, dt)
    this.rpm = approach(this.rpm, clamp(this.throttle, -0.5, 1), 1.55, dt)
    const s = Math.sin(this.heading),
      c = Math.cos(this.heading)
    const lateral = this.vx * c + this.vz * s
    const ahead = this.vx * s - this.vz * c
    // Hull resistance, prop thrust, and lateral keel damping act in
    // the moving frame. Residual sideways speed carries through turns.
    const surge =
      2.28 * this.rpm - 0.062 * ahead - 0.014 * ahead * Math.abs(ahead) - 1.47 * Math.sin(this.pitch)
    const sway = -lateral * (0.76 + 0.13 * Math.abs(lateral)) - 0.91 * Math.sin(this.roll)
    this.vx += (surge * s + sway * c) * dt
    this.vz += (-surge * c + sway * s) * dt
    this.yawRate = approach(this.yawRate, this.rudder * (0.026 * ahead + 0.115 * this.rpm), 1.8, dt)
    this.heading += this.yawRate * dt
    this.x += this.vx * dt
    this.z += this.vz * dt
    // Resolve the bow, midships and stern separately so the hull can
    // glance off a point, pivot away, or back free from a grounding.
    for (const p of rocks) {
      if (
        Math.abs(p.x - this.x) > p.radius * 1.25 + 15 ||
        Math.abs(p.z - this.z) > p.radius * 1.25 + 15
      )
        continue
      for (const f of [-7, 0, 8]) {
        const dx = this.x + s * f - p.x,
          dz = this.z - c * f - p.z
        const a = Math.atan2(dz, dx)
        const gap = Math.hypot(dx, dz) - shore(p, a) - (f === 8 ? 3 : 3.8)
        if (gap >= 0) continue
        const nx = Math.cos(a),
          nz = Math.sin(a)
        this.x -= gap * nx
        this.z -= gap * nz
        const closing = Math.min(0, nx * this.vx + nz * this.vz)
        this.vx -= 1.19 * closing * nx
        this.vz -= 1.19 * closing * nz
        this.yawRate -= 0.006 * f * closing * (nx * c + nz * s)
        if (closing < -1) this.hit = 1.15
      }
    }
    this.speed = this.vx * s - this.vz * c
    this.distance += Math.hypot(this.vx, this.vz) * dt
    const sea = this.support()
    const immersion = sea.heave - this.y
    const force = clamp(immersion * 19 - 6.1 * this.vy, -9.81, 19)
    this.vy += force * dt
    this.y += this.vy * dt
    const trim = clamp(this.speed * 0.0036, -0.02, 0.045)
    this.pitchRate += ((sea.pitch + trim - this.pitch) * 23 - this.pitchRate * 6.2) * dt
    this.rollRate +=
      ((sea.roll + this.yawRate * this.speed * 0.075 - this.roll) * 14 - this.rollRate * 3.6) * dt
    this.pitch += this.pitchRate * dt
    this.roll += this.rollRate * dt
    this.slam = Math.max(this.slam * Math.exp(-dt * 5), clamp((force - 1.65) / 8, 0, 1))
  }
}
