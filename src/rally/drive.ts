import { cars, type Car } from '../game/vehicles.ts'
import { approach, clamp, mix, smooth, unit } from '../shared/math.ts'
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
  downhill,
  racing,
  sectionAt,
  edgeDistance,
  track,
  tyreRadius,
  wheelMounts,
} from './stage.ts'
import { fallLine, limit } from './plunge.ts'

export const step = 1 / 120
const up = [0, 13, 21, 29, 37, 45, 55]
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
  readonly setup: (typeof cars)[Car]
  constructor(model: Car = 'apex') {
    this.setup = cars[model]
    if (downhill) this.alignOnSlope()
  }
  private alignOnSlope() {
    this.r = fallLine(this.s)
    this.y = ground(this.s, this.r)
    this.pitch = Math.atan((ground(this.s + axle, this.r) - ground(this.s - axle, this.r)) / (2 * axle))
    this.yaw = Math.atan((fallLine(this.s + 8) - this.r) / 8)
    this.roadHeight = undefined
  }
  private roadHeight?: number
  s = 0
  r = 0
  speed = 0
  slide = 0
  yaw = 0
  yawRate = 0
  wheel = 0
  steering = 0
  spin = 0
  rearSpin = 0
  pitch = 0
  roll = 0
  y = ground(0, 0)
  vy = 0
  air = 0
  airTime = 0
  lastJump = 0
  jumps = 0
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
  throttle = 0
  brake = 0
  handbrake = 0
  // One tyre sample in road coordinates for suspension, tracks and particles.
  contact(i: number) {
    const { f, side: r } = wheelMounts[i]
    const sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw)
    // Project the banked chassis footprint onto the curving road. On a
    // steep shoulder the horizontal separation is less than the track.
    const across = r * Math.cos(this.roll)
    const along = f * Math.cos(this.pitch) - r * Math.sin(this.roll) * Math.sin(this.pitch)
    const distance = along * cos - across * sin
    const curve = center(this.s).curve
    const s = this.s + distance / Math.max(0.56, 1 - curve * this.r)
    const x = this.r + across * cos + along * sin - 0.5 * curve * distance * (s - this.s)
    return { s, r: x, y: ground(s, x), f, side: r }
  }
  splits: number[] = []
  get total() {
    return this.time + this.penalty
  }
  get finished() {
    return !downhill && this.s >= finish
  }
  get heading() {
    return center(this.s).a + this.yaw
  }
  get offroad() {
    return edgeDistance(this.s, this.r) > 0
  }
  recover() {
    this.s = Math.max(0, this.s)
    this.r =
      this.yaw =
      this.yawRate =
      this.speed =
      this.slide =
      this.steering =
      this.wheel =
      this.vy =
      this.air =
      this.impact =
        0
    this.pitch = this.roll = this.slip = this.spin = this.shift = this.driveSlip = this.gravel = 0
    this.y = ground(this.s, 0)
    this.gear = 1
    this.rearSpin = this.throttle = this.brake = this.handbrake = 0
    this.rpm = 1300
    this.braking = false
    if (downhill) this.alignOnSlope()
    this.airTime = 0
    this.penalty += 4
  }
  hitDebris(side: number) {
    this.speed *= 0.58
    this.slide += side * 3.1
    this.yawRate += side * 0.19
    this.impact = 0.72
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
    const grade = (front - rear) / (2 * axle * Math.cos(this.pitch))
    const bank = (right - left) / (2 * track * Math.cos(this.roll))
    const compliance = Math.sqrt(this.setup.travel)
    const load = (1 - this.air) * compliance
    const pitch = Math.atan(grade) + clamp(accel * 0.0036, -0.054, 0.036) * load
    const roll = Math.atan(bank * Math.cos(this.pitch)) + lateral * 0.0062 * load
    this.pitch = approach(this.pitch, clamp(pitch, -0.83, 0.83), 7 + 7 * load, step)
    this.roll = approach(this.roll, clamp(roll, -1.18, 1.18), 6 + 8 * load, step)
    const travel = h - this.y
    // A steep face can fall faster than the suspension extends. Follow
    // the actual change in wheel height until a crest unloads the car.
    const roadRate = downhill
      ? (h - (this.roadHeight ?? h)) / step
      : clamp(this.speed * grade + this.slide * bank, -14, 14)
    this.roadHeight = h
    const force = clamp(
      (560 * travel) / this.setup.travel + (31 * (roadRate - this.vy)) / compliance,
      -12,
      64,
    )
    this.vy += step * (downhill && this.y > h + 0.19 * this.setup.travel ? -9.81 : force)
    this.y += step * this.vy
    const bumpStop = h - 0.093 * this.setup.travel
    if (this.y < bumpStop) {
      this.y = bumpStop
      this.vy = Math.max(roadRate, this.vy)
    }
    this.air = unit((this.y - h - 0.11 * this.setup.travel) * 5)
  }
  private steer(demand: number, grip: number) {
    const v = this.speed
    const hand = this.handbrake
    // A short rack at walking speed and finer lock at speed. Unwind the
    // wheel faster than turn-in, especially when catching a slide.
    const limit = (this.setup.lock * 0.54) / (1 + 0.074 * v + 0.0012 * v * v)
    const target = clamp(demand, -1, 1) * limit
    const unwind = target * this.wheel <= 0 || Math.abs(target) < Math.abs(this.wheel)
    this.wheel = approach(this.wheel, target, unwind ? 26 : 15, step)
    this.steering = clamp(this.wheel / limit, -1, 1)

    // Tyres saturate progressively. Braking moves load forward, while
    // the hydraulic handbrake breaks traction only at the rear.
    const speed = Math.max(5, v)
    const slipF = this.wheel - Math.atan2(this.slide + axle * this.yawRate, speed)
    const slipR = -Math.atan2(this.slide - axle * this.yawRate, speed)
    const load = this.brake * 0.14 + (1 - this.throttle) * 0.035
    const front = 6.25 * grip * Math.tanh(12 * slipF) * (1 + load) * (1 - 0.15 * this.brake)
    const rear = 6.85 * grip * Math.tanh(13 * slipR) * (1 - load) * (1 - 0.8 * hand)
    const lateral = front + rear
    const returning = 1 - smooth(Math.abs(this.steering))
    const damping = 2.53 + 2.6 * returning * (1 - hand) + hand * (0.6 + 0.025 * v)
    const torque = (front - rear) * 0.93 - this.yawRate * damping
    const drag = 1.35 + 2.25 * returning * (1 - hand) - hand * 0.79
    // Blend to rolling without slip near zero. Turning the wheel while
    // stopped must never move the car sideways or pivot it in place.
    const dynamic = smooth((v - 2) / 4)
    const rolling = (v * Math.tan(this.wheel)) / (2 * axle)
    this.yawRate = mix(rolling, this.yawRate + step * torque, dynamic)
    const side = lateral - this.yawRate * v - this.slide * drag
    this.slide = mix(rolling * axle, this.slide + step * side, dynamic)
    this.slip =
      unit(Math.abs(slipR) * 2.8 + Math.abs(slipF) * 1.5 + this.brake * 0.36 + hand * 0.69) *
      smooth(v / 5)
    return mix(rolling * v, lateral, dynamic)
  }

  advance(input: Input) {
    if (this.finished) return
    this.time += step
    this.impact = Math.max(0, this.impact - step)
    this.shift = Math.max(0, this.shift - step)
    const v = this.speed
    const bank = center(this.s).curve
    const shoulder = unit((edgeDistance(this.s, this.r) + 0.5) / 1.85)
    const l = this.contact(0),
      r = this.contact(1)
    const loose = 0.5 * (roadBed(l.s, l.r).loose + roadBed(r.s, r.r).loose)
    this.gravel = Math.max(shoulder, loose)
    this.brake = approach(this.brake, unit(input.brake), input.brake ? 22 : 31, step)
    this.handbrake = approach(this.handbrake, Number(input.hand), input.hand ? 29 : 17, step)
    const gas = input.brake ? 0 : unit(input.gas)
    this.throttle = approach(this.throttle, gas, gas > this.throttle ? 16 : 32, step)
    this.braking = this.brake > 0.045 || input.hand
    const contact = 1 - this.air
    const grip =
      (1.065 - 0.14 * loose - (downhill ? 0.23 : 0.54) * shoulder * this.setup.shoulder) *
      contact *
      this.setup.grip
    this.driveSlip = this.throttle * unit(1 - v / 21) * (0.46 + loose * 0.54) * contact
    const lateral = this.steer(input.steer, grip)
    const slope = (ground(this.s + 1, this.r) - ground(this.s - 1, this.r)) * 0.5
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
      clamp((v / up[this.gear]) * 7800 + this.throttle * 390, 1200, 8100),
      15,
      step,
    )
    const power =
      this.setup.power * this.throttle * (this.shift > 0 ? 1 : Math.min(9.15, 188 / Math.max(v, 1)))
    const descent = downhill ? 1 / Math.hypot(1, slope) : 1
    const resistance =
      0.62 +
      0.00134 * v * v +
      0.18 * Math.abs(this.slide) +
      (1 - this.throttle) * Math.min(1.1, 0.12 * v) +
      shoulder * this.setup.shoulder * (downhill ? 0.95 + 0.071 * v : 1.5 + 0.16 * v)
    const drive = power * (1 - 0.67 * this.handbrake) - this.brake * 12.6 - this.handbrake * 5.1
    const accel = drive * grip - (resistance + slope * descent * 9.81) * contact
    this.speed = clamp(v + step * accel, 0, 54)
    const forward = this.speed * Math.cos(this.yaw) - this.slide * Math.sin(this.yaw)
    const ds = (step * forward * descent) / Math.max(0.56, 1 - bank * this.r)
    this.s = Math.max(0, downhill ? this.s + ds : Math.min(this.s + ds, finish))
    this.r += step * (this.speed * Math.sin(this.yaw) + this.slide * Math.cos(this.yaw))
    this.yaw += this.yawRate * step - bank * ds
    const turn = (step * this.speed * (1 + 0.24 * this.driveSlip)) / (tyreRadius * this.setup.tyre)
    this.spin += turn
    this.rearSpin += turn * (1 - this.handbrake)
    if (
      !downhill &&
      Math.abs(this.r) > (racing ? 4.28 : 4.05) &&
      (onBridge(this.s) || gates.some((s) => Math.abs(this.s - s) < 1.9))
    ) {
      const side = Math.sign(this.r)
      this.r = side * (racing ? 4.28 : 4.05)
      this.collision(side)
    }
    if (downhill || Math.abs(this.r) > 5) {
      const index = Math.floor(this.s / section)
      for (let i = index - 1; i <= index + 1; i++) {
        const tile = sectionAt(i)
        if (!tile) continue
        for (const obj of tile.objects) {
          if (Math.abs(obj.s - this.s) > obj.radius + 2) continue
          if (
            Math.hypot(Math.max(0, Math.abs(obj.s - this.s) - 1), obj.r - this.r) <
            obj.radius + 0.96
          ) {
            if (
              downhill &&
              this.y > ground(obj.s, obj.r) + (obj.kind === 'rock' ? obj.radius * 1.4 : 10)
            )
              continue
            this.collision(downhill ? Math.sign(obj.r - this.r) : Math.sign(this.r))
          }
        }
      }
    }
    if (Math.abs(this.r) > (downhill ? limit : 9.7) || Math.abs(this.yaw) > 1.65) {
      this.recover()
      if (downhill) return
    }
    // Holding the brakes after stopping shouldn't keep the nose pitched down.
    this.suspension((this.speed - v) / step, lateral)
    if (downhill) {
      if (this.air > 0.35) this.airTime += step
      else {
        if (this.airTime > 0.28 && !this.impact) {
          this.jumps++
          this.lastJump = this.airTime
        }
        this.airTime = 0
      }
    }
    if (!downhill && this.s >= sectors[this.splits.length]) this.splits.push(this.total)
  }
}
