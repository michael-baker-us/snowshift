import { approach, clamp, mix, smooth, sq } from '../../shared/math.ts'
import type { Prop, DriveCommand, Runner, Rider, Impact } from '../types.ts'
import { Revert } from './revert.ts'
import { Stride } from './stride.ts'
import { Wipeout } from './wipeout.ts'
import { Aerial } from './aerial.ts'
import { feature, parkLength, inPark } from '../terrain/park.ts'
import { height, grade, powderDepth, surfaceIce } from '../terrain/heightfield.ts'
import { tick } from './physicsClock.ts'
import { rides, runner, type Contact } from './contact.ts'
import { prepareTakeoff, updateGrab, updateFlight } from './flight.ts'
import { integrate } from './integration.ts'
import { checkFence, collide } from './collisions.ts'
import { alignToTerrain, updateRunners } from './runners.ts'

// Implicit critically damped spring. The current rate carries through
// a reversal so neither a tap nor a sudden release snaps the joint.
function springRate(value: number, target: number, rate: number, response: number) {
  return (rate + tick * response * response * (target - value)) / sq(1 + tick * response)
}

export class Sled {
  ride = rides.snowmobile
  x = 0
  d = 0
  y = height(0, 0)
  vx = 0
  // A rolling drop-in gives the first kicker a useful approach.
  v = inPark ? 8 : 0
  vy = 0
  grind = 0
  balance = 0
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
    prepareTakeoff(this, input, slope)
    const contact = this.updateControls(input)
    integrate(this, slope, contact, input)
    this.passBy = 0
    checkFence(this, impact)
    if (inPark && !this.motor && this.railContact()) {
      this.stride.reset()
      this.grab = 0
      return
    }
    updateGrab(this, input)
    const landed = updateFlight(this, slope[0], input)
    alignToTerrain(this, contact)
    collide(this, props, impact, slope, contact)
    this.stride.update(this, !!contact.pressure, tick)
    updateRunners(this, contact)
    if (landed) impact(null, this.compression)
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
    const highSpeedDrag = inPark
      ? (0.052 - 0.013 * this.tuck) * sq(Math.max(0, speed - 15.1))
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
}
