import { smooth } from '../../shared/math.ts'
import type { Sled } from '../physics/sled.ts'

export type IdleMode = 'summit' | 'riding' | 'off'
type Gesture = 'stretch' | 'shift' | 'shrug'

// Ease into and out of a single movement, with a different time for
// the effort and the return. Overlapping pulses keep the knees soft.
function pulse(t: number, start: number, peak: number, end: number) {
  return smooth((t - start) / (peak - start)) * smooth((end - t) / (end - peak))
}

// Randomness is confined to picking a gesture. All joints share its
// clock and side, and neither the controls nor snow contacts are changed.
export class IdleMotion {
  bend = 0
  shift = 0
  shoulder = 0
  glance = 0
  private readonly roll: () => number
  private delay: number
  private elapsed = 0
  private duration = 0
  private release = 0
  private planted = false
  private gesture?: Gesture
  private strength = 0
  private side = 1
  private follow = 0

  constructor(roll = Math.random) {
    this.roll = roll
    this.delay = 1.5 + 1.6 * roll()
  }

  update(s: Sled, dt: number, mode: IdleMode) {
    if (dt <= 0) return
    const speed = mode === 'summit' ? 0 : Math.hypot(s.v, s.vx)
    // Brakes keep a stationary rider planted. Only a moving stop needs
    // the full braking pose, including the last part of a hockey slide.
    const stopped = speed < 0.18
    const coasting =
      speed > 4 &&
      s.brake < 0.04 &&
      Math.abs(s.slide) < 0.05 &&
      Math.abs(s.edge) < 0.12 &&
      s.skid < 0.22
    const calm =
      mode !== 'off' &&
      !s.motor &&
      s.ground &&
      !s.fallen &&
      !s.grind &&
      !s.rail.weight &&
      !s.revert.active &&
      !s.stride.effort &&
      !s.air.preload &&
      !s.air.pop &&
      !s.tumble.crouch &&
      !s.hit &&
      s.coil < 0.04 &&
      s.compression < 0.08 &&
      s.brush < 0.02 &&
      Math.abs(s.steer) < 0.045 &&
      Math.abs(s.turnRate) < 0.25 &&
      (stopped || coasting)

    if (!this.duration) {
      this.elapsed = calm ? this.elapsed + dt : 0
      const wait = this.delay + (stopped ? 0 : 1)
      if (this.elapsed < wait) return
      this.elapsed -= wait
      this.planted = stopped
      this.begin(speed, s.tuck)
    } else if (!calm || this.release || stopped !== this.planted) {
      // Never resume the second half of an interrupted stretch.
      this.release += dt / 0.18
    } else this.elapsed += dt

    const t = this.elapsed / this.duration
    if (t >= 1 || this.release >= 1) {
      this.delay = this.release ? 1.8 + 1.6 * this.roll() : 3.8 + 4.4 * this.roll()
      this.elapsed = this.duration = this.release = 0
      this.bend = this.shift = this.shoulder = this.glance = 0
      return
    }

    const weight = this.strength * (1 - smooth(this.release))
    const side = this.side * weight
    if (this.gesture === 'stretch') {
      // A deeper compression, then a shorter check of the stance.
      const first = pulse(t, 0, 0.26, 0.62)
      const second = this.follow * pulse(t, 0.4, 0.68, 1)
      this.bend = weight * (first + second)
      this.shift = side * 0.22 * (first - second)
      this.shoulder = side * 0.23 * pulse(t, 0.06, 0.39, 0.94)
      this.glance = 0
    } else if (this.gesture === 'shift') {
      const across = pulse(t, 0, 0.27, 0.64)
      const back = this.follow * pulse(t, 0.38, 0.69, 1)
      this.shift = side * (across - back)
      this.bend = weight * (0.44 * across + 0.32 * back)
      this.shoulder = side * (0.67 * pulse(t, 0.06, 0.33, 0.69) - 0.52 * back)
      this.glance = side * 0.47 * pulse(t, 0, 0.2, 0.82)
    } else {
      // Look over, roll one shoulder and let the arm hang loose again.
      this.glance = side * pulse(t, 0, 0.32, 0.94)
      this.shift = side * 0.52 * pulse(t, 0.06, 0.46, 1)
      this.bend = weight * 0.24 * pulse(t, 0.17, 0.59, 0.93)
      this.shoulder = side * (pulse(t, 0.09, 0.33, 0.61) - 0.36 * pulse(t, 0.42, 0.64, 1))
    }
  }

  private begin(speed: number, tuck: number) {
    const pick = this.roll()
    if (this.gesture === 'stretch') this.gesture = pick < 0.6 ? 'shift' : 'shrug'
    else if (this.gesture === 'shift') this.gesture = pick < 0.6 ? 'stretch' : 'shrug'
    else if (this.gesture === 'shrug') this.gesture = pick < 0.5 ? 'shift' : 'stretch'
    else this.gesture = pick < 0.5 ? 'stretch' : pick < 0.85 ? 'shift' : 'shrug'
    this.duration = (this.gesture === 'shrug' ? 1.25 : 1.62) + this.roll() * 0.64
    this.side = this.roll() < 0.5 ? -1 : 1
    this.strength = (0.77 + this.roll() * 0.28) * (1 - 0.39 * smooth(speed / 12)) * (1 - 0.5 * tuck)
    this.follow = 0.54 + this.roll() * 0.32
  }
}
