import { approach, smooth } from '../shared/math.ts'
import type { Sled } from './physics.ts'

// One beat per change of support. A distance-only cycle freezes at the
// gate, so step on the simulation clock and use speed to set cadence.
const windup = 1.74

export class Stride {
  effort = 0
  swing = 0
  reach = 0
  rise = 0
  plant = 0
  boardContact = 0
  private beat = windup
  private plantedAt = 0

  reset() {
    this.beat = windup
    this.plant = this.effort = this.swing = this.reach = this.rise = this.boardContact = 0
  }

  update(s: Sled, braking: boolean, dt: number) {
    if (!this.effort && (s.motor || s.v >= 6)) return
    const speed = Math.hypot(s.v, s.vx)
    const pushing =
      s.ground &&
      !s.fallen &&
      !s.grind &&
      !s.revert.active &&
      !braking &&
      !s.motor &&
      (s.board || !s.air.switchStance)
    // Ease out as the glide takes over. Let steering, stopping and
    // preloading for a jump take priority even at walking speed.
    const target = pushing
      ? (0.81 + 0.19 * s.tuck) *
        smooth((4.85 + 1.15 * s.tuck - speed) / 2.85) *
        smooth(1 - 1.45 * Math.abs(s.steer)) *
        smooth(1 - 3 * Math.max(s.brake, s.coil, s.compression, s.slash, Math.abs(s.slide))) *
        (1 - s.tumble.crouch)
      : 0
    this.effort = approach(this.effort, target, target ? 13 : 24, dt)
    if (this.effort < 0.002) {
      this.reset()
      return
    }
    if (target > 0) {
      const cadence = (s.board ? 1.29 : 1.48) + 0.24 * s.tuck + 0.12 * speed
      const next = (this.beat + dt * cadence) % 2
      if (Math.floor(next) !== Math.floor(this.beat)) {
        this.plantedAt = s.travel
        this.plant = next >= 1 ? -1 : 1
      }
      this.beat = next
    }
    const angle = this.beat * Math.PI
    const swing = Math.sin(angle)
    this.swing = swing * this.effort
    this.reach = Math.cos(angle) * this.effort
    this.rise = swing * swing * this.effort
    // Shorten the footprint towards whichever end is still touching.
    if (s.board) this.boardContact = 0.48 * this.rock * (s.air.switchStance ? -1 : 1)
  }

  get rock() {
    return Math.sign(this.swing) * this.rise
  }
  get boardYaw() {
    return 0.165 * this.swing
  }

  // The right foot recovers as the right hand drives the pole back.
  // Both the snow stamp and the binding use these offsets in metres.
  lift(side: number) {
    return side * this.swing > 0 ? 0.157 * this.rise : 0
  }
  spread(side: number) {
    return 0.062 * (this.effort + side * this.reach) - 0.043 * this.rise
  }
  skateYaw(side: number) {
    return -side * (0.125 * this.effort + 0.075 * side * this.reach)
  }
  skateBack(side: number) {
    return 0.216 * side * this.reach
  }

  // The tip stays behind at the plant point until the hand passes
  // the hip or the rider has travelled too far to keep it in reach.
  anchor(side: number, travel: number) {
    const beat = side > 0 ? this.beat : (this.beat + 1) % 2
    if (beat > 1) return smooth((beat - 1.68) / 0.32)
    return smooth((0.81 - beat) / 0.42) * smooth((1.05 - (travel - this.plantedAt)) / 0.53)
  }
  poleBack(side: number, travel: number) {
    return (side === this.plant ? travel - this.plantedAt : 0) - 0.09
  }
}
