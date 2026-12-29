import { Vector3 } from 'three/webgpu'
import { approach, clamp, mix, smooth, unit } from '../../shared/math.ts'
import type { Sled } from '../physics/sled.ts'

// The hand guiding the turn responds first. The free hand has more time
// to swing out and catch the rider. Distances are relative to the shoulder.
class ArmSwing {
  private readonly offset = new Vector3()
  private readonly last = new Vector3()
  private follow = 1
  private maxStep = 0
  private ready = false
  elbow = 0
  pole = 0

  update(side: number, board: boolean, lead: number, motion: CarveMotion, dt: number) {
    const { pressure, change, drive, catchWeight, bank } = motion
    const inside = side * pressure
    const reach = Math.max(0, side * change)
    const recover = Math.max(0, -side * change)
    const front = (1 - side * lead) * 0.5
    const guide = board ? front : reach
    this.follow = 1 - Math.exp(-(10 + 6 * guide) * dt)
    this.maxStep = (3.4 + guide) * dt
    let elbow
    if (board) {
      // The front hand points into the new arc. The back hand sweeps
      // across the tail to check rotation, especially if it washes out.
      const sweep = change + 0.45 * bank
      this.offset.set(
        (0.4 * front - 0.25) * sweep + 0.08 * pressure,
        front * (0.11 * drive - 0.08 * sweep) +
          (1 - front) * (0.2 * catchWeight + 0.14 * sweep - 0.09 * drive),
        side * (0.17 * catchWeight + (0.19 * front - 0.1) * drive + 0.06 * Math.abs(pressure)),
      )
      elbow = 0.34 * (front * drive + (1 - front) * catchWeight) - 0.26 * sweep
    } else {
      // Reach with the new inside pole as the old outside ski releases.
      // The other arm opens for balance and the basket trails the wrist.
      const support = Math.max(0, -inside)
      this.offset.set(
        side * (0.073 * catchWeight + 0.068 * support + 0.045 * reach),
        0.095 * recover - 0.105 * reach + 0.07 * support - 0.064 * side * bank,
        0.15 * recover - 0.135 * reach - 0.07 * support + 0.07 * inside,
      )
      elbow = 0.28 * catchWeight + 0.23 * recover - 0.12 * reach
      this.pole = approach(this.pole, 0.29 * recover - 0.38 * reach + 0.14 * support, 8, dt)
    }
    this.elbow = mix(this.elbow, elbow, this.follow)
  }

  // Let a little of the shoulder's motion pass under the hand. Keeping
  // part of the reach shoulder-relative still brings it along in a tuck.
  // Resolve pole plants, grabs and falls afterwards, without any lag.
  followHand(target: Vector3, shoulder: Vector3, room: number, inertia: number) {
    if (!this.maxStep && !this.ready) return
    target.addScaledVector(this.offset, room).addScaledVector(shoulder, inertia)
    if (this.ready) {
      target.sub(this.last).multiplyScalar(this.follow).clampLength(0, this.maxStep).add(this.last)
    }
    this.last.copy(target)
    this.ready = true
    target.addScaledVector(shoulder, -inertia)
  }
}

// Contact and body weight change at different rates. Their difference
// distinguishes initiating, holding and finishing the same steering angle.
export class CarveMotion {
  readonly arms = [new ArmSwing(), new ArmSwing()]
  private carried = 0
  pressure = 0
  change = 0
  drive = 0
  bend = 0
  bank = 0
  catchWeight = 0

  update(s: Sled, gx: number, gd: number, lead: number, absorb: number, dt: number) {
    const [left, right] = s.runners
    const speed = Math.hypot(s.v, s.vx)
    const riding = s.ground && !s.fallen && !s.grind
    const active = riding
      ? smooth((speed - 2) / 8) *
        (1 - s.stride.effort) *
        (1 - s.revert.release) *
        (1 - s.rail.weight) *
        (1 - Math.abs(s.slide))
      : 0
    const split = (right.load - left.load) * (s.board ? 1 : -1)
    const edge = clamp(0.57 * s.steer + 0.43 * split, -1, 1)
    const slope = gx * Math.cos(s.contactYaw) + gd * Math.sin(s.contactYaw)
    const bank = clamp(2.7 * slope + 0.54 * (right.plow - left.plow), -1, 1)
    this.bank = approach(this.bank, active * lead * bank, 7, dt)
    this.pressure = approach(this.pressure, active * lead * edge, 18, dt)
    this.carried = approach(this.carried, this.pressure, mix(12, 4.2 - 1.4 * s.powder, active), dt)
    const transfer = this.pressure - this.carried
    this.change = approach(this.change, active * clamp(2.7 * transfer, -1, 1), 20, dt)

    // Move over the tips to set the edge, then let the feet run ahead
    // as the turn finishes. Soft snow and a rising slope push back.
    const build = Math.abs(this.pressure) - Math.abs(this.carried)
    const attack =
      2.7 * build - 0.35 * Math.abs(this.carried) - active * (0.45 * s.powder + 0.52 * absorb)
    this.drive = approach(this.drive, active * clamp(attack, -1, 1), 12, dt)
    const force = unit((speed * Math.abs(s.turnRate)) / 24) * (1 - 0.7 * s.skid)
    const sink = 0.13 * force + 0.14 * Math.abs(this.carried) - 0.17 * Math.abs(this.change)
    this.bend = approach(this.bend, active * sink, 14, dt)
    const brace =
      0.65 * Math.abs(this.change) +
      0.72 * s.skid +
      0.44 * Math.abs(this.bank) +
      0.6 * Math.abs(absorb) +
      0.6 * s.compression
    this.catchWeight = approach(this.catchWeight, active * unit(brace), 11, dt)
    this.arms[0].update(-1, s.board, lead, this, dt)
    this.arms[1].update(1, s.board, lead, this, dt)
  }
}
