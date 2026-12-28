import { axis, clamp, mix, smooth } from '../shared/math.ts'
import { step } from './navigation.ts'

// Keep a set throttle when the thumb lifts. Moving past full travel shifts
// the anchor so the next correction always starts under the thumb.
export class Helm {
  sensitivity = 1
  drag = 0
  pad: number | undefined
  private held = 0
  private direction = 0
  private tap = 0
  private remaining = 0
  private x = 0
  private y = 0
  private initial = 0
  private vertical = false

  reset() {
    this.pad = undefined
    this.drag = this.held = this.direction = this.remaining = 0
    this.vertical = false
  }

  press(x: number, y: number, power: number) {
    this.x = x
    this.y = y
    this.initial = power
    this.drag = 0
    this.vertical = false
  }

  move(x: number, y: number, width: number, height: number) {
    const range = Math.min(92, width * 0.19) / this.sensitivity
    const dx = clamp(x - this.x, -range, range)
    this.x = x - dx
    const reach = clamp((dx > 0 ? width - this.x : this.x) - 6, 23, range)
    const dy = this.y - y
    this.drag = axis(dx, reach, 4 + 5 * smooth(Math.abs(dy) / 75))
    const dead = 10 + 14 * Math.abs(this.drag)
    if (!this.vertical && Math.abs(dy) < dead) return
    if (!this.vertical) {
      this.y -= Math.sign(dy) * dead
      this.vertical = true
    }
    const travel = clamp(height * 0.28, 94, 156)
    const demand = this.initial + (this.y - y) / travel
    const power = clamp(demand, -0.5, 1)
    this.y += (power - demand) * travel
    // Let the thumb arc a few pixels in a hard turn without easing off full power.
    if (power > 0.95) return 1
    if (power < -0.46) return -0.5
    return Math.abs(power) < 0.043 ? 0 : power
  }

  setPad(position: number) {
    const amount = axis(position, 0.84, 0.035)
    this.pad = Math.sign(amount) * Math.abs(amount) ** (1 / this.sensitivity)
  }

  tapKey(code: string) {
    if (code === 'KeyA' || code === 'ArrowLeft') this.tap = -1
    else if (code === 'KeyD' || code === 'ArrowRight') this.tap = 1
    else return
    this.remaining = 0.065
  }

  steer(direction: number, speed: number, riding: boolean) {
    if (direction !== this.direction) {
      this.held = 0
      this.direction = direction
    }
    this.held += step
    this.remaining -= step
    const fast = smooth(Math.abs(speed) / 21)
    const initial = (0.58 - 0.29 * fast) * this.sensitivity
    const response = smooth((this.held * this.sensitivity) / (riding ? 0.24 : 0.31))
    if (direction) return direction * mix(initial, 1, response)
    return this.pad ?? (this.drag || (this.remaining > 0 ? this.tap * initial : 0))
  }
}
