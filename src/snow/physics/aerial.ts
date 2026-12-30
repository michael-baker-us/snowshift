import { clamp, smooth, unit } from '../../shared/math.ts'
import { RotationDrive } from './rotation.ts'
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
  left: { axis: 'spin', sign: 1 },
  right: { axis: 'spin', sign: -1 },
  front: { axis: 'flip', sign: -1 },
  back: { axis: 'flip', sign: 1 },
} as const

export type Trick = keyof typeof turns
type Move = (typeof turns)[Trick]
type Rotation = {
  axis: Move['axis']
  sign: number
  start: number
  drive: RotationDrive
  cue: number
  count: number
}
type Trajectory = (x: number, d: number) => number

const tau = Math.PI * 2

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
  if (!move.count) return ''
  if (move.axis === 'spin')
    return (move.count > 0 ? 'Left ' : 'Right ') + Math.abs(move.count) * 180
  const n = Math.abs(move.count)
  const prefix = n === 1 ? '' : n === 2 ? 'Double ' : n === 3 ? 'Triple ' : n + '× '
  return prefix + (move.count > 0 ? 'Backflip' : 'Frontflip')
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
  private exitRate = 0

  // A small terrain ripple can briefly unload both skis. Keep steering
  // through it unless the rider deliberately jumped or asked for a trick.
  get jumping() {
    // A completed flight retains its duration and rotations until the next takeoff.
    if (!this.airtime && !this.remaining) return this.popped
    return this.popped || this.duration >= 0.68 || !!this.tweak || this.moves.length > 0
  }

  tweak: Move | null = null
  private tweakTime = 0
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
    this.spin = this.flip = this.shift = this.tip = this.exitRate = 0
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

  // A rider can take a partial turn off a rail. Carry the actual offset
  // and rotation into free flight without crediting a second trick.
  leaveRail(offset: number, rate: number) {
    this.spin = offset
    this.exitRate = rate
  }

  private begin(move: Move) {
    const existing = this.moves.find((m) => m.axis === move.axis)
    if (existing) return existing
    const drive = new RotationDrive()
    if (move.axis === 'spin') {
      drive.speed = this.exitRate
      this.exitRate = 0
    }
    const rotation = { ...move, start: this.airtime, drive, cue: 0, count: 0 }
    this.moves.push(rotation)
    return rotation
  }

  private throw(s: AirBody, move: Move) {
    const spin = move.axis === 'spin'
    const active = this.moves.some((m) => m.axis === move.axis)
    // A last-second correction on an existing axis is always legal. A
    // new gesture just above the snow can only shift the feet or dip a tip.
    if (!active && this.remaining < (spin ? 0.51 : 0.85) * (s.motor ? 1.4 : 1)) {
      if (!this.moves.length && !this.tweak && this.remaining > 0.09) {
        this.tweak = move
        this.tweakTime = 0.08
      }
      return
    }
    if (this.tweak) return
    this.begin(move).cue = move.sign
  }

  private changeLanding(s: AirBody) {
    if (s.motor || this.tweak || this.remaining < 0.56) return
    const side = s.board ? (this.switchStance ? -1 : 1) : s.steer > 0.21 ? -1 : 1
    const spin = this.begin(side > 0 ? turns.left : turns.right)
    spin.drive.switchFeet(this.spin, Math.sign(spin.drive.speed) || side)
  }

  fly(s: AirBody, h: number, input: DriveCommand) {
    if (this.queueTime > 0 && this.queued) {
      this.throw(s, this.queued)
      this.queueTime = 0
    }
    if (input.switchStance && this.airtime && this.jumping) this.changeLanding(s)
    const t = unit((this.airtime + h * 0.5) / this.duration)
    const shape = smooth((t - 0.05) / 0.26) * smooth((0.91 - t) / 0.28)
    const first = this.moves[0]
    const gather = !first ? 0 : s.motor ? 1 : smooth((this.airtime - first.start) / 0.16)
    this.tuck = this.jumping ? shape * (0.49 + 0.51 * gather) * (1 - 0.28 * s.brake) : 0
    this.lead = this.look = 0
    this.extension = this.jumping ? smooth((t - 0.67) / 0.28) : 0
    this.windup *= Math.exp(-13 * h)
    if (this.exitRate) {
      const next = this.exitRate * Math.exp(-8.5 * h)
      this.spin += (this.exitRate + next) * 0.5 * h
      this.exitRate = next
      this.lead = next * 0.18
    }
    for (const move of this.moves) {
      const spin = move.axis === 'spin'
      const pressure = spin ? input.spinPressure : input.flipPressure
      // Gathering the limbs reduces inertia. Opening up and braking
      // slow the rider, even when that leaves a rotation unfinished.
      const limit =
        (spin ? 6.55 + 2.15 * this.tuck : 5.9 + 1.55 * this.tuck) *
        (s.motor ? 0.72 : s.board ? 1 : 0.98) *
        (1 - 0.44 * s.brake)
      const delta = move.drive.advance(this[move.axis], -(pressure ?? 0), move.cue, limit, h)
      move.cue = 0
      if (delta) move.sign = Math.sign(delta)
      this[move.axis] += delta
      if (spin) {
        this.lead = move.drive.lead
        if (!this.switchStance && Math.abs(this.spin) < 0.15) this.switchShoulder = move.sign
      } else this.look = move.drive.lead
    }
    if (this.tweak) {
      const spin = this.tweak.axis === 'spin'
      const pressure = (spin ? input.spinPressure : input.flipPressure) ?? 0
      const push = -pressure || (this.tweakTime > 0 ? this.tweak.sign : 0)
      const amount = push * smooth(this.remaining / 0.14)
      this.tweakTime = Math.max(0, this.tweakTime - h)
      const blend = 1 - Math.exp(-17 * h)
      if (spin) this.shift += (amount * (s.motor ? 0.18 : 0.66) - this.shift) * blend
      else this.tip += (amount * (s.motor ? 0.09 : 0.21) - this.tip) * blend
    }
    this.airtime += h
    this.remaining = Math.max(0, this.duration - this.airtime)
  }

  land(s: AirBody, impact: number, surface: 'snow' | 'rail' = 'snow') {
    // A flat base can touch down across steel. Only pitch and the
    // impact normal matter until the rider meets snow again.
    const snow = surface === 'snow'
    this.popped = false
    const yaw = wrap(this.spin + this.shift)
    // Skis and boards can run backwards. Carry the stance through the
    // next turn and jump, keeping the physical travel direction unchanged.
    const switched = !s.motor && Math.abs(yaw) > Math.PI / 2
    const residual = switched ? wrap(yaw + Math.PI) : yaw
    const pitch = wrap(this.flip + this.tip)
    const across = snow ? Math.abs(Math.sin(s.contactYaw + Math.atan2(s.vx, s.v))) : 0
    const error = Math.hypot(snow ? residual : 0, pitch * 1.55)
    // Measure the rotation once on contact, before rebasing the stance.
    // A reversal cancels the angle actually travelled. Never count intent.
    let missed = false
    for (const move of this.moves) {
      const step = move.axis === 'spin' && !s.motor ? Math.PI : tau
      const angle = this[move.axis]
      const count = Math.round(angle / step)
      if (Math.abs(angle - count * step) > 0.51) missed = true
      move.count = move.axis === 'spin' && s.motor ? count * 2 : count
    }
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
      if (!this.switchStance) this.switchShoulder = Math.sign(this.spin)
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
      this.result =
        name || hold
          ? 'Landed · ' + (name && hold ? name + ' + ' + hold : name || hold)
          : this.spinMove && Math.abs(yaw) > 0.07 && !s.motor
            ? 'Shifty'
            : ''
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
    if (this.moves.length) return this.moves.map(describe).filter(Boolean).join(' + ')
    if (this.tweak?.axis === 'spin') return 'Shifty'
    if (this.tweak) return this.tweak.sign < 0 ? 'Nose dip' : 'Tail dip'
    return ''
  }

  get label() {
    if (this.airtime) return ''
    return this.resultTime > 0 ? this.result : ''
  }
}
