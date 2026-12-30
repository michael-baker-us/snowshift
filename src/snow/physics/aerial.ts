import { clamp, smooth, unit } from '../../shared/math.ts'
import type { Sled } from './sled.ts'
import type { DriveCommand } from '../types.ts'

// A board supplies its own surface, takeoff and crash response. Once airborne
// the rider shares the same inertia, rotation limits and landing checks.
export type AirBody = Pick<
  Sled,
  | 'x'
  | 'd'
  | 'y'
  | 'v'
  | 'vx'
  | 'vy'
  | 'ground'
  | 'grind'
  | 'motor'
  | 'board'
  | 'skiing'
  | 'powder'
  | 'brake'
  | 'contactYaw'
  | 'steer'
  | 'edge'
  | 'compression'
  | 'heldGrab'
  | 'skid'
  | 'air'
  | 'crash'
  | 'fallen'
  | 'tumble'
  | 'fall'
>

const turns = {
  left: { name: 'Left 360', axis: 'spin', sign: 1 },
  right: { name: 'Right 360', axis: 'spin', sign: -1 },
  front: { name: 'Frontflip', axis: 'flip', sign: -1 },
  back: { name: 'Backflip', axis: 'flip', sign: 1 },
} as const

export type Trick = keyof typeof turns
type Move = (typeof turns)[Trick]
type Rotation = Move & {
  compact: number
  momentum: number
  target: number
  start: number
  twist: number
}
type Trajectory = (x: number, d: number) => number

// Leave time to react to the lip on a phone. The remaining flight time
// and inertia still limit how much rotation the rider can complete.
export function trickWindow(duration: number, combo: boolean) {
  return (combo ? 0.5 : 0.4) + 0.27 * smooth((duration - 2.1) / 0.88)
}
const tau = Math.PI * 2
const spinCompact = 0.99
const spinAcceleration = 24
const correctionCutoff = 0.22

function minimumTime(s: AirBody, spin: boolean) {
  const inertia = s.motor ? 1.3 : s.board ? 0.96 : 1
  return (spin ? 0.93 : 1.06) * inertia
}

function spinLimit(s: AirBody) {
  return tau / (minimumTime(s, true) * 0.88 * (1 + 0.59 * spinCompact))
}

// Integral of smoothstep from zero to t. Account for the tuck still
// available at the instant the rider asks for a different landing.
function area(t: number) {
  return t * t * t * (1 - 0.5 * t)
}

function rotationSpan(air: Aerial, compact = spinCompact) {
  const t = air.airtime / air.duration
  const folded =
    t < 0.31
      ? 0.59 - 0.26 * area(unit((t - 0.05) / 0.26))
      : t < 0.63
        ? 0.77 - t
        : 0.28 * area(unit((0.91 - t) / 0.28))
  return air.remaining + compact * air.duration * folded
}

function wrap(angle: number) {
  return angle - tau * Math.round(angle / tau)
}

// Forecast once at release. This informs the rider's wind-up and when
// to extend the legs. It never changes the trajectory or snaps a turn.
function flight(s: AirBody, height: Trajectory, drag: Trajectory, h: number) {
  let x = s.x,
    d = s.d,
    y = s.y,
    v = s.v,
    vx = s.vx,
    vy = s.vy
  let gap = y - height(x, d)
  const dt = 1 / 30
  for (let i = 0; i < 120; i++) {
    const coast = drag(Math.hypot(v, vx), dt)
    vx *= coast
    v *= coast
    x += dt * vx
    d += dt * v
    y += dt * (vy - 4.905 * (dt + h))
    vy -= dt * 9.81
    const next = y - height(x, d)
    if (next <= 0) return (i + gap / Math.max(0.0001, gap - next)) * dt
    gap = next
  }
  return 4
}

function describe(move: Rotation) {
  if (move.target === 1) return move.name
  if (move.axis === 'flip') return 'Double ' + move.name
  return (move.sign > 0 ? 'Left ' : 'Right ') + move.target * 360
}

export class Aerial {
  airtime = 0
  spin = 0
  flip = 0
  tuck = 0
  preload = 0
  pop = 0
  cooldown = 0
  queueTime = 0
  resultTime = 0
  result = ''
  moves: Rotation[] = []
  switchStance = false
  switchShoulder = 1
  queued?: Move
  heldJump = false
  consumed = false
  duration = 0
  private startD = 0
  private startX = 0
  distance = 0
  flightTime = 0
  private popped = false

  // A small terrain ripple can briefly unload both skis. Keep steering
  // through it unless the rider deliberately jumped or asked for a trick.
  get jumping() {
    // A completed flight retains its duration and rotations until the next takeoff.
    if (!this.airtime && !this.remaining) return this.popped
    return this.popped || this.duration >= 0.68 || !!this.tweak || this.moves.length > 0
  }

  tweak: Move | null = null
  tweakTime = 0
  windup = 0
  extension = 0
  recovery = 0
  shift = 0
  tip = 0
  remaining = 0
  lead = 0
  look = 0

  cancel(motor: boolean) {
    const pitching = !motor && this.moves.find((move) => move.axis === 'flip')
    this.popped = false
    this.moves.length = 0
    this.tweak = null
    this.queueTime = this.preload = this.pop = this.airtime = this.remaining = 0
    this.extension = this.resultTime = 0
    this.consumed = true
    this.cooldown = 0.35
    // Keep a shifty and its shoulder counter-rotation through contact.
    // The usual ground damping releases both along with the tuck.
    this.spin = wrap(this.spin)
    this.flip = wrap(this.flip)
    // Past horizontal the shoulders have gone over. Keep rotating in
    // the direction of the missed flip as the remaining angle damps.
    if (pitching && this.flip * pitching.sign > Math.PI / 2) this.flip -= pitching.sign * tau
  }

  prepare(s: AirBody, input: DriveCommand, h: number, toLip: number) {
    this.cooldown = Math.max(0, this.cooldown - h)
    this.resultTime = Math.max(0, this.resultTime - h)
    this.queueTime = Math.max(0, this.queueTime - h)
    // A spin on the deck belongs to the grind. Only a simultaneous
    // pop should carry that command into the next flight.
    const onRail = s.grind && !input.jump && (input.trick === 'left' || input.trick === 'right')
    if (input.trick && !onRail && Object.hasOwn(turns, input.trick)) {
      this.queued = turns[input.trick]
      this.queueTime = 0.32
    }
    const press = input.jump && !this.heldJump
    this.heldJump = !!input.jump
    if (!s.ground) return false
    if (this.tuck) this.tuck = s.fallen ? this.tuck * Math.exp(-12 * h) : 0
    this.recovery *= Math.exp(-7 * h)
    this.lead *= Math.exp(-10 * h)
    this.look *= Math.exp(-14 * h)
    // On a failed landing let the rider fold into the fall from the
    // actual landing angle. Never replace an inverted pose with upright.
    if (s.fallen && !s.motor) {
      this.spin *= Math.exp(-(1 + 6 * s.fall) * h)
      const pitch = this.flip * Math.exp(-(2 + 4.5 * s.fall ** 2) * h)
      this.flip += clamp(pitch - this.flip, -8 * h, 8 * h)
    } else {
      this.spin *= Math.exp(-11 * h)
      this.flip *= Math.exp(-15 * h)
    }
    this.shift *= Math.exp(-12 * h)
    this.tip *= Math.exp(-14 * h)
    this.extension = 0
    const setup = this.queueTime > 0 && this.queued?.axis === 'spin' ? -this.queued.sign : 0
    this.windup += (setup - this.windup) * (1 - Math.exp(-14 * h))
    // Crouch on approach. Holding before the jump loads a
    // stronger release. Rolling over a lip consumes the held preload.
    if (!input.jumpHeld && !press) this.consumed = false
    const loading = input.jumpHeld && !this.consumed && !this.cooldown
    this.preload = loading
      ? Math.min(1, this.preload + h / 0.42)
      : press || this.pop > 0
        ? this.preload
        : 0
    if (this.cooldown || this.consumed) return false
    if (press) {
      this.consumed = true
      if (toLip > 0 && toLip < 0.17) this.pop = 0.19
      else return true
    }
    this.pop = Math.max(0, this.pop - h)
    return false
  }

  // Push against the snow, along the local normal. A loaded suspension
  // releases much less energy per kilogram than a skier's legs.
  push(s: AirBody, gx: number, gd: number, lip: boolean) {
    this.popped = true
    const power = s.motor ? 1.42 + 0.51 * this.preload : 2.23 + 1.04 * this.preload
    const force =
      (power * (1 - 0.38 * s.brake) * (1 - 0.26 * s.powder) * (lip ? 0.34 : 1)) /
      Math.hypot(1, gx, gd)
    s.vx -= gx * force
    s.v = Math.max(0, s.v - gd * force)
    s.vy += force
  }

  start(s: AirBody, height: Trajectory, drag: Trajectory, h: number) {
    this.moves.length = 0
    this.spin = this.flip = this.shift = this.tip = 0
    this.pop = this.preload = this.resultTime = 0
    this.consumed = true
    this.startD = s.d
    this.startX = s.x
    this.distance = this.flightTime = 0
    this.remaining = flight(s, height, drag, h) + h * 0.5
    this.duration = this.remaining
    this.tuck = 0
  }

  get spinMove() {
    return this.moves.find((m) => m.axis === 'spin')
  }

  get landingSwitch() {
    const spin = this.airtime && this.spinMove
    return this.switchStance !== (!!spin && !Number.isInteger(spin.target))
  }

  // The shoulders have already turned by 'twist' beyond the feet. Even
  // at full extension that motion takes time to check. Never rewind it.
  private reachable(s: AirBody, spin: Rotation, target: number) {
    if (target < 0.5 || target > 2 || this.remaining < correctionCutoff) return false
    const angle = target * tau - (this.spin + spin.twist) * spin.sign
    const speed = Math.abs(spin.momentum)
    const limit = spinLimit(s)
    const ramp = (1 + spin.compact * this.tuck) / (2 * spinAcceleration)
    const minimum = speed * speed * ramp
    const span = rotationSpan(this, spin.compact * (1 - 0.28 * s.brake))
    const maximum = limit * span - (limit - speed) ** 2 * ramp
    return angle >= minimum - 0.12 && angle <= maximum + 0.12
  }

  // Check to the earlier stance first, then try the next matching
  // orientation further round the same spin.
  alternateTarget(s: AirBody, spin: Rotation) {
    if (this.reachable(s, spin, spin.target - 0.5)) return spin.target - 0.5
    if (this.reachable(s, spin, spin.target + 0.5)) return spin.target + 0.5
  }

  private changeLanding(s: AirBody) {
    const spin = this.spinMove
    if (spin) {
      spin.target = this.alternateTarget(s, spin) ?? spin.target
    } else if (rotationSpan(this) * spinLimit(s) >= Math.PI) {
      const right = s.board ? this.switchStance : s.steer > 0.21
      this.throw(s, right ? turns.right : turns.left, true)
    }
  }

  private steerSpin(s: AirBody, spin: Rotation, pressure: number, h: number) {
    // A held turn pulls the rotation forward. Ease into the spot on
    // release and leave the last instant of extension to momentum alone.
    if (this.remaining < 0.14) return
    const angle = spin.target * tau - (this.spin + spin.twist) * spin.sign
    const drive = -spin.sign * pressure * smooth((this.remaining - 0.26) / 0.55)
    const limit = spinLimit(s)
    const pace = clamp(angle / rotationSpan(this), 0, limit)
    // Keep enough range to finish the turn after easing off on a short jump.
    const wanted = pace + drive * Math.min(0.36 * pace, limit - pace)
    const step = spinAcceleration * h
    spin.momentum += clamp(spin.sign * wanted - spin.momentum, -step, step)
  }

  private throw(s: AirBody, move: Move, changeStance = false) {
    if (this.tweak) return
    const spin = move.axis === 'spin'
    const minimum = minimumTime(s, spin)
    const current = this.moves.find((m) => m.axis === move.axis)
    if (current) {
      if (spin && !s.motor) {
        const repeat = current.sign === move.sign
        const target = current.target + (repeat ? 0.5 : -0.5)
        if (repeat && current.target === 1 && this.reachable(s, current, 2)) current.target = 2
        else if (this.reachable(s, current, target)) current.target = target
        return
      }
      // A second cue spends the remaining range of the tuck. Limit the
      // rate instead of guaranteeing enough rotation to land the move.
      if (this.remaining < correctionCutoff || current.target !== 1) return
      if (current.sign === move.sign) {
        const limit = tau / (minimum * 0.88 * (1 + 0.59 * current.compact))
        const extra = tau / (this.remaining * (1 + 0.64 * current.compact))
        current.momentum = move.sign * Math.min(limit, Math.abs(current.momentum) + extra)
        current.target = 2
      }
      return
    }
    // On a small lip there can be enough flight for switch but not
    // a full spin. Only an early, deliberate cue can commit to a 180.
    const shortHop =
      spin &&
      !s.motor &&
      !this.moves.length &&
      this.airtime <= 0.24 &&
      this.remaining < minimum * 0.91
    const half = changeStance || shortHop
    const window = trickWindow(this.duration, this.moves.length > 0)
    if (
      (!changeStance && this.airtime > window) ||
      this.remaining < minimum * (half ? 0.56 : 0.91) ||
      (this.moves.length && this.duration < 1.55)
    ) {
      if (changeStance || this.moves.length || this.remaining < 0.14) return
      this.tweak = move
      this.tweakTime = this.remaining
      return
    }
    const compact = s.motor ? 0.27 : spin ? spinCompact : 1.53
    if (spin && !s.motor && !this.switchStance) this.switchShoulder = move.sign
    const target = half ? 0.5 : 1
    // Rate = L / I. Choose an initial impulse using the portion of the
    // tuck still available at release and the rider's takeoff edge.
    const span = Math.max(rotationSpan(this, compact), minimum * target * (1 + 0.59 * compact))
    const wind = spin ? 1 - 0.067 * move.sign * s.edge : 1 - 0.035 * Math.abs(s.steer)
    const momentum = (move.sign * tau * target * wind) / span
    this.moves.push({ ...move, compact, momentum, target, start: this.airtime, twist: 0 })
    this.tweak = null
  }

  fly(s: AirBody, h: number, input: DriveCommand) {
    if (this.queueTime > 0 && this.queued) {
      this.throw(s, this.queued)
      this.queueTime = 0
    }
    if (input.switchStance && !s.motor && this.airtime && this.jumping) this.changeLanding(s)
    const t = unit((this.airtime + h * 0.5) / this.duration)
    // Area under this envelope is .59. Opening early with the brake
    // increases inertia, so the rider can actually come up short.
    const shape = smooth((t - 0.05) / 0.26) * smooth((0.91 - t) / 0.28)
    const first = this.moves[0]
    const gather = !first ? 0 : s.motor ? 1 : smooth((this.airtime - first.start) / 0.16)
    this.tuck = this.jumping ? shape * (0.49 + 0.51 * gather) * (1 - 0.28 * s.brake) : 0
    this.lead = 0
    this.look = 0
    this.extension = this.jumping ? smooth((t - 0.67) / 0.28) : 0
    this.windup *= Math.exp(-13 * h)
    for (const move of this.moves) {
      if (move.axis === 'spin' && !s.motor) this.steerSpin(s, move, input.spinPressure ?? 0, h)
      const rate = move.momentum * (1 + move.compact * this.tuck)
      // A cue changes the angular momentum first. The shoulders wind
      // ahead while the feet catch up, including a second spin or check.
      // Unwind progressively as the legs extend for touchdown.
      const lag = s.motor ? 0 : 0.082 * smooth((this.remaining - 0.11) / 0.69)
      const change = rate * h + move.twist
      move.twist = (change * lag) / (lag + h)
      this[move.axis] += change - move.twist
      const initiate = s.motor
        ? smooth((t + 0.02) / 0.15)
        : smooth((this.airtime - move.start) / 0.15)
      const spot = move.sign * initiate * (1 - smooth((t - 0.7) / 0.27))
      if (move.axis === 'spin') this.lead = spot
      else this.look = spot
    }
    if (this.tweak) {
      const arc = Math.sin(Math.PI * unit(this.remaining / this.tweakTime))
      const amount = (s.motor ? arc : arc * arc) * this.tweak.sign
      if (this.tweak.axis === 'spin') this.shift = amount * (s.motor ? 0.18 : 0.66)
      else this.tip = amount * (s.motor ? 0.09 : 0.21)
    }
    this.airtime += h
    this.remaining = Math.max(0, this.duration - this.airtime)
  }

  land(s: AirBody, impact: number, surface: 'snow' | 'rail' = 'snow') {
    // A flat base can touch down across steel. Only pitch and the
    // impact normal matter until the rider meets snow again.
    const snow = surface === 'snow'
    this.popped = false
    const spin = this.spinMove
    const yaw = wrap(this.spin + this.shift)
    // Skis and boards can run backwards. Carry the stance through the
    // next turn and jump, keeping the physical travel direction unchanged.
    const switched = !s.motor && spin && Math.abs(yaw) > Math.PI - 0.84
    const residual = switched ? wrap(yaw + Math.PI) : yaw
    const pitch = wrap(this.flip + this.tip)
    const across = snow ? Math.abs(Math.sin(s.contactYaw + Math.atan2(s.vx, s.v))) : 0
    const error = Math.hypot(snow ? residual : 0, pitch * 1.55)
    if (switched && spin) spin.target = Math.abs(this.spin) > tau ? 1.5 : 0.5
    const missed = this.moves.some(
      (move) => Math.abs(Math.abs(this[move.axis]) - tau * move.target) > 0.51,
    )
    const crossed = snow ? Math.abs(Math.sin(s.contactYaw + Math.atan2(s.vx, s.v) + residual)) : 0
    const approach = Math.hypot(s.v, s.vx)
    const caught =
      (crossed > 0.83 && approach > 6) ||
      Math.abs(pitch) > 0.91 ||
      (s.motor && Math.abs(yaw) > 1.32)
    const skid = unit((error - 0.12) * 0.85 + across * 0.46)
    const heavy = unit((impact - 6.5) / 6)
    this.recovery = Math.max(skid, heavy * 0.7)
    const retained = 1 - 0.44 * skid - 0.12 * heavy * heavy
    s.v *= retained
    s.vx *= retained
    s.vy *= retained
    s.compression = Math.max(s.compression, skid)
    s.skid = Math.max(s.skid, skid)
    // Preserve residual misalignment as the edge bites and slides out.
    if (s.motor) {
      this.spin = Math.max(-1, Math.min(1, residual))
      this.flip = Math.max(-0.28, Math.min(0.28, pitch))
    } else if (switched && !caught && impact <= 14) {
      // Switching feet reverses the local pitch axis. Keep the same
      // physical tip raised across the change of reference frame.
      if (!this.switchStance) this.switchShoulder = spin.sign
      this.switchStance = !this.switchStance
      this.spin = residual
      this.flip = -pitch
    } else {
      this.spin = yaw
      this.flip = pitch
    }
    // The residuals already include the tweak on this landing.
    if (caught || impact > 14) {
      this.shift = this.tip = 0
      const reason =
        Math.abs(pitch) > 0.91 ? 'Missed flip' : caught ? 'Caught edge' : 'Hard landing'
      s.crash(
        reason,
        residual || pitch || s.vx,
        Math.hypot(impact, crossed * (s.motor ? approach * retained : approach)),
        approach,
      )
      return
    }
    if (missed && !snow) this.result = ''
    else if (missed || error > 0.56 || across > 0.74) this.result = 'Off balance'
    else if (this.moves.length || s.heldGrab) {
      const name = this.activeTrick
      const hold = s.heldGrab
      this.result = 'Landed · ' + (name && hold ? name + ' + ' + hold : name || hold)
    } else if (this.tweak?.axis === 'spin' && !s.motor) this.result = 'Shifty'
    else this.result = heavy > 0.55 ? 'Heavy landing' : ''
    // Report measured distance and time, independent of the estimate
    // used to spot the landing or the vertical drop along a steep piste.
    this.distance = Math.hypot(s.x - this.startX, s.d - this.startD)
    this.flightTime = this.airtime
    this.resultTime = this.distance >= 28 ? 1.7 : this.result ? 1.25 : 0
    this.cooldown = 0.13 + 0.17 * this.recovery
    this.tweak = null
    this.airtime =
      this.tuck =
      this.remaining =
      this.extension =
      this.shift =
      this.tip =
      this.queueTime =
        0
  }

  get activeTrick() {
    const [first, second] = this.moves
    if (first) return second ? describe(first) + ' + ' + describe(second) : describe(first)
    if (this.tweak?.axis === 'spin') return 'Shifty'
    if (this.tweak) return this.tweak.sign < 0 ? 'Nose dip' : 'Tail dip'
    return ''
  }

  get label() {
    if (this.airtime) return ''
    return this.resultTime > 0 ? this.result : ''
  }
}
