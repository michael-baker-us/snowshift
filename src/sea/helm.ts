import { Steering } from '../shared/steering.ts'
import { axis, clamp, mix, smooth } from '../shared/math.ts'
import type { Swipes } from '../shared/swipes.ts'
import { step } from './navigation.ts'

// Integrate the lever on the hull's clock. Changing direction first pulls
// back to neutral faster than opening the throttle.
export function throttleStep(power: number, direction: number) {
  const rate = direction * power < 0 ? 1.85 : 1.22
  return clamp(power + direction * step * rate, -0.5, 1)
}

// Each vertical flick is one lever adjustment. Neutral catches a stroke
// in either direction, so braking near a pot cannot engage reverse.
export function swipePower(power: number, direction: number) {
  const demand = clamp(power + direction * 0.36, -0.5, 1)
  if (demand * power < 0 || Math.abs(demand) < 0.05) return 0
  return demand
}

// Keep a set throttle when the thumb lifts. Moving past full travel shifts
// the anchor so the next correction always starts under the thumb.
export class Helm {
  sensitivity = 1
  drag = 0
  pad: number | undefined
  private readonly steering = new Steering(5 * step)
  private dragging = false
  private x = 0
  private y = 0
  private initial = 0
  private vertical = false

  reset() {
    this.pad = undefined
    this.steering.reset()
    this.dragging = false
    this.drag = 0
    this.vertical = false
  }

  press(x: number, y: number, power: number) {
    this.x = x
    this.y = y
    this.initial = power
    this.dragging = true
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
    this.steering.nudge(this.drag)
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
    this.steering.nudge(this.pad)
  }

  release(control: 'drag' | 'pad', cancelled: boolean) {
    if (control === 'pad') this.pad = undefined
    else {
      this.dragging = false
      this.drag = 0
    }
    if (cancelled) this.steering.reset()
  }

  tapKey(code: string) {
    this.steering.keyDown(code)
  }

  steer(direction: number | undefined, speed: number, riding: boolean, swipes?: Swipes) {
    // At low speed there is less flow over the rudder. Leave it over
    // longer at the dock, but shorten the impulse for wave dodges.
    const fast = smooth(Math.abs(speed) / 21)
    if (direction !== undefined) swipes?.center()
    const swipe = swipes?.sample(step, riding ? 0.83 : mix(1.68, 1.25, fast))
    const touch = this.pad ?? (this.dragging ? this.drag : undefined)
    const tap = this.steering.sample(direction, step, touch)
    const initial = (0.58 - 0.29 * fast) * this.sensitivity
    const response = smooth((this.steering.held * this.sensitivity) / (riding ? 0.24 : 0.31))
    if (direction !== undefined) return direction * mix(initial, 1, response)
    return touch ?? (swipe || tap * initial)
  }
}
