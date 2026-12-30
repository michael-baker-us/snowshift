import { approach, clamp, smooth } from '../../shared/math.ts'

// Input sets angular velocity, in radians per second. No term depends on
// the length of the rail, the height of a jump or the next scoring angle.
export class RotationDrive {
  speed = 0
  lead = 0
  private pulse = 0
  private side = 0
  private pivot: number | undefined

  reset() {
    this.speed = this.lead = this.pulse = this.side = 0
    this.pivot = undefined
  }

  // Only an explicit stance change (Z or tap) asks for a destination.
  // Start from the projected stop. A second request cancels the assist.
  switchFeet(angle: number, side: number) {
    const stop = angle + this.speed * 0.11
    const base = Math.round(stop / Math.PI) * Math.PI
    this.pivot = this.pivot !== undefined ? undefined : base + Math.sign(side) * Math.PI
  }

  advance(angle: number, pressure: number, cue: number, limit: number, h: number) {
    if (cue || pressure) this.pivot = undefined
    if (!cue && !pressure && !this.pulse && !this.speed && !this.lead && this.pivot === undefined)
      return 0
    // A flick that starts and ends between samples still gives a small
    // nudge. Never repeat it after a sustained input or a reversal.
    if (cue) {
      this.side = pressure || cue
      this.pulse = 0.064
    }
    const drive = clamp(pressure || (this.pulse > 0 ? this.side : 0), -1, 1)
    this.pulse = Math.max(0, this.pulse - h)
    const before = this.speed
    const checking = drive * before < 0
    const response = checking ? 15 : drive ? 9 : 8.5
    let change = approach(before, drive * limit, response, h) - before
    if (this.pivot !== undefined) {
      const error = this.pivot - angle
      // Critically damped, using the same speed and torque limits as a hold.
      change = (144 * error - 24 * before) * h
      if (Math.abs(error) < 0.005 && Math.abs(before) < 0.05) this.pivot = undefined
    }
    const torque = limit * (checking ? 7.2 : 4.8) * h
    this.speed += clamp(change, -torque, torque)
    const cap = Math.max(limit, Math.abs(before))
    this.speed = clamp(this.speed, -cap, cap)
    if (!drive && this.pivot === undefined && Math.abs(this.speed) < 0.002) this.speed = 0
    // The head and shoulders initiate the turn and unwind before the feet.
    const spot = clamp(0.48 * drive + (0.7 * this.speed) / limit, -1, 1)
    this.lead = approach(this.lead, spot, 14, h)
    if (!this.speed && Math.abs(this.lead) < 0.0001) this.lead = 0
    return (before + this.speed) * 0.5 * h
  }
}

// Blend the rider's gaze through each half turn, in either direction.
// Crossing a scoring boundary never changes the transform of the boots.
export function stanceBlend(angle: number) {
  return smooth(0.5 - 0.5 * Math.cos(angle))
}
