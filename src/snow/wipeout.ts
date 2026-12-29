import { smooth, clamp, unit } from '../shared/math.ts'

// Motion about the downhill hip. The chassis or shoulder hits the slope
// after the original collision. Use that second impulse for spray and sound.
export class Wipeout {
  remaining = 0
  side = 1
  energy = 0
  roll = 0
  twist = 0
  strike = 0
  private age = 0
  private rate = 0
  private spin = 0
  private touched = false

  start(side: number, normalSpeed: number, spin: number) {
    this.side = Math.sign(side) || 1
    this.energy = unit((normalSpeed - 5) / 15)
    this.remaining = 1.59 + 0.32 * this.energy
    this.age = this.strike = this.roll = this.twist = 0
    this.rate = 3.8 + 4.2 * this.energy
    this.spin = clamp(this.side * (2.3 + 3.4 * this.energy) + 0.42 * spin, -7, 7)
    this.touched = false
  }

  get down() {
    return smooth(this.remaining / 0.52)
  }

  get fall() {
    return this.down * smooth(this.age / 0.23)
  }

  get canRise() {
    return this.touched && this.age >= 0.47 && this.remaining > 0.52
  }

  step(dt: number, motor: boolean, recover: boolean) {
    this.age += dt
    this.remaining = Math.max(0, this.remaining - dt)
    if (recover && this.canRise) this.remaining = 0.52
    this.strike *= Math.exp(-11 * dt)
    const rest = motor ? 1.02 : 1.46
    this.twist += this.spin * dt
    this.spin *= Math.exp(-(this.touched ? 6.5 : 2.8) * dt)
    if (!this.touched) {
      this.rate += dt * (motor ? 12 : 18)
      this.roll += this.rate * dt
      if (this.roll < rest) return false
      this.touched = true
      this.strike = 0.36 + this.energy * 0.6
      this.rate *= motor ? -0.36 : 0.63
      return true
    }
    // A padded jacket compresses and rebounds. A sled rocks back onto
    // the outside ski. Damp each on the same fixed clock as steering.
    this.rate += ((rest - this.roll) * 184 - this.rate * 10.5) * dt
    this.roll += this.rate * dt
    return false
  }
}
