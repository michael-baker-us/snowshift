import { tick } from './physicsClock.ts'
import { smooth, clamp, unit } from '../../shared/math.ts'

// Steering returns once the feet are loaded. The final leg extension
// overlaps the first turn, including after a manual recovery.
const pushTime = 0.57
const standTime = 0.56

export class Wipeout {
  remaining = 0
  side = 1
  energy = 0
  twist = 0
  strike = 0
  fold = 0
  crouch = 0
  age = 0
  impactTime = 1
  private spin = 0
  private touched = false
  private motor = false
  private extending = 0

  start(side: number, normalSpeed: number, spin: number, motor = false) {
    this.motor = motor
    this.side = Math.sign(side) || 1
    this.energy = unit((normalSpeed - 5) / 15)
    this.remaining = motor ? 1.59 + 0.32 * this.energy : 1.74 + 0.24 * this.energy
    this.age = this.strike = this.twist = 0
    this.fold = this.crouch = this.extending = 0
    // Time to hit the snow under angular acceleration. The rider,
    // camera, powder burst and contact sound share this instant.
    const rate = motor ? 3.8 + 4.2 * this.energy : 1.08 + 1.6 * this.energy
    const acceleration = motor ? 12 : 14 + 4 * this.energy
    const angle = motor ? 1.02 : 1.49
    // Match the semi-implicit step used by the contact simulation.
    const initial = rate + 0.5 * acceleration * tick
    this.impactTime =
      (Math.sqrt(initial * initial + 2 * acceleration * angle) - initial) / acceleration
    this.spin = clamp(this.side * (2.3 + 3.4 * this.energy) + 0.42 * spin, -7, 7)
    this.touched = false
  }

  private get push() {
    return this.motor ? 0.52 : pushTime
  }

  get rise() {
    return unit(1 - this.remaining / this.push)
  }

  get down() {
    return smooth(this.remaining / (this.motor ? this.push : this.push - 0.045))
  }

  // The outboard ski touches before the snowmobile finishes banking.
  get dropTime() {
    return this.motor ? 0.23 : this.impactTime
  }

  get fall() {
    return this.down * smooth(this.age / (this.motor ? this.dropTime : 0.31))
  }

  // Start unfolding before control returns. One continuous curve spans
  // the handoff so the body never pauses at the bottom of the squat.
  get extension() {
    const overlap = 0.28
    const left = this.remaining ? this.remaining + standTime : this.extending
    return smooth(1 - left / (standTime + overlap))
  }

  get canRise() {
    return this.touched && this.age >= (this.motor ? 0.47 : 0.55) && this.remaining > this.push
  }

  stand(dt: number) {
    if (!this.extending) return
    this.extending = Math.max(0, this.extending - dt)
    this.crouch = smooth(this.extending / standTime)
  }

  step(dt: number, recover: boolean, grounded: boolean) {
    if (!grounded) {
      // A rail or net can catch the rider well above the landing.
      // Keep turning and reaching, reserving impact and the entire
      // recovery window for actual snow contact.
      this.age += (0.62 * this.dropTime - this.age) * (1 - Math.exp(-3.2 * dt))
      this.twist += this.spin * 0.23 * dt
      this.spin *= Math.exp(-1.35 * dt)
      return false
    }
    this.age += dt
    this.remaining = Math.max(0, this.remaining - dt)
    if (recover && this.canRise) this.remaining = this.push
    this.crouch = smooth((this.push - this.remaining) / 0.43)
    if (!this.remaining) this.extending = standTime
    this.strike *= Math.exp(-11 * dt)
    // The coat and limbs compress over the frames following the strike.
    this.fold += (this.strike - this.fold) * (1 - Math.exp(-18 * dt))
    this.twist += this.spin * dt * (this.motor ? 1 : smooth(this.age / 0.142))
    this.spin *= Math.exp(-(this.touched ? 6.5 : 2.8) * dt)
    if (this.touched || this.age < this.impactTime) return false
    this.touched = true
    this.strike = 0.36 + this.energy * 0.6
    return true
  }
}
