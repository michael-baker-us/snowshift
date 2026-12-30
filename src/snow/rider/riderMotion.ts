import { roofHeight } from '../crown/contact.ts'
import { approach, clamp, unit } from '../../shared/math.ts'
import type { Sled } from '../physics/sled.ts'
import { blanket, height, penetration } from '../terrain/heightfield.ts'
import type { Runner } from '../types.ts'
import { CarveMotion } from './carveMotion.ts'
import { IdleMotion, type IdleMode } from './idleMotion.ts'

function bootHeight(r: Runner, ice: number) {
  return blanket(r.depth) - penetration(r.depth, r.load, r.churn, ice)
}

// Secondary motion follows the same contact patch that cuts the tracks.
// These filters never feed back into the fixed-step handling model.
export class RiderMotion {
  readonly carve = new CarveMotion()
  readonly idle = new IdleMotion()
  absorb = 0
  flex = 0
  private flexRate = 0
  private lastRise = 0
  private planted: boolean | undefined
  crosswind = 0
  guard = 0
  lift = 0
  balance = 0
  look = 0
  switchLook = 0
  stop = 0
  slide = 0
  brakeEdge = 0
  recovery = 0

  update(s: Sled, gx: number, gd: number, dt: number, mode: IdleMode = 'riding') {
    const [left, right] = s.runners
    const speed = Math.hypot(s.v, s.vx)
    // The legs start the speed check and the upper body braces
    // behind them. A heavy touchdown spreads the arms progressively.
    // Read the new line ahead of the feet. A late checked spin can
    // still land switch, so ease any remaining adjustment on contact.
    const stance = s.switchWeight
    this.switchLook =
      this.planted === undefined ? stance : approach(this.switchLook, stance, 23, dt)
    const brake = s.ground && !s.grind && !s.fallen ? s.brake : 0
    this.stop = approach(this.stop, brake, brake > this.stop ? 15 : 9, dt)
    // The boots pivot first. The pelvis follows as both feet take
    // pressure, then crosses back over them on release.
    this.slide = approach(this.slide, s.slide, 13, dt)
    this.brakeEdge = approach(this.brakeEdge, s.brakeEdge, 15, dt)
    this.recovery = approach(this.recovery, s.air.recovery, 12, dt)
    const riding = s.ground && !s.grind && !s.fallen
    const pace = riding ? unit(speed / 10) : 0
    // Follow the change in vertical velocity, so the knees yield to a
    // bump but settle on a constant slope. Catch the landing once, then
    // let the body rebound independently of the board and pole hands.
    if (dt > 0) {
      const rise = riding && this.planted ? (s.vy - this.lastRise) / dt : 0
      const target = pace * clamp(rise * 0.003, -0.04, 0.061)
      if (riding && this.planted === false) this.flexRate += 2.45 * s.compression
      this.lastRise = s.vy
      this.planted = riding
      const span = Math.min(dt, 0.1)
      const steps = Math.ceil(span * 120)
      const h = span / steps
      for (let i = 0; i < steps; i++) {
        this.flexRate += (210 * (target - this.flex) - 17 * this.flexRate) * h
        this.flex = clamp(this.flex + this.flexRate * h, -0.042, 0.085)
      }
    }
    // Read about one ski length ahead at normal pace. Compare with the
    // tangent, so a steep but straight descent doesn't compress the legs.
    let bump = 0
    if (pace > 0) {
      const horizon = Math.min(0.17, 3 / speed)
      const dx = s.vx * horizon,
        dd = s.v * horizon
      bump = (s.roof ? roofHeight : height)(s.x + dx, s.d + dd) - (s.y + dx * gx + dd * gd)
    }
    const plow = (left.plow + right.plow) * 0.5
    const pressure = clamp(3.8 * bump + 0.32 * plow - 0.22 * s.unload, -0.64, 1)
    this.absorb = approach(this.absorb, pace * pressure, pressure > this.absorb ? 22 : 10, dt)
    // Independent leg lengths on split surfaces. Don't tilt a rigid deck.
    const split = s.skiing
      ? clamp((bootHeight(right, s.ice) - bootHeight(left, s.ice)) * 0.5, -0.046, 0.046)
      : 0
    this.lift = approach(this.lift, split * pace, 28, dt)
    const drag = 0.55 * (right.plow - left.plow) + 1.8 * (right.depth - left.depth)
    const skid = clamp((right.slip + left.slip) * 0.09, -1, 1)
    this.balance = approach(this.balance, pace * clamp(drag + skid, -1, 1), 12, dt)
    const wind = clamp((s.wind * Math.cos(s.contactYaw)) / 13, -1, 1)
    this.crosswind = approach(this.crosswind, wind * (1 - 0.65 * s.tuck), 5, dt)
    const hit = s.brushSide * unit(s.brush * 2.8)
    this.guard = approach(this.guard, hit, Math.abs(hit) > Math.abs(this.guard) ? 42 : 9, dt)
    this.look = approach(this.look, pace * clamp(s.steer - s.turnRate * 0.13, -1, 1), 14, dt)
    if (!s.motor) {
      this.carve.update(s, gx, gd, 1 - 2 * this.switchLook, this.absorb, dt)
      this.idle.update(s, dt, mode)
    }
  }
}
