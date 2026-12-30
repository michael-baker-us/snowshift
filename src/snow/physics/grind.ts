import { approach, clamp, smooth, sq } from '../../shared/math.ts'
import {
  feature,
  parkGrade,
  parkLength,
  railHeight,
  railPitch,
  railSlope,
  type ParkFeature,
} from '../terrain/park.ts'
import type { DriveCommand, Impact } from '../types.ts'
import { height } from '../terrain/heightfield.ts'
import { gravityAcceleration } from './integration.ts'
import { tick } from './physicsClock.ts'
import { RailSpin } from './railSpin.ts'
import type { Sled } from './sled.ts'

// Offset of the ski/board base from the simulation point in flight.
export const baseLift = 0.062
const tangent2 = 1 + sq(parkGrade)
const lengthScale = Math.sqrt(tangent2)
const downhill = (gravityAcceleration * parkGrade) / tangent2

function reach(f: ParkFeature) {
  return f.width * 0.5 + (f.box ? 0 : 0.39)
}

function aligned(s: Sled) {
  return Math.abs(s.vx) < Math.min(5.6, s.v * 0.43)
}

// The forecast controls extension, grab release and rotation time. Spot
// the metal above the snow only when the rider could actually reach it.
function deckAt(x: number, d: number) {
  const f = feature(Math.floor(d / parkLength), Math.sign(x))
  return d >= f.start && d < f.end && Math.abs(x - f.x) <= reach(f) ? f : null
}

export function spotsRail(s: Sled, time: number) {
  if (Math.abs(s.x) < 7.8 || !aligned(s)) return false
  const f = deckAt(s.x + time * s.vx, s.d + time * s.v)
  return !!f && s.y + baseLift >= railHeight(f, s.d) - 0.09
}

function landingHeight(x: number, d: number) {
  const f = deckAt(x, d)
  if (f) return railHeight(f, d) - baseLift
  return height(x, d)
}

export function landingSurface(s: Sled) {
  if (s.motor || Math.abs(s.x) < 7.8 || !aligned(s) || s.v < 3) return height
  return s.y + 0.03 < landingHeight(s.x, s.d) ? height : landingHeight
}

// The boots can turn across the rail without rotating the velocity or
// digging in an edge. Keep the turn through the first part of the exit.
export class Grind {
  deck: ParkFeature | null = null
  distance = 0
  balance = 0
  private rate = 0
  private cooldown = 0
  private transfer = 0
  private line = 0
  private target = 0
  readonly spin = new RailSpin()
  slideAngle = 0
  weight = 0

  get angle() {
    return this.slideAngle + this.spin.angle
  }

  reset(s: Sled) {
    if (this.deck) this.leave(s)
    this.spin.reset()
    this.transfer = this.weight = this.balance = this.slideAngle = 0
  }

  private leave(s: Sled) {
    this.cooldown = 0.18
    this.deck = null
    this.distance = 0
    s.ground = false
  }

  leaveToAir(s: Sled) {
    const { angle, drive } = this.spin
    if (!angle && !drive.speed) return
    // A boardslide already includes a quarter turn. Unweight that part
    // of the pose on departure. On a flat 50-50 retain all the yaw.
    const across = Math.abs(Math.sin(this.slideAngle))
    const yaw = angle + this.slideAngle
    const projected = angle + 0.78 * this.slideAngle + drive.speed * 0.11
    const halves = Math.round(projected / Math.PI)
    if (halves % 2) s.air.switchStance = !s.air.switchStance
    const residual = yaw - halves * Math.PI
    this.slideAngle = across * residual
    s.air.leaveRail(residual - this.slideAngle, drive.speed)
    this.spin.reset()
  }

  private pose(amount: number, yaw: number) {
    this.weight = approach(this.weight, amount, amount ? 17 : 13, tick)
    const turn = clamp((yaw - this.slideAngle) * 15, -9.5, 9.5)
    this.slideAngle += turn * tick
    if (!amount && this.weight < 0.0001 && Math.abs(this.slideAngle) < 0.0001)
      this.slideAngle = this.weight = 0
  }

  private orientation(s: Sled, f: ParkFeature, input: DriveCommand, facing: number) {
    // A straight run onto a wide box is a 50-50. Arrive turned or
    // press the slash control for a slide. Skis cross narrow steel.
    if (f.box && Math.abs(facing) < 0.46 && (input.slash ?? 0) < 0.45) return 0
    const lead = s.air.switchStance ? -1 : 1
    const side = s.board ? lead : lead < 0 ? -s.air.switchShoulder : Math.sign(f.x)
    return (Math.abs(facing) > 0.52 ? Math.sign(facing) : side) * (s.board ? 1.49 : 1.54)
  }

  private approach(s: Sled, f: ParkFeature, offset: number, toStart: number, input: DriveCommand) {
    // Only help a line already aimed at the takeoff. Let a rider
    // carve away, and keep their chosen path across a broad box.
    const miss = Math.abs(offset + s.vx * toStart)
    const aim = smooth((1.15 - miss) / 0.48) * (1 - smooth(Math.abs(s.steer)))
    const correction = (f.box ? 2 : 22) * offset + 6 * s.vx
    s.vx -= clamp(correction, -10, 10) * aim * tick
    const setup = smooth((0.32 - toStart) / 0.18) * smooth(((f.box ? 1 : 0.73) - miss) / 0.32)
    const yaw = this.orientation(s, f, input, s.gearYaw)
    // Unweight to turn the bindings clear of the snow. This small
    // transfer is ballistic too, and can miss. Leave charged jumps
    // and late approaches entirely in the player's hands.
    if (
      yaw &&
      !input.jumpHeld &&
      s.brake < 0.15 &&
      toStart <= 0.17 &&
      toStart > 0.14 &&
      miss < 0.39 &&
      Math.abs(s.vx) < 1.65 &&
      Math.abs(s.steer) < 0.35
    ) {
      const duration = toStart + 0.105
      const rise = railHeight(f, s.d) - baseLift - s.y
      this.transfer = yaw
      s.vy = -parkGrade * s.v + rise / duration + 0.5 * gravityAcceleration * (duration + tick)
      s.ground = false
      s.unload = 0
      s.y = height(s.x, s.d) + 0.001
    }
    this.pose(0.48 * setup, this.transfer ? 0 : 0.52 * setup * yaw * smooth(1 - toStart / 0.135))
  }

  // Run after free integration. Test the swept base against the sloping
  // surface, not an axis-aligned proximity volume around the nose.
  contact(s: Sled, input: DriveCommand, hit: Impact) {
    if (s.fallen) this.spin.reset()
    if (s.ground || s.fallen) this.transfer = 0
    this.cooldown = Math.max(0, this.cooldown - tick)
    this.balance = approach(this.balance, 0, 12, tick)
    if (s.fallen || Math.abs(s.x) < 7.8) {
      this.pose(0, 0)
      return false
    }
    const f = feature(Math.floor(s.d / parkLength), Math.sign(s.x))
    const offset = s.x - f.x
    const gap = s.y + baseLift - railHeight(f, s.d)
    if (s.ground && s.d > f.start && s.d < f.end && gap < -0.15) {
      // Arriving below the top is a side impact, never a grind.
      const overlap = f.width / 2 + 0.72 * s.ride.radius - Math.abs(offset)
      if (overlap > 0) {
        const normal = Math.sign(offset) || Math.sign(f.x)
        const speed = Math.max(0, -s.vx * normal)
        s.x += normal * Math.min(overlap, tick * 8)
        s.vx += normal * speed * 1.23
        if (speed > 5.6) {
          s.crash(f.box ? 'Hit box' : 'Hit rail', -normal, speed)
          hit(null, clamp(speed / 11, 0, 1))
        }
      }
      this.pose(0, 0)
      return false
    }
    if (s.v < 3 || !aligned(s)) {
      this.pose(0, 0)
      return false
    }
    const toStart = (f.start - s.d) / s.v
    if (s.ground && toStart > 0 && toStart < 0.46 && !s.revert.active) {
      this.approach(s, f, offset, toStart, input)
      return false
    }
    const closing = -s.vy - parkGrade * s.v
    const runOn = s.ground && s.d - f.start <= s.v * tick && Math.abs(gap) < 0.095
    const landing = !s.ground && closing >= 0 && gap <= 0.018 && gap + closing * tick >= -0.026
    if (
      (!runOn && !landing) ||
      this.cooldown ||
      s.d < f.start ||
      s.d >= f.end ||
      Math.abs(offset) > reach(f)
    ) {
      const time = s.air.remaining
      if (this.transfer && gap > -0.03) this.pose(0.79, this.transfer)
      else if (
        !s.ground &&
        !s.air.moves.length &&
        time > 0 &&
        time < 0.3 &&
        gap > 0 &&
        spotsRail(s, time)
      ) {
        const set = smooth(1 - time / 0.3)
        this.pose(0.8 * set, set * this.orientation(s, f, input, s.gearYaw))
      } else this.pose(0, 0)
      return false
    }

    return this.attach(s, f, input, offset, closing)
  }

  private attach(s: Sled, f: ParkFeature, input: DriveCommand, offset: number, closing: number) {
    const impact = Math.max(0, closing) / lengthScale
    if (s.air.airtime) s.air.land(s, impact, 'rail')
    if (s.fallen) return false
    const facing = s.gearYaw + s.air.spin + s.air.shift
    this.target = this.transfer || this.orientation(s, f, input, facing)
    if (s.skiing && s.air.switchStance && this.target)
      s.air.switchShoulder = -Math.sign(this.target)
    this.transfer = 0
    this.slideAngle += facing
    s.air.spin = s.air.shift = s.air.flip = s.air.tip = 0
    s.revert.reset()
    this.deck = f
    this.distance = s.v * tick * lengthScale
    this.line = f.box ? clamp(offset + 0.07 * s.vx, -0.48, 0.48) : 0
    this.balance = clamp(offset * (f.box ? 0.28 : 0.66) + s.vx * 0.058, -0.65, 0.65)
    this.rate = s.vx * (f.box ? 0.23 : 0.42)
    s.compression = Math.max(s.compression, clamp(0.22 + 0.09 * impact, 0, 1))
    // Remove the normal component. A steep landing carries momentum
    // downhill, while an oblique approach costs some speed.
    s.v = (s.v - parkGrade * s.vy) / tangent2
    s.vx *= 0.38
    s.stride.reset()
    s.grab = s.grabTime = s.unload = s.skid = s.edge = s.slash = 0
    s.powder = s.ice = s.drag = s.roll = 0
    s.ground = true
    s.slope = railSlope
    s.pitch = railPitch
    for (const blade of s.runners) blade.churn = blade.load = blade.plow = blade.slip = 0
    this.plant(s, f)
    return true
  }

  private plant(s: Sled, f: ParkFeature) {
    s.y = railHeight(f, s.d) - baseLift
    s.vy = -parkGrade * s.v
    s.travel += tick * s.v * lengthScale
    // Let the feet follow a pressure change a few degrees without
    // twisting the entire rider out of the slide.
    this.pose(1, this.target - 0.15 * this.balance - 0.075 * s.steer)
  }

  advance(s: Sled, input: DriveCommand) {
    const f = this.deck!
    const popped = !s.ground
    if (popped || s.fallen || s.d + tick * s.v >= f.end || s.v < 2) {
      // A deliberate pop can be directed. Riding off the end retains
      // the tangent, followed by a real free fall to the snow below.
      const push = popped ? 2.85 * (input.turn ?? s.steer) : 0.58 * s.steer
      s.vx += this.balance * 1.12 + push
      this.leave(s)
      return false
    }

    // Lateral momentum loads the feet before the body tips. Small
    // corrections settle, while a sustained lean can still wash out.
    const effort = f.box ? 5.6 : 7.6
    const restoring = f.box ? 4.4 : 2.6
    const wind = clamp(s.wind / 14, -1, 1)
    this.rate +=
      tick * (effort * s.steer + 0.44 * wind - restoring * this.balance - 3.1 * this.rate)
    this.balance += tick * this.rate
    if (Math.abs(this.balance) >= 1) {
      s.vx += this.balance * 3.4
      this.leave(s)
      s.crash('Lost balance', this.balance)
      return false
    }

    if (!this.target && (input.slash ?? 0) > 0.45) this.target = this.orientation(s, f, input, 0)
    this.spin.update(s, input)
    const pressure = Math.abs(this.balance)
    const across = Math.abs(Math.sin(this.angle))
    s.drag =
      (f.box ? 0.82 : 0.46) +
      0.31 * across +
      0.78 * pressure * pressure +
      0.0021 * sq(s.v) +
      s.brake * 1.42
    s.v += tick * (downhill - s.drag)
    s.d += tick * s.v
    this.distance += tick * s.v * lengthScale
    const target = f.x + this.line + this.balance * (f.box ? 0.19 : 0.09)
    const spring = f.box ? 14 : 24
    s.vx = (s.vx + tick * sq(spring) * (target - s.x)) / sq(1 + spring * tick)
    s.x += s.vx * tick
    this.plant(s, f)
    return true
  }
}
