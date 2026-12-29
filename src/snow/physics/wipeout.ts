import { smooth, clamp, unit } from '../../shared/math.ts'

// Time from the first push against the snow to balancing over the feet.
// Steering returns in a crouch, before the legs finish extending.
const pushTime = 0.57
const standTime = 0.56

export class Wipeout {
  remaining = 0
  side = 1
  energy = 0
  roll = 0
  twist = 0
  strike = 0
  fold = 0
  crouch = 0
  private age = 0
  private rate = 0
  private spin = 0
  private touched = false
  private motor = false
  private extending = 0

  start(side: number, normalSpeed: number, spin: number, motor = false) {
    this.motor = motor
    this.side = Math.sign(side) || 1
    this.energy = unit((normalSpeed - 5) / 15)
    this.remaining = motor ? 1.59 + 0.32 * this.energy : 1.74 + 0.24 * this.energy
    this.age = this.strike = this.roll = this.twist = 0
    this.fold = this.crouch = this.extending = 0
    this.rate = motor ? 3.8 + 4.2 * this.energy : 1.08 + 1.6 * this.energy
    this.spin = clamp(this.side * (2.3 + 3.4 * this.energy) + 0.42 * spin, -7, 7)
    this.touched = false
  }

  get down() {
    if (this.motor) return smooth(this.remaining / 0.52)
    return smooth(this.remaining / (pushTime - 0.045))
  }

  get fall() {
    return this.down * smooth(this.age / (this.motor ? 0.23 : 0.31))
  }

  get canRise() {
    return (
      this.touched &&
      this.age >= (this.motor ? 0.47 : 0.55) &&
      this.remaining > (this.motor ? 0.52 : pushTime)
    )
  }

  stand(dt: number) {
    if (!this.extending) return
    this.extending = Math.max(0, this.extending - dt)
    this.crouch = smooth(this.extending / standTime)
  }

  step(dt: number, recover: boolean) {
    this.age += dt
    this.remaining = Math.max(0, this.remaining - dt)
    if (recover && this.canRise) this.remaining = this.motor ? 0.52 : pushTime
    if (!this.motor) {
      this.crouch = smooth((pushTime - this.remaining) / 0.43)
      if (!this.remaining) this.extending = standTime
    }
    this.strike *= Math.exp(-11 * dt)
    // Strike is an impulse for sound and particles. Cloth, limbs and
    // the shoulders compress over the following frames instead.
    this.fold += (this.strike - this.fold) * (1 - Math.exp(-18 * dt))
    const rest = this.motor ? 1.02 : 1.49
    this.twist += this.spin * dt * (this.motor ? 1 : smooth(this.age / 0.142))
    this.spin *= Math.exp(-(this.touched ? 6.5 : 2.8) * dt)
    if (!this.touched) {
      this.rate += dt * (this.motor ? 12 : 14 + 4 * this.energy)
      this.roll += this.rate * dt
      if (this.roll < rest) return false
      this.touched = true
      this.strike = 0.36 + this.energy * 0.6
      this.rate *= this.motor ? -0.36 : 0.35
      return true
    }
    this.rate +=
      ((rest - this.roll) * (this.motor ? 184 : 142) - this.rate * (this.motor ? 10.5 : 15)) * dt
    this.roll += this.rate * dt
    return false
  }
}
