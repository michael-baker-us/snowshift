import { tick } from './physicsClock.ts'
import { smooth, clamp, unit } from '../../shared/math.ts'
import type { Sled } from './sled.ts'

// Steering returns once the feet are loaded. The final leg extension
// overlaps the first turn, including after a manual recovery.
const pushTime = 0.57
const standTime = 0.56
const rollThreshold = 11.9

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
  roll = 0
  tuck = 0
  private rollRate = 0
  private impulse = 0
  private rollingOver = false
  private recoveryQueued = false
  private spin = 0
  private touched = false
  private motor = false
  private extending = 0

  start(s: Sled, side: number, normalSpeed: number, speed: number) {
    const { motor, turnRate } = s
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
    this.spin = clamp(this.side * (2.3 + 3.4 * this.energy) + 0.42 * turnRate, -7, 7)
    // The snag pitches the hips over the leading shoulder. A head-on
    // stop loses most of its travel, a glancing blow carries it through.
    this.roll = this.rollRate = this.tuck = 0
    const drive = (0.54 * speed + 0.23 * normalSpeed) * unit(speed / 3)
    this.impulse = motor ? 0 : drive * (1 - 0.12 * s.powder + 0.06 * s.ice)
    this.rollingOver = this.impulse >= rollThreshold
    if (this.rollingOver) {
      this.impulse = rollThreshold + 1.74 * unit((this.impulse - rollThreshold) / 6)
      // Pitch downhill unless the obstacle has thrown us back uphill.
      if (s.v > 0) this.spin *= -0.78
    }
    this.recoveryQueued = false
    this.touched = false
  }

  private rollStep(dt: number) {
    if (!this.impulse) return false
    // Spread the angular impulse over the first compressing contact.
    const elapsed = this.age - this.impactTime
    if (elapsed < -0.045) return false
    if (elapsed < 0.03) this.rollRate += (this.impulse * dt) / 0.075
    if (this.rollingOver) {
      this.rollRate -= (7.8 * Math.sin(this.roll) + 1.08 * this.rollRate) * dt
    } else {
      // A glancing roll rocks back onto the same side. Once the gear
      // bites again it arrests the body more quickly than loose snow.
      const caught = this.impulse >= rollThreshold
      this.rollRate -=
        (caught ? 48 * this.roll + 9.1 * this.rollRate : 24 * this.roll + 6 * this.rollRate) * dt
    }
    this.roll += this.rollRate * dt
    // Keep the feet drawn in through contact. They open more slowly
    // than the torso as the bindings come back under the hips.
    if (this.rollingOver) this.tuck = smooth((this.roll - Math.PI) / 1.12)
    else if (this.roll > -0.88) this.tuck *= Math.exp(-dt * 5.4)
    if (!this.rollingOver || this.roll < 4.35) return false
    this.rollingOver = false
    // Rebase by a whole turn. The get-up can now ease out the residual
    // rock without ever rewinding a somersault.
    this.roll -= 2 * Math.PI
    this.strike = 0.22 + 0.22 * this.energy
    return true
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
    if (recover && this.canRise) this.recoveryQueued = true
    if (this.recoveryQueued && !this.rollingOver && this.roll > -0.52) {
      this.remaining = Math.min(this.remaining, this.push)
      this.recoveryQueued = false
    }
    this.crouch = smooth((this.push - this.remaining) / 0.43)
    if (!this.remaining) this.extending = standTime
    this.strike *= Math.exp(-11 * dt)
    // The coat and limbs compress over the frames following the strike.
    this.fold += (this.strike - this.fold) * (1 - Math.exp(-18 * dt))
    this.twist += this.spin * dt * (this.motor ? 1 : smooth(this.age / 0.142))
    this.spin *= Math.exp(-(this.touched ? 6.5 : 2.8) * dt)
    const struck = this.rollStep(dt)
    if (this.touched || this.age < this.impactTime) return struck
    this.touched = true
    this.strike = 0.36 + this.energy * 0.6
    return true
  }
}
