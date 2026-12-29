import type { ArtStyle } from '../../shared/art.ts'
import { approach, clamp, mix, smooth } from '../../shared/math.ts'
import type { Sled } from '../physics/sled.ts'
import { FallPose } from './fallPose.ts'
import type { IdleMode } from './idleMotion.ts'
import { RiderMotion } from './riderMotion.ts'

// One per rig. All joints read the same filtered motion, even when the
// renderer draws between fixed steps or switches to a stationary preview.
export class RiderStance {
  private previous?: Sled
  private previousRide?: Sled['ride']
  private extension = 0
  readonly fall = new FallPose()
  response = new RiderMotion()
  airborne = 0
  load = 0
  follow = 0
  landing = 0
  pace = 0
  stanceSign = 0
  pivoting = 0
  skid = 0
  steel = 0
  edge = 0
  counter = 0
  switched = 0
  lead = 0
  open = 0
  push = 0
  transfer = 0
  step = 0
  rise = 0
  correction = 0
  flinch = 0
  spread = 0
  hockey = 0
  heels = 0
  toes = 0
  moving = 0
  unweight = 0
  release = 0
  tuck = 0
  swing = 0
  toeSide = 0
  heelSide = 0
  flex = 0
  hold = 0
  tweak = 0
  unwind = 0
  twist = 0
  railLook = 0
  railLean = 0

  update(
    s: Sled,
    motion: number,
    dt: number,
    gx: number,
    gd: number,
    style: ArtStyle,
    mode: IdleMode = 'riding',
  ) {
    this.fall.update(s)
    if (this.previous !== s || this.previousRide !== s.ride || !motion) {
      this.airborne = this.load = this.follow = this.landing = this.extension = this.release = 0
      if (this.previous) this.response = new RiderMotion()
    }
    this.previous = motion ? s : undefined
    this.previousRide = s.ride
    const motor = s.motor
    const board = s.board
    const { weight, slideAngle, spin } = s.rail
    this.pace = clamp(s.v / 17, 0, 1)
    const air = s.air
    // Legs tip the skis first. The pelvis rolls through the turn and
    // the pole hands trail behind it as the new outside foot loads.
    // After a 180 the rig faces the other way. Keep the loaded edge on
    // the same side of the trail as the snow contact and spray.
    this.stanceSign = air.switchStance ? -1 : 1
    this.pivoting = s.revert.release
    this.skid = Math.abs(s.slide)
    this.steel = this.stanceSign * s.brakeEdge
    this.edge =
      (1 - 2 * s.switchWeight) *
      (s.edge * 0.48 + s.steer * 0.52) *
      (1 - 0.78 * this.airborne) *
      (1 - smooth(this.skid / 0.65)) *
      (1 - this.pivoting) *
      (s.grind ? 0 : 1 - weight)
    const coil = s.coil ?? 0
    this.counter = air.windup * 0.35 + air.lead * 0.28 - air.shift * 0.85

    // Different response times for the feet, hips and shoulders. Let the
    // poles and trailing arm finish a swing after an edge change.
    if (motion) this.response.update(s, gx, gd, dt, mode)
    const { absorb, guard, balance, crosswind, carve, idle } = this.response
    // The binding frame stays fixed on the rider. Transfer the leading
    // knee and shoulder across it as the other end comes downhill.
    this.switched = this.response.switchLook
    this.lead = 1 - 2 * this.switched
    this.open = s.skiing ? this.switched * air.switchShoulder * (1 - s.fall) : 0
    const stride = s.stride
    this.push = motion * stride.effort
    this.transfer = motion * stride.swing
    this.step = motion * stride.reach
    this.rise = motion * stride.rise
    const brace = Math.abs(guard)
    this.correction = this.stanceSign * (0.12 * crosswind + 0.16 * guard + 0.095 * balance)
    this.extension = approach(
      this.extension,
      air.extension,
      air.extension > this.extension ? 24 : 10,
      dt,
    )
    const crouch = s.tumble.crouch
    this.flinch = s.tumble.fold * s.fall
    this.spread = this.extension + this.response.recovery + 0.51 * this.flinch
    this.load = approach(this.load, this.edge, motor ? 15 : board ? 8.7 : 10.2, dt)
    this.follow = approach(this.follow, this.load, motor ? 6.5 : 5.7, dt)
    this.landing = approach(
      this.landing,
      s.compression,
      s.compression > this.landing ? (motor ? 28 : 11) : 6,
      dt,
    )
    this.airborne = approach(this.airborne, s.ground ? 0 : air.jumping ? 1 : 0.21, 8, dt)
    // Separate leg compression from the aerodynamic tuck. A rider
    // held forward still extends at release and reaches for the landing.
    const downhill =
      s.tuck *
      (1 - weight) *
      (1 - this.push) *
      (1 - crouch) *
      (1 - s.fall) *
      (1 - this.pivoting) *
      (1 - 0.57 * Math.abs(this.open))
    const braking = this.response.stop
    const pivot = this.stanceSign * this.response.slide
    const bite = this.stanceSign * this.response.brakeEdge
    this.hockey = s.skiing ? pivot : 0
    const wedge = s.wedgePressure
    this.heels = board ? Math.max(0, bite) : 0
    this.toes = board ? Math.max(0, -bite) : 0
    this.moving = smooth(Math.hypot(s.v, s.vx) / 6)
    // Briefly unweight to free the tails, absorb the edge set with
    // the knees, then relax into a balanced stance at rest.
    this.unweight = Math.max(0, this.skid - Math.abs(pivot))
    const settle = Math.abs(bite) * this.moving
    // Extend slightly as the old edge unloads, then bend the
    // outside leg again as pressure builds across the new edge.
    const unloading =
      !motor && s.ground ? Math.abs(this.load - this.edge) * (1 - Math.abs(this.edge)) : 0
    this.release = approach(this.release, unloading, 16, dt)
    this.tuck = downhill * (1 - this.airborne) * (1 - 0.73 * this.landing) + air.tuck * 0.83
    this.swing = this.load - this.follow
    // Toe turns reach down the fall line. On heels, sit back over the
    // highbacks and lower the leading glove towards the snow.
    const edging = board ? this.pace * (1 - this.airborne) * (1 - s.fall) : 0
    this.toeSide = edging * smooth((this.load - 0.22) / 0.74)
    this.heelSide = edging * smooth((-this.load - 0.22) / 0.74)
    const settlePivot = smooth((s.revert.phase - 0.5) / 0.29) * smooth((1 - s.revert.phase) / 0.21)
    const stance =
      0.29 * settlePivot -
      0.16 * this.pivoting +
      0.13 * Math.abs(this.open) +
      0.32 * this.pace +
      0.19 * absorb +
      0.14 * brace +
      0.06 * Math.abs(crosswind) +
      0.35 * Math.abs(this.load) +
      carve.bend +
      0.34 * idle.bend +
      0.13 * this.heelSide +
      0.36 * s.slash +
      0.24 * braking +
      0.18 * wedge +
      0.14 * this.heels +
      0.31 * settle -
      0.5 * this.unweight -
      0.29 * this.release +
      (style === 'original' || board ? 0.48 : 0.58) * downhill +
      (board ? 0.54 : 0.43) * this.push -
      (board ? 0.41 : 0.31) * this.rise
    this.flex = clamp(
      stance * (1 - this.airborne) +
        this.airborne * (0.23 + 0.78 * air.tuck - 0.13 * this.extension) +
        0.78 * this.landing +
        0.56 * coil +
        (motor ? 0.23 : 0.42) * s.fall +
        0.29 * crouch +
        0.84 * this.flinch,
      0,
      1,
    )
    this.flex = mix(
      this.flex,
      0.64 +
        0.23 * this.landing +
        0.11 * Math.abs(s.balance) +
        0.17 * coil -
        0.16 * Math.abs(spin.lead),
      weight,
    )
    const hand = s.grabSide
    this.hold = smooth(s.grab)
    this.tweak = -hand * 0.96 * this.hold
    this.unwind = s.slash * this.load
    this.twist = motor
      ? -0.1 * this.load + this.counter * 0.24
      : (board
          ? -Math.PI / 2 +
            this.lead *
              (0.86 -
                0.15 * this.follow -
                0.62 * this.heels -
                0.48 * this.toes -
                0.17 * this.heelSide +
                0.12 * this.toeSide)
          : 0.18 * this.load +
            0.13 * this.follow -
            0.96 * this.hockey * (1 - this.switched) -
            1.27 * this.open) +
        this.counter +
        (board ? -0.21 * this.lead : 0.14) * carve.change +
        (board ? 0.19 : 0.13) * idle.shoulder +
        0.51 * this.unwind +
        this.tweak * (board ? 0.59 : 0.2) +
        (board ? -0.34 * this.transfer + 0.18 * this.step : 0.31 * this.step - 0.11 * this.transfer)
    // Spot the exit from the slide. During a spin the head and shoulders
    // lead the feet, without trying to counter-rotate a whole revolution.
    this.railLean = weight * (s.balance * (1.55 - 0.55 * Math.abs(s.balance)) + 0.17 * s.steer)
    this.railLook = (board ? -Math.PI * this.switched : -Math.PI * this.open) - slideAngle
    if (weight) {
      const shoulder = board
        ? -Math.PI / 2 + 0.52 * this.lead - 0.34 * slideAngle
        : 0.61 * this.railLook
      this.railLook += 0.74 * spin.lead
      this.twist = mix(this.twist, shoulder - 0.14 * this.railLean + 0.4 * spin.lead, weight)
    }
  }
}
