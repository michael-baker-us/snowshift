import { approach, clamp } from '../shared/math.ts'
import { islands, shore, type Island } from './chart.ts'
import { descend } from './ride.ts'
import { support } from './buoyancy.ts'

// North is -Z, positive helm turns to starboard.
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
  swell: number
  descent = 0
  readonly riding: boolean
  constructor(riding = false, swell = riding ? 1.42 : 1.04) {
    this.riding = riding
    this.swell = swell
    if (riding) {
      this.vz = -16
      this.speed = 16
      this.pitch = -0.23
    }
    const sea = support(this)
    this.y = sea.heave
    this.roll = sea.roll
    this.pitch = sea.pitch
  }
  advance(steer: number, seaState: number, rocks = islands) {
    const dt = step
    this.time += dt
    this.hit = Math.max(0, this.hit - dt)
    this.swell = approach(this.swell, seaState, 0.52, dt)
    this.rudder = approach(this.rudder, clamp(steer, -1, 1), this.riding ? 8 : 4.6, dt)
    this.rpm = approach(this.rpm, clamp(this.throttle, -0.5, 1), 1.55, dt)
    const s = Math.sin(this.heading),
      c = Math.cos(this.heading)
    const sea = support(this)
    if (this.riding) descend(this, dt)
    else this.navigate(sea, rocks, s, c)
    this.speed = this.vx * s - this.vz * c
    this.distance += Math.hypot(this.vx, this.vz) * dt
    // Hydrostatic restoring force and drag relative to the water.
    // The downward acceleration of an unsupported hull is bounded by gravity.
    const force = clamp(
      14.2 * (sea.heave - this.y) + 4.9 * (sea.vy - this.vy) + 1.7 * sea.entry,
      -9.81,
      17,
    )
    this.vy += force * dt
    this.y += this.vy * dt
    const trim = clamp(this.speed * 0.0036, -0.02, 0.045)
    this.pitchRate +=
      ((sea.pitch + trim - this.pitch) * 23 - this.pitchRate * 6.2 + sea.entry * 0.42) * dt
    const bank = this.riding
      ? clamp(this.yawRate * this.speed * 0.006, -0.16, 0.16)
      : this.yawRate * this.speed * 0.075
    this.rollRate += this.riding
      ? ((sea.roll + bank - this.roll) * 34 - this.rollRate * 8.6) * dt
      : ((sea.roll + bank - this.roll) * 14 - this.rollRate * 3.6) * dt
    this.pitch += this.pitchRate * dt
    this.roll += this.rollRate * dt
    this.slam = Math.max(this.slam * Math.exp(-dt * 5), sea.entry)
  }

  private navigate(sea: ReturnType<typeof support>, rocks: Island[], s: number, c: number) {
    const dt = step
    const relativeX = this.vx - sea.vx,
      relativeZ = this.vz - sea.vz
    const lateral = relativeX * c + relativeZ * s
    const ahead = relativeX * s - relativeZ * c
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
  }
}
