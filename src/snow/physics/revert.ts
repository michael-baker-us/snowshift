import { mix, smooth } from '../../shared/math.ts'
import type { Sled } from './sled.ts'

// A flat-ground 180. Turn the contact patch under the rider, independently
// of the direction of travel. The binding frame changes only at the end.
export class Revert {
  private duration = 0
  private start = 0
  private side = 0
  phase = 0
  angle = 0
  rate = 0
  release = 0

  get active() {
    return !!this.side
  }

  reset() {
    this.phase = this.side = this.angle = this.rate = this.release = 0
  }

  update(s: Sled, request: boolean, dt: number) {
    if (!this.active) {
      if (!request || s.motor || s.fallen || s.grind || !s.ground) return
      const switched = s.air.switchStance
      // Continue a skid already across the slope. From a glide, turn
      // through the heel edge or unwind over the skier's open shoulder.
      // This keeps the trail in view even with a steering key held.
      this.angle = this.start = s.contactYaw - s.yaw
      if (Math.abs(this.start) > 0.17) this.side = Math.sign(this.start)
      else if (s.board) this.side = switched ? -1 : 1
      else this.side = switched ? -s.air.switchShoulder : s.steer > 0.21 ? -1 : 1
      if (!switched) s.air.switchShoulder = this.side
      const pace = smooth(Math.hypot(s.v, s.vx) / 16)
      this.duration = ((s.board ? 0.77 : 0.83) - 0.19 * pace) * (1 - 0.19 * Math.abs(this.start))
    }
    this.phase = Math.min(1, this.phase + dt / this.duration)
    // Extend to free the edges before the feet sweep round, then
    // compress as the new leading ski or binding takes the load.
    this.release = smooth(this.phase / 0.23) * smooth((1 - this.phase) / 0.21)
    const previous = this.angle
    this.angle = mix(this.start, this.side * Math.PI, smooth((this.phase - 0.08) / 0.88))
    this.rate = (this.angle - previous) / dt
    if (this.phase >= 1) {
      s.air.switchStance = !s.air.switchStance
      this.reset()
    }
  }
}
