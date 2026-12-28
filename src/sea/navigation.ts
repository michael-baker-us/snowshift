import { boats, type Boat } from '../game/vehicles.ts'
import { approach, clamp, smooth } from '../shared/math.ts'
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
  vz = -6.4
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
  speed = 6.4
  contact = 1
  slam = 0
  hit = 0
  distance = 0
  time = 0
  swell: number
  descent = 0
  private surface: number
  readonly riding: boolean
  readonly model: Boat
  readonly hull: (typeof boats)[Boat]
  constructor(riding = false, swell = riding ? 1.42 : 1.04, model: Boat = 'kestrel') {
    this.model = model
    this.hull = boats[model]
    this.riding = riding
    this.swell = swell
    if (riding) {
      this.vz = -19
      this.speed = 19
      this.pitch = -0.23
    }
    const sea = support(this)
    this.surface = sea.surface
    this.y = sea.heave
    this.roll = sea.roll
    this.pitch = sea.pitch
  }
  advance(steer: number, seaState: number, rocks = islands) {
    const dt = step
    this.time += dt
    this.hit = Math.max(0, this.hit - dt)
    this.swell = approach(this.swell, seaState, 0.52, dt)
    const unwind = this.rudder * steer <= 0 || Math.abs(steer) < Math.abs(this.rudder)
    this.rudder = approach(this.rudder, clamp(steer, -1, 1), unwind ? 21 : 12, dt)
    const reversing = this.throttle * this.rpm < 0
    this.rpm = approach(this.rpm, clamp(this.throttle, -0.5, 1), reversing ? 6.5 : 3.9, dt)
    const s = Math.sin(this.heading),
      c = Math.cos(this.heading)
    const previous = this.vx * s - this.vz * c
    const sea = support(this)
    if (this.riding) descend(this, dt)
    else this.navigate(sea, rocks, s, c)
    this.speed = this.vx * Math.sin(this.heading) - this.vz * Math.cos(this.heading)
    this.distance += Math.hypot(this.vx, this.vz) * dt
    // Hydrostatic restoring force and drag relative to the water.
    // The downward acceleration of an unsupported hull is bounded by gravity.
    // A planing boat meets crests far faster than the water's orbital
    // velocity. Sample the rise of the waterplane under this moving hull.
    const plane = smooth((Math.abs(this.speed) - 4) / 18)
    const rise = clamp((sea.surface - this.surface) / dt, -7, 7)
    this.surface = sea.surface
    const lift = 0.32 * plane
    const depth = sea.heave + (sea.surface - sea.heave) * plane + lift - this.y
    const relative = sea.vy + plane * (rise - sea.vy) - this.vy
    // Once the propellers clear the crest the old wake keeps expanding.
    // The first new contact throws spray in proportion to the closing speed.
    const contact = 1 - smooth((-depth - 0.12) / (1.12 * this.hull.length))
    const landing = smooth((contact - this.contact) * 9) * smooth((relative - 2) / 8)
    this.contact = contact
    const force = clamp(
      (14.2 + 36 * plane) * depth + (4.9 + 6 * plane) * relative + 1.7 * sea.entry,
      -9.81,
      17 + 39 * plane,
    )
    // The steepest part of a crest passes through the length of the
    // waterplane. Absorb the closing velocity as the keel clears it.
    this.vy = Math.min(this.vy + force * dt, 4.05 + Math.max(0, depth) * 4.2)
    this.y += this.vy * dt
    const keel = sea.surface - 1.45 + 0.82 * plane
    if (this.y < keel) {
      this.y = keel
      this.vy = Math.max(this.vy, Math.min(4, rise))
    }
    const trim =
      clamp(this.speed * 0.003, -0.02, 0.049) +
      clamp((this.speed - previous) / dt, -5, 6) * (this.riding ? 0.001 : 0.004)
    this.pitchRate +=
      ((sea.pitch + trim - this.pitch) * 23 - this.pitchRate * 6.2 + sea.entry * 0.42) * dt
    const bank = this.riding
      ? clamp(this.yawRate * this.speed * 0.006, -0.16, 0.16)
      : clamp(this.yawRate * this.speed * (this.model === 'kestrel' ? 0.021 : -0.016), -0.23, 0.23)
    this.rollRate += this.riding
      ? ((sea.roll + bank - this.roll) * 34 - this.rollRate * 8.6) * dt
      : ((sea.roll + bank - this.roll) * 14 - this.rollRate * 3.6) * dt
    this.pitch += this.pitchRate * dt
    this.roll += this.rollRate * dt
    this.slam = Math.max(this.slam * Math.exp(-dt * 5), sea.entry, landing)
  }

  private navigate(sea: ReturnType<typeof support>, rocks: Island[], s: number, c: number) {
    const dt = step
    const relativeX = this.vx - sea.vx,
      relativeZ = this.vz - sea.vz
    const lateral = relativeX * c + relativeZ * s
    const ahead = relativeX * s - relativeZ * c
    // Hull resistance, prop thrust, and lateral keel damping act in
    // the moving frame. Residual sideways speed carries through turns.
    // More efficient once planing. Reverse thrust primarily stops the
    // hull, with additional transom drag once travelling astern.
    const planing = smooth((ahead - 4) / 10)
    const thrust = 5.8 * this.hull.thrust * this.rpm
    const drag = ahead < 0 ? 0.049 : 0.014 - 0.0045 * planing - 0.005 * (this.hull.thrust - 1)
    const surge =
      thrust -
      0.067 * ahead -
      drag * ahead * Math.abs(ahead) -
      1.25 * Math.sin(this.pitch) -
      0.068 * Math.abs(lateral * this.yawRate)
    const sway =
      -lateral * (1.32 + 0.2 * Math.abs(lateral) + 0.38 * planing) - 0.72 * Math.sin(this.roll)
    this.vx += (surge * s + sway * c) * dt
    this.vz += (-surge * c + sway * s) * dt
    // Prop wash gives authority at the dock. Cap the turn rate as the
    // hull planes and let keel pressure arrest the turn on release.
    const flow = 0.52 * Math.tanh(ahead / 12) + 0.17 * this.rpm
    const turn = this.rudder * flow * this.hull.turn
    const catchTurn = turn * this.yawRate <= 0 || Math.abs(turn) < Math.abs(this.yawRate)
    this.yawRate = approach(this.yawRate, turn, catchTurn ? 7.6 : 4.65, dt)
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
      for (const station of [-7, 0, 8]) {
        const f = station * this.hull.length
        const dx = this.x + s * f - p.x,
          dz = this.z - c * f - p.z
        const a = Math.atan2(dz, dx)
        const gap = Math.hypot(dx, dz) - shore(p, a) - (station === 8 ? 3 : 3.8) * this.hull.beam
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
