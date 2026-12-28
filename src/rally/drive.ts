import { approach, clamp, unit } from '../shared/math.ts'
import {
  axle,
  center,
  gates,
  onBridge,
  roadBed,
  finish,
  ground,
  section,
  sectors,
  terrain,
  track,
  width,
} from './stage.ts'

export const step = 1 / 120
export interface Input {
  steer: number
  gas: number
  brake: number
  hand: boolean
}
export function clock(seconds: number) {
  const ms = Math.floor(seconds * 1000)
  return (
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
export class RallyCar {
  s = 0
  r = 0
  speed = 0
  slide = 0
  yaw = 0
  yawRate = 0
  wheel = 0
  spin = 0
  pitch = 0
  roll = 0
  y = ground(0, 0)
  vy = 0
  air = 0
  impact = 0
  hits = 0
  time = 0
  penalty = 0
  gear = 1
  rpm = 1300
  shift = 0
  slip = 0
  braking = false
  gravel = 0
  driveSlip = 0
  // One tyre sample in road coordinates for suspension, tracks and particles.
  contact(i: number) {
    const f = i < 2 ? axle : -axle,
      r = i % 2 ? track : -track
    const sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw)
    const s = this.s + f * cos - r * sin,
      x = this.r + r * cos + f * sin
    return { s, r: x, y: ground(s, x), f, side: r }
  }
  splits: number[] = []
  get total() {
    return this.time + this.penalty
  }
  get finished() {
    return this.s >= finish
  }
  get heading() {
    return center(this.s).a + this.yaw
  }
  get offroad() {
    return Math.abs(this.r) > width(this.s)
  }
  recover() {
    this.s = Math.max(0, this.s)
    this.r =
      this.yaw =
      this.yawRate =
      this.speed =
      this.slide =
      this.wheel =
      this.vy =
      this.air =
      this.impact =
        0
    this.pitch = this.roll = this.slip = this.spin = this.shift = this.driveSlip = this.gravel = 0
    this.y = ground(this.s, 0)
    this.gear = 1
    this.penalty += 4
  }
  private collision(side: number) {
    if (this.impact > 0) return
    this.impact = 0.86
    this.hits++
    this.penalty += 2
    this.speed *= 0.32
    this.yaw = clamp(this.yaw * 0.46 - side * 0.11, -0.64, 0.64)
    this.yawRate = -side * 0.38
    this.slide = -side * 2.35
  }
  private suspension(accel: number, lateral: number) {
    const fl = this.contact(0).y,
      fr = this.contact(1).y,
      rl = this.contact(2).y,
      rr = this.contact(3).y
    const front = (fl + fr) * 0.5,
      rear = (rl + rr) * 0.5,
      left = (fl + rl) * 0.5,
      right = (fr + rr) * 0.5
    const h = (front + rear) * 0.5
    const target = Math.atan2(front - rear, 2 * axle) + accel * 0.004
    this.pitch = approach(this.pitch, target, 13, step)
    this.roll = approach(this.roll, Math.atan2(right - left, 2 * track) + 0.008 * lateral, 11, step)
    const travel = h - this.y
    const roadRate =
      (this.speed * (front - rear)) / (2 * axle) + (this.slide * (right - left)) / (2 * track)
    const force = clamp(560 * travel + 31 * (roadRate - this.vy), -12, 64)
    this.vy += step * force
    this.y += step * this.vy
    if (this.y < h - 0.093) {
      this.y = h - 0.093
      this.vy = Math.max(roadRate, this.vy)
    }
    this.air = unit((this.y - h - 0.11) * 5)
  }
  advance(input: Input) {
    if (this.finished) return
    this.time += step
    this.impact = Math.max(0, this.impact - step)
    this.shift = Math.max(0, this.shift - step)
    const v = this.speed
    const bank = center(this.s).curve
    const shoulder = unit((Math.abs(this.r) - width(this.s) + 0.5) / 1.85)
    const l = this.contact(0),
      r = this.contact(1)
    const loose = 0.5 * (roadBed(l.s, l.r).loose + roadBed(r.s, r.r).loose)
    this.gravel = Math.max(shoulder, loose)
    this.driveSlip = input.gas * unit(1 - v / 21) * (0.46 + loose * 0.54)
    const grip = (1.029 - 0.099 * loose - 0.53 * shoulder) * (1 - 0.87 * this.air)
    const brake = input.brake
    this.braking = !!brake || input.hand
    // A two-axle slip model. Lift and braking transfer load to the front.
    // Lateral force saturates well before full lock on loose gravel.
    const steerLimit = 0.51 / (1 + v * 0.074)
    this.wheel = approach(this.wheel, clamp(input.steer, -1, 1) * steerLimit, 11, step)
    const slipF = this.wheel - Math.atan2(this.slide + axle * this.yawRate, Math.max(5, v))
    const slipR = -Math.atan2(this.slide - axle * this.yawRate, Math.max(5, v))
    const front = 5.69 * grip * Math.tanh(10 * slipF) * (1 + 0.1 * brake)
    const rear = 6.4 * grip * Math.tanh(10 * slipR) * (input.hand ? 0.22 : 1 - 0.22 * brake)
    const lateral = front + rear
    this.yawRate += step * ((front - rear) * 0.84 - this.yawRate * (input.hand ? 1.85 : 2.35))
    this.yawRate *= Math.min(1, v / 2)
    this.slide += step * (lateral - v * this.yawRate - this.slide * (input.hand ? 0.8 : 1.52))
    const slope = (ground(this.s + 1, this.r) - ground(this.s - 1, this.r)) * 0.5
    const up = [0, 13, 21, 29, 37, 45, 55]
    if (this.shift <= 0) {
      if (v > up[this.gear] && this.gear < 6) {
        this.gear++
        this.shift = 0.14
      } else if (this.gear > 1 && v < up[this.gear - 1] - 3) {
        this.gear--
        this.shift = 0.09
      }
    }
    this.rpm = approach(
      this.rpm,
      clamp((v / up[this.gear]) * 7800 + input.gas * 390, 1200, 8100),
      15,
      step,
    )
    const power = input.gas * (this.shift > 0 ? 1 : Math.min(8.7, 184 / Math.max(v, 1))) * grip
    const resistance =
      0.62 + 0.00134 * v * v + 0.13 * Math.abs(this.slide) + shoulder * (1.5 + 0.16 * v)
    const accel = power - brake * 11.7 * grip - (input.hand ? 6 : 0) - resistance - slope * 9.81
    this.speed = clamp(v + step * accel, 0, 54)
    if (this.speed < 1) this.slide *= 0.9
    const forward = this.speed * Math.cos(this.yaw) - this.slide * Math.sin(this.yaw)
    const ds = (step * forward) / Math.max(0.56, 1 - bank * this.r)
    this.s = clamp(this.s + ds, 0, finish)
    this.r += step * (this.speed * Math.sin(this.yaw) + this.slide * Math.cos(this.yaw))
    this.yaw += this.yawRate * step - bank * ds
    this.spin += step * ((this.speed * (1 + 0.24 * this.driveSlip)) / 0.37) * (input.hand ? 0.63 : 1)
    this.slip = unit(
      Math.abs(slipR) * 2.6 + Math.abs(slipF) * 1.7 + brake * 0.4 + (input.hand ? 0.6 : 0),
    )
    if (
      Math.abs(this.r) > 4.05 &&
      (onBridge(this.s) || gates.some((s) => Math.abs(this.s - s) < 1.9))
    ) {
      const side = Math.sign(this.r)
      this.r = side * 4.05
      this.collision(side)
    }
    if (Math.abs(this.r) > 5) {
      const index = Math.floor(this.s / section) + 1
      for (let i = index - 1; i <= Math.min(index + 1, terrain.length - 1); i++) {
        for (const obj of terrain[i].objects) {
          if (Math.abs(obj.s - this.s) > obj.radius + 2) continue
          if (
            Math.hypot(Math.max(0, Math.abs(obj.s - this.s) - 1), obj.r - this.r) <
            obj.radius + 0.96
          ) {
            this.collision(Math.sign(this.r))
          }
        }
      }
    }
    if (Math.abs(this.r) > 9.7 || Math.abs(this.yaw) > 1.65) this.recover()
    this.suspension(accel, lateral)
    if (this.s >= sectors[this.splits.length]) this.splits.push(this.total)
  }
}
