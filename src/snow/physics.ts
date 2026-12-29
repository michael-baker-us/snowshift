import { mountainLimit } from './trails.ts'
import { approach, clamp, mix, smooth, sq } from '../shared/math.ts'
import type { Prop, DriveCommand, Runner, Rider, Impact } from './types.ts'
import { Revert } from './revert.ts'
import { Stride } from './stride.ts'
import { Wipeout } from './wipeout.ts'
import { Aerial } from './aerial.ts'
import { lake } from './glacier.ts'
import {
  mountain,
  inPipe,
  inGlacier,
  feature,
  parkLength,
  inPark,
  parkHeight,
  parkFence,
  pastLip,
} from './park.ts'
import { center, height, grade, powderDepth, surfaceIce } from './terrain.ts'
import { solidRadius } from './course.ts'

export function runner(side: number) {
  return { side, x: 0, d: 0, depth: 0, load: 1, plow: 0, churn: 0, slip: 0 }
}

export const tick = 1 / 120
// Implicit critically damped spring. The current rate carries through
// a reversal so neither a tap nor a sudden release snaps the joint.
function springRate(value: number, target: number, rate: number, response: number) {
  return (rate + tick * response * response * (target - value)) / sq(1 + tick * response)
}

function airCoast(speed: number, h: number) {
  return inPark
    ? Math.exp(-0.0021 * speed * h)
    : 1 - (0.017 * sq(Math.max(0, speed - 19)) * h) / Math.max(1, speed)
}
// Contact geometry in metres. The board uses two edges of a single base.
const rides = {
  snowmobile: {
    spacing: 0.575,
    axle: 0.83,
    width: 0.098,
    reach: 0.55,
    radius: 0.69,
    response: 36,
    slip: 0.23,
    cap: 20,
    brake: 10.8,
  },
  skier: {
    axle: 0,
    spacing: 0.235,
    width: 0.071,
    reach: 0.89,
    radius: 0.36,
    response: 22,
    slip: 0.21,
    cap: 23,
    brake: 11.6,
  },
  snowboarder: {
    axle: 0,
    spacing: 0.132,
    width: 0.155,
    reach: 0.79,
    radius: 0.32,
    response: 20,
    slip: 0.29,
    cap: 18,
    brake: 13.4,
  },
}

const gravityAcceleration = 9.81

// Quantities sampled before integration, also needed after landing and collisions.
interface Contact {
  speed: number
  pressure: number
  engaged: number
  bearing: number
  highSpeedDrag: number
  cosine: number
  sine: number
  sideSlip: number
  left: number
  right: number
}

export class Sled {
  ride = rides.snowmobile
  x = 0
  d = 0
  y = height(0, 0)
  vx = 0
  // A rolling drop-in gives the first kicker a useful approach.
  v = inPark && !inPipe ? 8 : 0
  vy = 0
  reverseTime = 0
  grind = 0
  balance = 0
  grindAward = 0
  grindName = ''
  grab = 0
  grabTime = 0
  grabSide = 1
  get grabName() {
    return this.board ? (this.grabSide > 0 ? 'Indy' : 'Melon') : 'Safety'
  }
  get heldGrab() {
    return !this.motor && this.grabTime > 0.17 ? this.grabName : ''
  }
  steer = 0
  private steerRate = 0
  private pivotRate = 0
  private slideRate = 0
  turnRate = 0
  private brakeRate = 0
  private tuckRate = 0
  private stopSide = 0
  // Signed rotation across the line of travel and subsequent edge set.
  slide = 0
  brakeEdge = 0
  wedgePressure = 0
  tuck = 0
  throttle = 0
  trackDistance = 0
  track: Runner = runner(0)
  runners: Runner[] = [runner(-1), runner(1)]
  edge = 0
  skid = 0
  slash = 0
  drag = 0
  powder = 0
  ice = 0
  brake = 0
  roll = 0
  yaw = 0
  contactYaw = 0
  readonly revert = new Revert()
  get gearYaw() {
    return this.contactYaw + this.revert.angle
  }
  pitch = Math.atan(grade(0, 0)[1])
  ground = true
  air = new Aerial()
  slope: number[] | null = null
  unload = 0
  hit = 0
  readonly tumble = new Wipeout()
  crashReason = ''
  get fallen() {
    return this.tumble.remaining > 0
  }
  get canRise() {
    return this.ground && this.tumble.canRise
  }
  get fall() {
    return this.tumble.fall
  }
  hitIce(side: number) {
    if (this.fallen) return
    this.v *= 0.63
    this.vx += side * 2.8
    this.compression = this.skid = 1
    this.hit = 0.56
  }
  crash(reason: string, side: number, normalSpeed = Math.hypot(this.v, this.vx)) {
    if (this.fallen) return
    this.tumble.start(side, normalSpeed, this.turnRate, this.motor)
    // Release the tucked arm and trailing leg through their normal arcs.
    this.grabTime = 0
    if (this.motor) this.grab = this.slash = 0
    this.crashReason = reason
    this.compression = this.skid = 1
    this.unload = 0
    // Keep the actual angle at impact as we roll onto the snow.
    this.air.spin += this.revert.angle
    this.revert.reset()
    this.air.cancel()
  }
  wind = 0
  // Signed pass intensity. Camera and sound read this but it never
  // applies a physical steering force or counts as a collision.
  passBy = 0
  brush = 0
  brushSide = 0
  coating = [0, 0]
  compression = 0
  coil = 0
  readonly stride = new Stride()
  travel = 0
  setRider(name: Rider) {
    const ride = rides[name] ?? rides.snowmobile
    if (ride === this.ride) return
    this.ride = ride
    this.stride.reset()
    this.revert.reset()
    if (this.motor) this.air.switchStance = false
    this.throttle = this.tuck = this.tuckRate = 0
    this.stopSide = this.slide = this.slideRate = this.brakeEdge = this.wedgePressure = 0
    this.turnRate = this.pivotRate = 0
    this.slash = this.grab = this.grabTime = 0
    this.contactYaw = this.yaw
    this.track.plow = 0
    for (const blade of this.runners) blade.plow = 0
  }
  get motor() {
    return this.ride === rides.snowmobile
  }
  get steering() {
    return this.motor ? -0.305 * this.steer : 0
  }
  get board() {
    return this.ride === rides.snowboarder
  }
  get skiing() {
    return this.ride === rides.skier
  }
  get spacing() {
    return this.ride.spacing + 0.32 * this.wedge - (this.skiing ? 0.044 * Math.abs(this.slide) : 0)
  }
  get wedge() {
    return 0.278 * this.wedgePressure
  }
  get stagger() {
    if (!this.skiing) return 0
    const open = this.switchWeight * (1 - Math.abs(this.brakeEdge)) * (1 - this.fall)
    return 0.086 * this.brakeEdge + 0.145 * this.air.switchShoulder * open
  }
  // Spot a half-turn landing before the boots touch down. The same
  // blend opens the new shoulder on snow, in either direction.
  get switchWeight() {
    let change = 0
    if (this.revert.active) change = smooth((this.revert.phase - 0.07) / 0.77)
    else if (!this.ground) {
      const spin = this.air.spinMove
      if (spin && !Number.isInteger(spin.target)) {
        const lastHalf = spin.target * 2 - 1
        change = smooth((Math.abs(this.air.spin) / Math.PI - lastHalf - 0.05) / 0.81)
      }
    }
    return this.air.switchStance ? 1 - change : change
  }
  step(input: DriveCommand, props: Prop[], impact: Impact) {
    if (this.fallen) {
      if (this.ground && this.tumble.step(tick, !!input.jump)) {
        const strike = this.tumble.strike
        const retained = 1 - strike * (this.motor ? 0.12 : 0.24)
        this.v *= retained
        this.vx *= retained
        this.compression = strike
        const side = this.tumble.side > 0 ? 0 : 1
        this.coating[side] = Math.max(this.coating[side], strike)
        impact(null, strike, 'tumble')
      }
      input = {}
    } else this.tumble.stand(tick)
    const slope = grade(this.x, this.d)
    this.prepareTakeoff(input, slope)
    const contact = this.updateControls(input)
    this.integrate(slope, contact, input)
    this.passBy = 0
    this.checkFence(impact)
    if (inPark && !this.motor && !inPipe && this.railContact()) {
      this.stride.reset()
      this.grab = 0
      return
    }
    this.updateGrab(input)
    const landed = this.updateFlight(slope[0], input)
    this.alignToTerrain(contact)
    this.collide(props, impact, slope, contact)
    this.stride.update(this, !!contact.pressure, tick)
    this.updateRunners(contact)
    if (landed) impact(null, this.compression)
  }

  private updateGrab(input: DriveCommand) {
    // Release the grab in time to extend the legs before touchdown.
    const grabbing =
      !this.motor &&
      !this.fallen &&
      !this.ground &&
      this.air.jumping &&
      this.air.airtime > 0.067 &&
      this.air.remaining > 0.222 &&
      (input.jumpHeld || input.grab)
    if (grabbing && !this.grab && !this.grabTime) {
      // Take the leading hand into a left rotation, trailing into a right.
      // Lock it until release, including counter-steering through switch.
      const turn = this.air.spinMove
      this.grabSide = (turn ? turn.sign > 0 : this.steer < -0.24) ? -1 : 1
    }
    this.grab = clamp(this.grab + tick * (grabbing ? 4.25 : -4.9), 0, 1)
    if (!this.fallen && !this.ground && this.grab > 0.85) this.grabTime += tick
  }

  private railContact() {
    const f = feature(Math.floor(this.d / parkLength), this.x < 0 ? -1 : 1)
    const top = -0.315 * this.d + 0.123 + f.rise
    const entering =
      this.d >= f.start &&
      this.d < f.start + 1.2 &&
      this.v > 3 &&
      !this.fallen &&
      Math.abs(this.x - f.x) < (f.box ? 1.06 : 0.72) &&
      Math.abs(this.vx) < 4 &&
      this.y <= top + 0.4 &&
      this.y >= top - 0.5
    if (!this.grind && !entering) return false
    if (
      this.d > f.end ||
      this.v < 2 ||
      this.fallen ||
      (!this.ground && this.vy > -0.315 * this.v + 1)
    ) {
      if (!this.fallen && this.grind > 2) {
        this.grindAward = Math.round(
          this.grind * (f.box ? 21 : 34) * (1.2 - Math.abs(this.balance) * 0.3),
        )
        this.grindName = f.box ? 'Box slide' : 'Rail grind'
      }
      this.grind = 0
      if (this.ground) {
        this.ground = false
        this.vy = -0.315 * this.v
      }
      return false
    }
    if (!this.grind) {
      this.revert.reset()
      this.balance = this.vx * 0.13
      if (this.air.airtime) this.air.land(this, 1)
    }
    this.balance += tick * (this.steer * 2.6 + this.balance * 1.24 + 0.28 * Math.sin(f.start))
    if (Math.abs(this.balance) > 1) {
      this.crash('Lost balance', this.balance)
      this.grind = 0
      return false
    }
    // Riding sideways on a rail should not drive the snow edge into
    // the deck. Yaw the rendered board independently from its velocity.
    this.grind += this.v * tick
    this.x = approach(this.x, f.x, 18, tick)
    this.y = top
    this.ground = true
    this.unload = this.vx = 0
    this.vy = -0.315 * this.v
    this.stopSide = this.slide = this.slideRate = this.brakeEdge = this.wedgePressure = 0
    this.turnRate = this.pivotRate = this.yaw = this.contactYaw = 0
    this.pitch = -0.305
    this.roll = this.balance * 0.25
    this.travel += this.v * tick
    return true
  }

  private prepareTakeoff(input: DriveCommand, slope: number[]) {
    const [gx, gd] = slope
    const lipDistance = inPark && !inPipe ? -pastLip(this.d) : Infinity
    // Don't catch a jump press in a bypass lane just because a ramp is
    // alongside. The takeoff rises above the underlying 31.5% grade.
    const onRamp =
      lipDistance > 0 &&
      this.v > 3 &&
      lipDistance < this.v * 0.37 &&
      parkHeight(this.x, this.d + lipDistance) + 0.315 * (this.d + lipDistance) > 1
    const toLip = onRamp ? lipDistance / this.v : Infinity
    if (this.air.prepare(this, input, tick, toLip)) {
      this.ground = false
      this.unload = 0
      this.vy = gx * this.vx + gd * this.v
      this.air.push(this, gx, gd, false)
    }
    const bend = this.ground ? Math.max(this.air.preload, clamp(1 - toLip / 0.37, 0, 1) * 0.7) : 0
    this.coil = approach(this.coil, bend, bend > this.coil ? 26 : 20, tick)
    // The knees or suspension follow small ripples. At a convex crest
    // accumulate only the drop in terrain velocity that gravity can't follow.
    if (this.ground && this.slope && !this.grind) {
      const drop = (this.slope[0] - gx) * this.vx + (this.slope[1] - gd) * this.v
      const previousUnload = this.unload
      this.unload = Math.max(0, previousUnload + drop - gravityAcceleration * tick)
      const runIn = lipDistance > 0 && lipDistance <= 1
      if (this.unload > 1.45 && !runIn && !this.fallen) {
        this.ground = false
        this.vy = gx * this.vx + gd * this.v + this.unload
        this.unload = 0
      } else {
        // Project the previous tangent onto the new surface. On the
        // uphill side of a roller this trades forward speed for lift.
        const change = (drop + previousUnload - this.unload) / (1 + gx * gx + gd * gd)
        this.vx += gx * change
        this.v = this.v + gd * change
      }
    }
    this.slope = slope
  }

  private setBrakeEdge(pressure: number, turn: number, speed: number, bearing: number) {
    const planted = this.ground && !this.fallen && !this.grind
    if (!planted || (!pressure && this.brake < 0.05)) this.stopSide = 0
    // Read intent as the brake goes on. A skier can progress from
    // a wedge to a pivot, but slowing down never reopens a hockey stop.
    if (planted && pressure && speed > 0.5 && Math.abs(this.slide) < 0.16) {
      const intent = Math.abs(turn) > 0.2 ? turn : this.steer
      const directed = Math.abs(intent) > 0.2
      const hockey =
        (speed > 4 && pressure >= 0.48 && directed) || (speed >= 11 && pressure >= 0.75)
      if (this.board || this.air.switchStance || hockey) {
        // Keep the current edge when possible. From straight, favour
        // heels on a board and finish a traverse in its direction on skis.
        if (directed) this.stopSide = -Math.sign(intent)
        else if (!this.stopSide) {
          if (Math.abs(this.edge) > 0.22) this.stopSide = -Math.sign(this.edge)
          else if (this.board) this.stopSide = this.air.switchStance ? -1 : 1
          else this.stopSide = bearing > 0.08 ? -1 : 1
        }
      }
    }

    // Pivot with relatively flat bases, then roll up onto the uphill
    // edge. Limit the actual contact rotation on both entry and release.
    const wedge = planted && this.skiing && !this.stopSide && !this.air.switchStance && pressure
    this.wedgePressure = approach(this.wedgePressure, wedge ? this.brake : 0, wedge ? 27 : 20, tick)
    // Bring the tails together first when converting a wedge mid-stop.
    const parallel = smooth(1 - this.wedgePressure * 3)
    const across = 1.42
    const target = this.stopSide
      ? clamp(this.stopSide - (bearing + this.yaw) / across, -1, 1) * this.brake * parallel
      : 0
    this.slideRate = springRate(this.slide, target, this.slideRate, this.board ? 21 : 23)
    const yaw = this.yaw + across * (this.slide + tick * this.slideRate)
    this.contactYaw += clamp(yaw - this.contactYaw, -4.75 * tick, 4.75 * tick)
    this.slide = (this.contactYaw - this.yaw) / across
    this.brakeEdge = Math.sign(this.slide) * smooth((Math.abs(this.slide) - 0.14) / 0.79)
  }

  private updateControls(input: DriveCommand): Contact {
    const ride = this.ride
    const speed = Math.hypot(this.v, this.vx)
    const engaged = clamp(speed / 3, 0, 1)
    const pivot = this.revert
    pivot.update(this, !!input.switchStance, tick)
    const pressure = clamp(Number(input.brake ?? 0), 0, 1)
    // Tucking into a park lip carries more speed over the table.
    // Once launched only aerodynamic resistance acts along the flight path.
    const highSpeedDrag =
      inPark && !inPipe
        ? (0.052 - 0.013 * this.tuck) * sq(Math.max(0, speed - 15.1))
        : inPipe
          ? (0.16 - 0.044 * this.tuck - 0.021 * this.throttle) * sq(Math.max(0, speed - 11.8))
          : 0.017 * sq(Math.max(0, speed - 19))
    const turn = clamp(input.turn ?? 0, -1, 1) * (1 - pivot.release)
    // Roll onto an edge progressively. Unweighting is quicker than
    // loading the new outside ski. Integrate the spring at the physics rate.
    const unloading = this.steer * (turn - this.steer) < 0
    // Moving across both edges takes longer than just releasing one.
    // Preserve input sensitivity without letting an instant reversal
    // swing the rider through a full carve in a couple of phone frames.
    const change = turn * this.steer < 0
    const release = this.motor ? 46 : change ? 28 : 31
    const response =
      (unloading ? release : ride.response) *
      clamp(input.turnResponse ?? 1, 1, this.motor ? 1.6 : 1.32)
    this.steerRate = springRate(this.steer, turn, this.steerRate, response)
    if (!this.motor) this.steerRate = clamp(this.steerRate, -13.4, 13.4)
    this.steer = clamp(this.steer + tick * this.steerRate, -1, 1)
    // Load the tail only on a moving, planted edge. Releasing the
    // modifier lets the base track the exit line without centring it.
    const cut =
      this.ground && !this.grind && !pivot.active && !pressure && turn * this.steer > 0
        ? clamp(input.slash ?? 0, 0, 1) *
          smooth((speed - 3) / 7) *
          smooth(Math.abs(this.steer) * 1.65)
        : 0
    this.slash = approach(
      this.slash,
      cut,
      cut ? (this.motor ? 18 : 11) : this.motor ? 23 : 17,
      tick,
    )
    this.brush *= Math.exp(-tick * 6)
    this.hit = Math.max(0, this.hit - tick)
    this.compression *= Math.exp(-tick * 9)
    const retained = Math.exp(
      -tick * (0.065 + speed * 0.026 + Math.abs(this.wind) * 0.04 + this.compression * 1.4),
    )
    this.coating[0] *= retained
    this.coating[1] *= retained
    this.brakeRate = springRate(this.brake, pressure, this.brakeRate, this.motor ? 27 : 20.5)
    this.brake = clamp(this.brake + tick * this.brakeRate, 0, 1)
    // A tight carve opens the stance for balance. Drive both the pose and
    // the physics from the same smoothed amount, including partial thumb input.
    const forward = pressure || ride === rides.snowmobile ? 0 : clamp(input.tuck ?? 0, 0, 1)
    const target =
      forward * (1 - pivot.release) * (1 - 0.54 * Math.abs(this.steer)) * (1 - 0.76 * this.slash)
    this.tuckRate = springRate(this.tuck, target, this.tuckRate, pressure ? 17 : 12)
    this.tuck = clamp(this.tuck + tick * this.tuckRate, 0, 1)
    const gas = this.motor && !pressure ? clamp(input.throttle ?? 0, 0, 1) : 0
    this.throttle = approach(this.throttle, gas, gas > this.throttle ? 10 : 19, tick)
    const previousYaw = pivot.active ? this.yaw : this.contactYaw
    const bearing = Math.atan2(this.vx, inPark ? Math.max(0.1, this.v) : this.v)
    if (inGlacier) {
      const forward = this.v * Math.cos(this.yaw) - this.vx * Math.sin(this.yaw)
      this.reverseTime = pressure > 0.5 && forward < 0.35 ? this.reverseTime + tick : 0
      // The bars can move at rest. The skis need longitudinal motion
      // to rotate the chassis, with reversed steering when backing up.
      const bite = clamp(forward / 4, -1, 1) * (1 - 0.24 * lake(this.d))
      if (this.ground)
        this.yaw -= (tick * this.steer * bite * (1.58 + 0.82 * this.slash)) / (1 + 0.032 * speed)
      this.contactYaw = this.yaw
    } else {
      // The sidecut bends the path. The tips lead it slightly, with the
      // tails washing further out on hard cuts and in loose snow.
      const slipAngle =
        this.steer *
        (ride.slip * (0.38 + 0.29 * sq(this.steer)) +
          0.1 * this.powder +
          0.16 * this.ice +
          this.slash * (this.motor ? 0.29 : 0.49))
      const angle = this.ground
        ? bearing + slipAngle * (1 - Math.abs(this.slide))
        : bearing + this.steer * 0.22
      const limit = inPark ? 1.35 : 1.89
      const desired = -clamp(angle, -limit, limit) * engaged
      // Let the tails settle behind the new bearing as the edge unloads.
      const follow = this.motor
        ? mix(12, 26, smooth(Math.abs(turn) * 4))
        : mix(10, 18, smooth(Math.abs(this.steer) * 2))
      const maxRate = this.fallen && !this.motor ? 1.25 : 4.3
      const rate = clamp((desired - this.yaw) * (this.ground ? follow : 6), -maxRate, maxRate)
      this.pivotRate = approach(this.pivotRate, rate, this.motor ? 45 : 26, tick)
      this.yaw += tick * this.pivotRate
      if (pivot.active) {
        // The pivot takes over any existing brake angle. Keep braking
        // force available while the old edges ease out of the snow.
        this.stopSide = this.slideRate = 0
        this.contactYaw = this.yaw
        this.slide = approach(this.slide, 0, 13, tick)
        this.brakeEdge = approach(this.brakeEdge, 0, 13, tick)
        this.wedgePressure = approach(this.wedgePressure, 0, 24, tick)
      } else if (this.motor) this.contactYaw = this.yaw
      else this.setBrakeEdge(pressure, input.brakeTurn || turn, speed, bearing * engaged)
    }
    this.turnRate = (this.contactYaw - previousYaw) / tick + pivot.rate
    const cosine = Math.cos(this.gearYaw),
      sine = Math.sin(this.gearYaw)
    const sideSlip = this.vx * cosine + this.v * sine
    const dx = this.spacing * cosine + this.stagger * sine
    const dd = this.spacing * sine - this.stagger * cosine
    const left = powderDepth(this.x - dx, this.d - dd)
    const right = powderDepth(this.x + dx, this.d + dd)
    this.powder = (left + right) * 0.5
    this.ice = surfaceIce(this.x, this.d, this.powder)
    return {
      speed,
      pressure,
      engaged,
      bearing,
      highSpeedDrag,
      cosine,
      sine,
      sideSlip,
      left,
      right,
    }
  }

  private integrate([gx, gd]: number[], contact: Contact, input: DriveCommand) {
    const ride = this.ride
    const { speed, engaged, pressure, bearing, highSpeedDrag, sideSlip } = contact
    this.drag = 0
    if (this.ground && inGlacier) {
      const { cosine: c, sine: s } = contact
      const ice = this.ice
      const longitudinal = this.v * c - this.vx * s
      const reverse = this.reverseTime > 0.36
      const drive =
        this.fallen || (pressure && !reverse) ? 0 : reverse ? -5 * pressure : this.throttle * 12
      const traction = 1 - 0.48 * ice - 0.45 * this.powder
      const thrust = drive * traction - 9.81 * (gd * c - gx * s)
      const drag =
        0.62 +
        speed * speed * (0.009 + 0.024 * this.powder) +
        (reverse ? 0 : this.brake * 15) +
        4.1 * this.slash +
        (this.fallen ? 9 : 0)
      const free = longitudinal + tick * thrust
      const along = Math.max(-6, Math.sign(free) * Math.max(0, Math.abs(free) - drag * tick))
      const cap = 22 - 13 * ice - 6 * this.powder
      const resistance = this.fallen ? 4 : (7 - 5 * ice) * (1 - 0.34 * this.slash)
      const grip = clamp(-sideSlip * resistance, -cap, cap)
      const slide = sideSlip + tick * (grip - 9.81 * (gx * c + gd * s))
      this.skid = approach(this.skid, clamp(Math.abs(slide) * 0.22, 0, 1), 10, tick)
      this.edge = approach(this.edge, this.fallen ? 0 : grip / cap, 10, tick)
      this.drag = drag
      this.v = along * c + slide * s
      this.vx = -along * s + slide * c
      this.vy = gx * this.vx + gd * this.v
    } else if (this.ground) {
      const slip = this.vx * Math.cos(this.yaw) + this.v * Math.sin(this.yaw)
      const gravity = gravityAcceleration / (1 + gx * gx + gd * gd)
      const load = 1 - 0.25 * Math.min(1.45, this.unload) + 0.12 * this.compression
      // Loose snow on a steep cross-slope cannot hold a full edge.
      const margin = (mountain ? mountainLimit : 119) - Math.abs(this.x - center(this.d))
      const support = inPark ? 1 : 1 - 0.91 * clamp(((mountain ? 31 : 21) - margin) / 10, 0, 1)
      // On polished ice a flat base drifts. Rolling up on the steel
      // edge restores some bite without redirecting momentum instantly.
      const weight = Math.abs(this.steer)
      const biteOnIce = 1 - this.ice * (0.61 - 0.21 * weight)
      const traction = (1 - 0.26 * this.brake) * load * support * biteOnIce
      const cap =
        (ride.cap - 6 * this.powder) * traction * (1 + this.slash * (this.motor ? 0.22 : 0.38))
      // Pressure steers the actual travel direction, even while the upper
      // body is catching up. Ease off as the skis turn up the mountain.
      const sideAngle = Math.sign(this.steer) * bearing
      const across = smooth((sideAngle - (inPark ? 0.76 : 1.12)) / 0.63)
      // Releasing pressure ends the cut before the rider finishes standing up.
      const straighten = input.straighten && !input.turn
      const turn = input.turn ?? 0
      const pressureOnEdge = this.motor
        ? mix(0.38, 1, smooth(Math.abs(turn) * 5))
        : turn * this.steer < 0
          ? 0.12
          : mix(0.54, 1, smooth(Math.abs(turn) * 4))
      const edgeSet = Math.abs(this.brakeEdge)
      const bite =
        (1 - this.revert.release) *
        this.steer *
        pressureOnEdge *
        (0.85 + 0.15 * weight) *
        (1 - across) *
        (1 - 0.92 * edgeSet)
      // Neutral means glide along the current velocity. Resist gravity
      // across the runners while allowing full acceleration along them.
      // Steep banks, powder and near-stalls still wash the edge downhill.
      const traverse = smooth((Math.abs(bearing) - 0.64) / 0.78)
      const hold = inPipe
        ? 0
        : smooth((speed - 3) / 6) * (1 - traverse) * traction * (1 - 0.46 * this.powder)
      const crossSlope = (gravity * (gx * this.v - gd * this.vx)) / Math.max(1, speed)
      // Near straight, damp small lateral drift. At low speeds a loaded
      // edge skids more readily than a flat ski.
      const carry = inPipe
        ? 0
        : smooth((speed - 3 - 9 * weight) / 6) * smooth(Math.abs(this.vx) / 1.2)
      const resistance = mix(1.32, 0.09 + 0.16 * this.powder + 0.88 * traverse, carry)
      const scrub =
        this.vx *
        biteOnIce *
        (straighten
          ? 5 + 1.25 * smooth((speed - 12) / 8)
          : resistance * (1 - weight) + 1.32 * this.brake)
      const supportForce = crossSlope * hold * (1 - weight) * 0.9
      // Setting the opposite edge builds a bank of loose snow to push
      // against. Keep the same load and slope limits on the extra support.
      const bankForce = 5 * this.powder * traction
      // Reward an intentional edge change across a fast traverse. Fade
      // out as the line straightens and keep the same traction ceiling.
      const counter = smooth(-bearing * this.steer * 1.6)
      const redirect =
        !this.motor && turn * this.steer > 0
          ? smooth(-bearing * turn * 3) * smooth((speed - 6) / 10)
          : 0
      const force =
        (cap + bankForce) *
          bite *
          (1 + 0.19 * redirect * biteOnIce) *
          clamp(speed / (11 - 2 * weight), 0, 1) +
        supportForce -
        scrub
      const available = cap + counter * bankForce
      const grip = this.fallen ? 0 : clamp(force, -available, available)
      // Only a turn or an explicit correction rolls the rider onto an edge.
      const bank = (grip / available) * (straighten ? 0.64 : smooth(weight * 4))
      this.edge = approach(this.edge, bank, this.motor ? 20 : 13, tick)
      this.skid = approach(
        this.skid,
        this.fallen ? 1 : clamp(Math.abs(sideSlip) / 4, 0, 1),
        16,
        tick,
      )
      // Rotate momentum with a bounded edge force. Scrubbing across the
      // runner and pushing loose snow both dissipate energy.
      // Freshly displaced volume per metre from the preceding contact step.
      const plow = (this.runners[0].plow + this.runners[1].plow) * 0.5 + this.track.plow * 0.4
      const tuck = pressure ? 0 : this.tuck
      // Once the bases are across the slope, increasing edge angle
      // converts the sideslip into a stop. A wedge scrubs more gently.
      const braking =
        ride.brake *
        (1 - this.ice * 0.49) *
        (this.motor ? 1 : this.board ? 0.67 + 0.51 * edgeSet : 0.77 + 0.55 * edgeSet)
      const drag =
        (this.fallen ? 4.2 + 3.7 * this.powder + speed * (0.27 + 0.19 * this.fall) : 0.047) *
          (1 - 0.48 * this.ice) +
        highSpeedDrag +
        0.00215 * speed * speed * (1 - 0.58 * tuck) +
        this.powder * (0.22 + 0.009 * speed * speed) +
        plow * (0.46 + 0.005 * speed * speed) +
        (inPipe ? 0.035 : 0.09) * Math.abs(grip) * sq(this.steer) +
        (Math.abs(grip * slip) * (0.51 - 0.23 * this.slash)) / Math.max(3, speed) +
        this.slash * (0.4 + 0.065 * speed) * biteOnIce +
        this.revert.release * Math.abs(sideSlip) * (0.29 + 0.38 * this.powder) * biteOnIce +
        this.brake * braking
      this.drag = drag
      // Model a rider pushing into the descent at low speed. This fades
      // into the aerodynamic gain and cannot add thrust on flats or in flight.
      const push =
        tuck *
        clamp(-gd * gravity * 0.34, 0, 1.1) *
        clamp(1 - speed / 21, 0, 1) *
        (1 - 0.72 * this.powder)
      // The belt drives only in contact. Traction falls in powder, when
      // skidding sideways and near the top of the drive's speed range.
      const drive = pressure
        ? 0
        : this.throttle *
          6.8 *
          clamp(1 - speed / (inPark && !inPipe ? 26 : 34), 0, 1) *
          (1 - 0.41 * this.powder - 0.25 * this.skid) *
          (1 - this.ice * 0.42)
      const along = Math.max(0, speed + (push + drive - drag) * tick)
      // A runner entering loose snow slows first. Turn towards it without
      // adding energy or pulling a stationary rider downhill. Edging
      // deliberately across a drift resists the yaw.
      const split = contact.right - contact.left
      const pull = split * Math.min(4.5, 0.012 * speed * speed) * (1 - 0.7 * weight)
      const heading = bearing + ((grip + (this.fallen ? 0 : pull)) * tick) / Math.max(speed, 1)
      const glide = along * Math.cos(heading) - gd * gravity * tick
      this.v = Math.max(
        inPark ? 0 : -speed,
        pressure || this.fallen || speed >= 2
          ? glide
          : Math.max(glide, this.v + tick * (2 - this.v)),
      )
      this.vx = along * Math.sin(heading) - gx * gravity * tick * engaged
      if ((this.fallen || (pressure > 0 && pressure * braking > -gd * gravity)) && speed < 0.12)
        this.v = this.vx = 0
      this.vy = gx * this.vx + gd * this.v
    } else {
      const coast = airCoast(speed, tick)
      this.v *= coast
      this.vx *= coast
      this.vy -= tick * gravityAcceleration
      this.edge = approach(this.edge, 0, 7, tick)
      this.skid = 0
    }
    // Edge grip resists the crosswind. Airborne the entire sled can drift.
    const cross = this.wind - this.vx
    const exposure = this.ground ? 1 - 0.46 * this.tuck - 0.32 * Math.abs(this.edge) : 1
    // Airflow is sheltered by the banks of the park. Over a long jump
    // a strong crosswind can still drift the rider out of the landing.
    const windDrag = this.ground ? 0.0021 * exposure : 0.009
    this.vx += tick * engaged * cross * Math.abs(cross) * windDrag * (inPark && !inPipe ? 0.34 : 1)
    this.d += tick * this.v
    this.x += tick * this.vx
    this.y += tick * this.vy
    if (!inPark) {
      const u = this.x - center(this.d)
      const limit = mountain ? mountainLimit : 119
      if (Math.abs(u) > limit) {
        this.x = center(this.d) + limit * Math.sign(u)
        this.vx = -this.vx * 0.15
      }
    }
  }

  private checkFence(impact: Impact) {
    const ride = this.ride
    if (inPark && this.ground && !this.fallen) {
      // The six-metre mesh panels cause a repeating pulse close to the net.
      const edge = smooth((Math.abs(this.x) - parkFence + 4) / 3.5)
      this.passBy =
        Math.sign(this.x) *
        edge *
        smooth((this.v - 6) / 14) *
        (0.73 + 0.27 * Math.cos((this.d * Math.PI) / 3))
    }
    // Only the park is fenced. The pass continues through the trees.
    if (inPark && Math.abs(this.x) > parkFence - ride.radius) {
      const side = Math.sign(this.x)
      const closing = Math.max(0, this.vx * side)
      this.x = side * (parkFence - ride.radius)
      if (closing > 6) {
        this.crash('Safety net', side, closing)
        this.v *= 0.56
        impact(null, clamp(closing / 10, 0, 1))
      }
      this.vx -= side * closing * 1.24
    }
  }

  private updateFlight(gx: number, input: DriveCommand) {
    const floor = height(this.x, this.d)
    // A cut park lip ends contact at the edge. Sample the last length
    // of the takeoff only, excluding the drop behind the deck.
    if (
      inPipe &&
      this.ground &&
      this.d > 38 &&
      !this.fallen &&
      Math.abs(this.x) >= 8.75 &&
      this.x * this.vx > 0 &&
      Math.abs(this.vx) > 2.8
    ) {
      // Redirect the cross-pipe component up the transition. Leave a
      // slight inward velocity so the rider can re-enter on the same wall.
      const lift = Math.hypot(this.vx, this.vy + 0.315 * this.v)
      this.vy = lift * 0.94 - 0.315 * this.v
      this.vx *= -0.24
      this.y = floor + 0.005
      this.ground = false
      this.unload = 0
    }
    if (inPark && !inPipe && this.ground && !this.fallen && this.v > 3) {
      const past = pastLip(this.d)
      if (past >= 0 && past < tick * this.v) {
        const k = this.vx / this.v
        const x = this.x - k * past,
          d = this.d - past
        const reach = this.motor ? 2.65 : this.board ? 1.74 : 1.92
        const slope = (height(x, d) - height(x - reach * k, d - reach)) / reach
        if (slope > -0.17) {
          this.ground = false
          this.unload = 0
          const along = Math.hypot(this.v, this.vy) / Math.hypot(1, slope)
          this.v = along
          this.vy = slope * along
          if (this.air.pop > 0 || this.air.preload > 0)
            this.air.push(this, gx, slope - gx * k, true)
          this.y = Math.max(floor + 0.001, height(x, d) + past * slope)
        }
      }
    }
    let landed = false
    if (this.ground || this.y <= floor) {
      if (!this.ground) {
        // Lose the component into the snow, keeping momentum along the
        // actual landing slope. The normal is (-gx, -gd, 1).
        const contact = grade(this.x, this.d)
        this.slope = contact
        const [nx, nd] = contact
        const normal2 = 1 + nx * nx + nd * nd
        const closing = Math.max(0, nx * this.vx + nd * this.v - this.vy)
        const impulse = closing / normal2
        this.vx -= nx * impulse
        this.v = this.v - nd * impulse
        this.vy = nx * this.vx + nd * this.v
        const landing = closing / Math.sqrt(normal2)
        if (landing > 1.4) {
          this.compression = clamp((landing - 0.85) * 0.12, 0, 1)
          landed = true
        }
        if (this.air.airtime) this.air.land(this, landing)
        this.grab = 0
      }
      this.ground = true
      this.y = floor
    }
    if (!this.ground && !this.fallen) {
      if (!this.air.airtime) {
        this.grabTime = 0
        this.air.start(this, height, airCoast, tick)
      }
      this.air.fly(this, tick, input)
    }
    return landed
  }

  private alignToTerrain({ cosine, sine }: Contact) {
    this.travel += tick * Math.hypot(this.v, this.vx, this.vy)
    if (this.motor) {
      const forward = this.v * cosine - this.vx * sine
      const rolling = this.reverseTime > 0.36 ? forward : forward * (1 - 0.83 * this.brake)
      this.trackDistance += tick * (rolling + this.throttle * (this.ground ? 2.1 : 3.6))
    }
    // Start an airborne pose from the same plane as the planted gear,
    // including a steep takeoff or a turn on a bank.
    if (!this.motor && !this.ground && this.air.airtime <= tick) {
      const [gx, gd] =
        inPark && !inPipe
          ? grade(this.x - this.vx * tick, this.d - this.v * tick, true)
          : this.slope!
      const c = Math.cos(this.contactYaw),
        t = Math.sin(this.contactYaw)
      this.pitch = Math.atan(gd * c - gx * t)
      this.roll = Math.atan((gx * c + gd * t) * Math.cos(this.pitch)) - this.edge * 0.084
      return
    }
    if (!this.motor && this.ground) return
    const yaw = this.yaw
    // Spot the landing. During flight, the base follows the trajectory
    // and then lines up with the approaching snow before it touches.
    const reach = Math.min(0.31, this.air.remaining)
    const [bank, fall] = this.ground
      ? this.slope!
      : grade(this.x + reach * this.vx, this.d + reach * this.v)
    const surfacePitch = Math.atan(fall * Math.cos(yaw) - bank * Math.sin(yaw))
    const ballistic = Math.atan2(this.vy, Math.max(4, this.v))
    const align = this.ground ? 1 : 1 - clamp((this.air.remaining - 0.05) / 0.31, 0, 1)
    this.pitch = approach(this.pitch, mix(ballistic, surfacePitch, align), 5 + align * 14, tick)
    this.roll = approach(
      this.roll,
      Math.atan(bank * Math.cos(yaw) + fall * Math.sin(yaw)) * align - this.edge * 0.084,
      8 + align * 6,
      tick,
    )
  }

  private collide(props: Prop[], impact: Impact, [gx, gd]: number[], { speed, pressure }: Contact) {
    const ride = this.ride
    // Landing partway over a rock can leave a deep overlap. Resolve the
    // velocity immediately, then ease out along the contact normal with
    // one separation budget per step, even between several obstacles.
    let separation = 6 * tick
    for (const p of props) {
      if (p.broken || Math.abs(p.d - this.d) > 6) continue
      const dx = this.x - p.x,
        dd = p.d - this.d
      const fence = p.type === 'Fence' || p.type === 'Flag'
      // Weight the closest side of the rider by clearance from the
      // obstacle, not the distance to the centre of a large boulder.
      const radius = fence ? (p.type === 'Flag' ? 0.07 : 1.55) : solidRadius(p)
      const r = radius + ride.radius
      if (
        speed > 7 &&
        !this.fallen &&
        Math.abs(dx) < r + 3.6 &&
        this.y + 1.8 > p.y &&
        this.y <
          p.y + (fence ? 1.6 : p.type === 'Rock' ? (p.rock?.top ?? 1.06 * p.scale) : 6 * p.scale)
      ) {
        const range = Math.hypot(dx, dd) - r
        const intensity = smooth((speed - 7) / 15) * smooth(1 - range / 3.6)
        if (intensity > Math.abs(this.passBy)) this.passBy = -Math.sign(dx) * intensity
      }
      if (fence) {
        if (Math.abs(dx) < r && Math.abs(dd) < ride.reach * 0.86 && this.y < p.y + 1.48) {
          p.broken = true
          this.v *= 0.94
          impact(p, 0.44)
        }
        continue
      }
      const stone = p.type === 'Rock',
        lodge = p.type === 'Lodge'
      const distance2 = sq(dx) + sq(dd)
      if (
        p.type === 'Spruce' &&
        !p.brushed &&
        !p.struck &&
        speed > 0.6 &&
        dd >= 0 &&
        distance2 > r * r &&
        distance2 < sq(ride.radius + 0.01 + 2.19 * p.scale) &&
        this.y - p.y < 4.4 * p.scale &&
        this.y + 1.35 > p.y
      ) {
        p.brushed = true
        // Measure the nearest pass along the incoming path, not just
        // penetration on the first frame inside the canopy.
        const miss = Math.abs(dx * this.v + dd * this.vx) / speed
        const reach = clamp((ride.radius + 2.19 * p.scale - miss) / (1.75 * p.scale), 0, 1)
        const force = clamp(speed / 26, 0.12, 0.62) * (0.42 + 0.58 * reach)
        this.brush = force
        this.brushSide = -Math.sign(dx)
        this.v *= 1 - 0.078 * force
        // A brush cannot steer the player clear of a trunk impact.
        if (miss > r) this.vx -= this.brushSide * force * Math.min(1.25, speed * 0.08)
        impact(p, force, 'brush')
      }
      if (distance2 > r * r || (stone && this.y > p.y + (p.rock?.top ?? 1.06 * p.scale))) continue
      // Resolve against the actual contact normal. Preserve tangential
      // motion, even if the chosen route passes outside the obstacle.
      const distance = Math.sqrt(distance2)
      const nx = distance ? dx / distance : 0
      const nd = distance ? -dd / distance : -1
      const overlap = Math.min(separation, (r - distance) * 0.45)
      separation -= overlap
      this.x += nx * overlap
      this.d += nd * overlap
      this.y = Math.max(this.y, height(this.x, this.d))
      const closing = -(nx * this.vx + nd * this.v)
      // At walking pace step sideways or walk the track around the
      // obstruction. Holding the other edge chooses the exit side.
      if (nd < 0 && !this.fallen && speed < 1.6 && !pressure) {
        const side =
          Math.abs(nx) < 0.35 && Math.abs(this.steer) > 0.1
            ? Math.sign(this.steer)
            : Math.sign(nx) || 1
        const push = Math.max(0, 1.25 - this.vx * side) * (1 - Math.exp(-6 * tick))
        this.vx -= nd * side * push
        this.v = Math.max(0, this.v + nx * side * push)
      }
      if (closing <= 0) continue
      this.vx += nx * closing
      this.v = inGlacier ? this.v + nd * closing : Math.max(0, this.v + nd * closing)
      // A glancing strike can be ridden out. A square hit buckles the
      // rider and leaves a small rebound, without moving them to a new line.
      if (this.hit > 0 || p.struck) continue
      p.struck = true
      const side = Math.sign(nx) || Math.sign(this.steer) || 1
      this.vx += side * Math.min(2.1, closing * 0.18)
      if (closing > (this.motor ? 9 : 7.8)) {
        // Rebound away from the contact face while retaining the
        // tangential slide. A square impact must clear the obstacle.
        const rebound = Math.min(3.4, closing * 0.18)
        this.vx += nx * rebound
        this.v += nd * rebound
        this.crash(stone ? 'Rock' : lodge ? 'Lodge' : 'Tree', -side, closing)
      }
      if (this.ground) this.vy = gx * this.vx + gd * this.v
      this.hit = 0.48
      impact(p, clamp(closing / 14, 0.12, 0.97))
    }
  }

  private updateRunners({ cosine, sine, left, right, sideSlip, engaged }: Contact) {
    const ride = this.ride
    for (const blade of this.runners) {
      blade.x = this.x + blade.side * (this.spacing * cosine + this.stagger * sine)
      blade.d = this.d + blade.side * (this.spacing * sine - this.stagger * cosine)
      if (this.motor) {
        blade.x -= ride.axle * sine
        blade.d += ride.axle * cosine
      }
      blade.depth = this.motor ? powderDepth(blade.x, blade.d) : blade.side < 0 ? left : right
      // Tail slip includes the sideways sweep behind the centre of mass.
      blade.yaw = this.gearYaw + blade.side * this.wedge + this.steering
      blade.slip = sideSlip + this.turnRate * ride.reach * 0.615 + blade.side * this.v * this.wedge
      blade.load = this.ground
        ? 1 + (this.board ? 1 : -1) * blade.side * this.edge * 0.53 + this.compression * 0.69
        : 0
      // The downhill ski carries most of a hockey stop. On a board,
      // the uphill steel edge cuts and the downhill edge clears the snow.
      if (this.ground && this.brakeEdge) {
        const bias = this.board ? -0.93 : 0.54
        const support = 1 + bias * blade.side * Math.sign(this.brakeEdge) + this.compression * 0.69
        blade.load = mix(blade.load, support, Math.abs(this.brakeEdge))
      }
      if (this.stride.boardContact) {
        blade.x += this.stride.boardContact * sine
        blade.d -= this.stride.boardContact * cosine
        blade.yaw += this.stride.boardYaw
      } else if (this.skiing && this.stride.effort) {
        const side = blade.side
        const back = this.stride.skateBack(side)
        const across = side * this.stride.spread(side)
        blade.x += across * cosine + back * sine
        blade.d += across * sine - back * cosine
        blade.yaw += this.stride.skateYaw(side)
        blade.load *=
          (1 - 0.56 * side * this.stride.swing) * smooth(1 - this.stride.lift(side) / 0.04)
      }
      blade.load *= 1 - 0.38 * this.revert.release
      const digging =
        0.38 * this.slash +
        0.51 * this.skid +
        0.24 * Math.abs(this.edge) +
        0.44 * this.brake +
        0.24 * blade.depth
      blade.churn = clamp(
        (digging + 0.42 * this.compression) * blade.load * engaged * (1 - this.ice),
        0,
        1,
      )
    }
    if (this.motor) {
      const track = this.track
      track.x = this.x + 0.575 * sine
      track.d = this.d - 0.575 * cosine
      track.yaw = this.yaw
      track.depth = powderDepth(track.x, track.d)
      track.load = this.ground ? 1.29 + this.compression * 0.6 : 0
      track.slip = sideSlip + 0.575 * this.turnRate
      track.churn = clamp(
        (0.12 +
          0.36 * this.skid +
          0.34 * this.throttle +
          0.41 * this.brake +
          0.22 * track.depth +
          0.4 * this.compression) *
          engaged *
          (1 - this.ice),
        0,
        1,
      )
    }
  }
}
