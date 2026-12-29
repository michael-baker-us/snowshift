import { approach, clamp, smooth } from '../../shared/math.ts'
import type { DriveCommand } from '../types.ts'
import { tick } from './physicsClock.ts'
import type { Sled } from './sled.ts'

// Rotate around the contact normal, independently of the downhill
// velocity and the small pressure adjustments that balance the slide.
export class RailSpin {
  private phase = 0
  private duration = 0
  private halfTurns = 0
  angle = 0
  lead = 0
  change = 0

  reset() {
    this.phase = this.halfTurns = this.angle = this.lead = this.change = 0
  }

  update(s: Sled, input: DriveCommand, remaining: number) {
    if (!this.halfTurns) {
      const direction = input.trick === 'left' ? 1 : input.trick === 'right' ? -1 : 0
      if ((!direction && !input.switchStance) || remaining < 0.4) return
      // Leave room to set the edge. A late spin can still make a 180
      // without speeding through an entire revolution on the last metre.
      const half = !direction || remaining < 0.72
      const steer = Math.abs(s.steer) > 0.2 ? -Math.sign(s.steer) : 0
      const shoulder =
        s.skiing && Math.abs(s.rail.slideAngle) > 0.7 ? -Math.sign(s.rail.slideAngle) : 0
      const side = direction || steer || shoulder || (s.air.switchStance ? -1 : 1)
      this.halfTurns = side * (half ? 1 : 2)
      this.duration = Math.min(remaining, half ? 0.53 : 0.87)
      if (s.skiing && !s.air.switchStance) s.air.switchShoulder = shoulder || side
    }
    this.phase = Math.min(1, this.phase + tick / this.duration)
    this.angle = this.halfTurns * Math.PI * smooth(this.phase)
    this.lead = Math.sign(this.halfTurns) * Math.sin(Math.PI * this.phase)
    if (Math.abs(this.halfTurns) === 1) this.change = smooth((this.phase - 0.1) / 0.78)
    if (this.phase === 1) this.finish(s)
  }

  // A pop or a loss of balance can interrupt a turn. Pick the closest
  // landing stance just ahead of the feet and ease out the residual yaw.
  // Never rewind a completed spin or spend it again as an air trick.
  finish(s: Sled) {
    if (!this.halfTurns) return
    const halves = Math.round(this.angle / Math.PI + 0.14 * this.lead)
    if (Math.abs(halves) === 1) s.air.switchStance = !s.air.switchStance
    this.angle -= halves * Math.PI
    this.phase = this.halfTurns = this.change = 0
  }

  release() {
    this.angle -= clamp(this.angle * 17, -10, 10) * tick
    this.lead = approach(this.lead, 0, 14, tick)
    if (Math.abs(this.angle) + Math.abs(this.lead) < 0.0001) this.reset()
  }
}
