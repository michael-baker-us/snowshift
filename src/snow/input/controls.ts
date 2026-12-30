import { Steering, turnKeys, forwardKey, backKey } from './steering.ts'
import { CarveHook, type Swipes } from './swipes.ts'
import type { Drive, GameInput } from '../types.ts'
import type { Trick } from '../physics/aerial.ts'
import { axis, clamp, smooth } from '../../shared/math.ts'

export const trickKeys: Partial<Record<string, Trick>> = {
  KeyQ: 'left',
  KeyE: 'right',
  KeyF: 'front',
  KeyB: 'back',
}
export const swipeTricks = { left: 'left', right: 'right', up: 'front', down: 'back' } as const

export type RideInput = Drive & {
  rider: GameInput['rider']
}

type Tap = Pick<PointerEvent, 'clientX' | 'clientY' | 'timeStamp'>

const push = 0.32
function crossed(previous: number, current: number) {
  return Math.abs(current) >= push && previous * Math.sign(current) < push
}

export interface Stick {
  id: number
  x: number
  y: number
  fingerY: number
  width: number
  height: number
  turn: number
  drive: number
  rangeX: number
  rangeY: number
}

// Keep short taps and swipes even when they start and finish between frames.
// Store each axis independently so a diagonal can set a spin and a flip.
const bufferTime = 0.24

export class RideControls {
  private readonly hook = new CarveHook()
  private readonly steering = new Steering(1 / 60)
  private spin: 'left' | 'right' | null = null
  private flip: 'front' | 'back' | null = null
  private spinTime = 0
  private flipTime = 0
  private flying = false
  private grinding = false
  private spinning = false
  private dedicatedSpin = 0
  private dedicatedFlip = 0
  private pitchSign = 0
  private pitchUp = 0
  private pitchDown = 0
  private alignTime = 0
  private tapTime = 0
  private lastTap?: { x: number; y: number; time: number }
  private tapDelay = 0
  private changeStance = false
  private landingTap = false

  stick: Stick | null = null
  speed: Stick | null = null
  reset() {
    this.hook.reset()
    this.stick = this.speed = null
    this.alignTime = this.tapTime = this.tapDelay = 0
    this.lastTap = undefined
    this.changeStance = this.landingTap = false
    this.steering.reset()
    this.spin = this.flip = null
    this.pitchSign = this.dedicatedSpin = this.dedicatedFlip = this.pitchUp = this.pitchDown = 0
    this.flying = this.grinding = this.spinning = false
  }

  // A tap requests one short correction. Releasing a carve never does.
  pointDownhill(align: boolean) {
    this.lastTap = undefined
    this.tapDelay = 0
    this.alignTime = align ? 2.5 : 0
    if (align) this.steering.reset()
  }

  // Both touch modes report only short, stationary, one-thumb taps.
  // Leave time for a second tap before pulling a traverse downhill.
  tap(e?: Tap, airborne = this.flying) {
    if (airborne) {
      this.landingTap = !!e
      return
    }
    if (!e) return this.pointDownhill(true)
    const previous = this.lastTap
    const { clientX: x, clientY: y, timeStamp: time } = e
    this.pointDownhill(false)
    if (
      previous &&
      time - previous.time <= 320 &&
      Math.hypot(x - previous.x, y - previous.y) < 48
    ) {
      this.changeStance = true
      return
    }
    this.lastTap = { x, y, time }
    this.tapDelay = 0.22
  }

  keyDown(code: string) {
    if (code === 'KeyZ') {
      this.pointDownhill(false)
      this.changeStance = true
    }
    if (code === 'KeyX') this.pointDownhill(true)
    const turn = this.steering.keyDown(code)
    if (turn) this.queueSpin(turn)
    if (code === 'ArrowUp' || code === 'KeyW') this.queueFlip(1)
    if (code === 'ArrowDown' || code === 'KeyS') this.queueFlip(-1)
  }

  private queueSpin(value: number) {
    this.spin = value < 0 ? 'left' : 'right'
    this.spinTime = bufferTime
  }

  private queueFlip(value: number) {
    this.flip = value > 0 ? 'front' : 'back'
    this.flipTime = bufferTime
  }

  press(id: number, x: number, y: number, width: number, height: number, sensitivity: number) {
    const slot = this.stick ? 'speed' : 'stick'
    if (this[slot]) return
    this.tapTime = !this.stick && !this.speed ? 0.26 : 0
    this.hook.reset()
    this[slot] = {
      id,
      x,
      y,
      fingerY: y,
      width,
      height,
      turn: 0,
      drive: 0,
      rangeX: Math.max(24, Math.min(86, width * 0.19) / sensitivity),
      rangeY: Math.max(32, Math.min(65, height * 0.12)),
    }
    if (slot === 'speed' && this.speed && this.stick) {
      // Carry the existing pressure across the handoff. The first thumb
      // can now move vertically without changing the second thumb's speed.
      this.speed.drive = this.stick.drive
      this.speed.y += this.stick.y - this.stick.fingerY
      this.stick.y = this.stick.fingerY
      this.stick.drive = 0
    }
  }

  move(id: number, x: number, y: number) {
    const p = this.stick?.id === id ? this.stick : this.speed?.id === id ? this.speed : null
    if (!p) return
    // Follow overshoot so reversing direction works even at a screen edge.
    const dx = clamp(x - p.x, -p.rangeX, p.rangeX)
    const dy = clamp(y - p.y, -p.rangeY, p.rangeY)
    p.fingerY = y
    p.x = x - dx
    p.y = y - dy
    const previousTurn = p.turn
    const previousDrive = p.drive
    // Let a thumb near the bezel reach full travel. Widen the quiet
    // zone on the other axis so a long traverse doesn't drag the brake.
    const split = this.speed && p === this.stick
    if (p === this.stick) {
      const reach = clamp((dx > 0 ? p.width - p.x : p.x) - 5, 24, p.rangeX)
      const dead = 4 + (split ? 0 : 4 * smooth(Math.abs(dy) / p.rangeY))
      p.turn = axis(dx, reach, dead)
      if (!split) this.hook.move(x, y, p.turn, dy)
      this.steering.nudge(p.turn)
    } else p.x = x
    if (split) p.y = y
    else if (this.hook.pressure && p === this.stick) p.drive = 0
    else {
      const reach = clamp((dy > 0 ? p.height - p.y : p.y) - 5, 26, p.rangeY)
      p.drive = axis(-dy, reach, 8 + 9 * smooth(Math.abs(p.turn)))
    }
    if (p.turn || p.drive) this.tapTime = 0
    if (crossed(previousTurn, p.turn)) this.queueSpin(p.turn)
    if (crossed(previousDrive, p.drive)) this.queueFlip(p.drive)
    return p
  }

  release(id: number, cancelled = false, tap?: Tap, airborne = this.flying) {
    if (this.speed?.id === id) {
      if (cancelled) this.flip = null
      this.speed = null
    } else if (this.stick?.id === id) {
      if (cancelled) {
        this.steering.reset()
        this.spin = null
        if (!this.speed) this.flip = null
      }
      if (!cancelled && this.tapTime) this.tap(tap, airborne)
      this.hook.reset()
      this.stick = null
    }
  }

  // An edge arms an axis. Continuous pressure then owns the rotation,
  // including easing a stick partway back without starting a new cue.
  applyTricks(
    input: Drive,
    airtime: number,
    dt: number,
    space: boolean,
    duration = 0,
    grinding = false,
  ) {
    const leftRail = this.grinding && !grinding
    this.grinding = grinding
    input.spinPressure = input.flipPressure = 0
    // A tap may arrive on the first rendered frame after takeoff, one
    // physics step before 'flying' changes. Spend it only in this jump.
    if (this.landingTap && airtime) input.switchStance = true
    this.landingTap = false
    // Only a new press or stick push should spin on the deck. The short
    // takeoff buffer can still contain the turn used to line up the rail.
    const freshSpin = this.spinTime === bufferTime ? this.spin : null
    this.spinTime -= dt
    this.flipTime -= dt
    if (this.spinTime <= 0) this.spin = null
    if (this.flipTime <= 0) this.flip = null

    if (!airtime) {
      if (this.flying) this.spin = this.flip = null
      this.flying = false
      this.pitchSign = 0
      if (!grinding) this.spinning = false
      if (grinding) {
        this.spin = this.flip = null
        // Keep J + direction available to aim a pop. A held spin must
        // not also lean the rider off the side of the rail.
        if (!input.jump && !input.jumpHeld) {
          input.trick ??= freshSpin
          if (input.trick === 'left' || input.trick === 'right') this.spinning = true
          if (this.spinning) {
            input.spinPressure = this.dedicatedSpin || input.turn
            input.turn = 0
            if (!input.spinPressure) this.spinning = false
          } else if (Math.abs(input.turn) >= push) input.turn = 0
        }
        return
      }
      // Accelerating into a ramp or slowing on the approach is not a flip.
      if (!input.jumpHeld && !input.jump) this.flip = null
      return
    }
    if (leftRail) this.spinning = false
    if (!this.flying && !leftRail) {
      if (!this.spin && Math.abs(input.turn) >= push) this.queueSpin(input.turn)
      // A dedicated key pressed at the lip may already have supplied the
      // cue through the takeoff buffer. Keep the hold without a second cue.
      if (this.dedicatedSpin) this.spinning = true
      this.pitchSign = this.dedicatedFlip
    }
    this.flying = true

    // An explicit swipe or key wins. Near touchdown, pulling back
    // opens the tuck unless a flip is already under way.
    if (airtime > 0.5 && duration - airtime < 0.95 && !this.pitchSign && this.flip === 'back')
      this.flip = null
    if (input.trick) {
      this.spin = this.flip = null
    } else if (this.spin) {
      input.trick = this.spin
      this.spin = null
    } else if (this.flip) {
      input.trick = this.flip
      this.flip = null
    }

    if (input.trick === 'left' || input.trick === 'right') this.spinning = true
    if (input.trick === 'back' || input.trick === 'front') {
      this.pitchSign = input.trick === 'back' ? -1 : 1
    }
    if (this.pitchSign) {
      // Holding throttle into the jump must not turn a released backflip
      // into a frontflip. Only follow the direction explicitly engaged.
      input.flipPressure = this.pitchSign > 0 ? this.pitchUp : -this.pitchDown || 0
      if (input.flipPressure < 0 && !space) input.brake = 0
    }
    // Don't yaw across the landing or open out of a backflip just because
    // the player kept the direction held. Space always opens the tuck.
    if (this.spinning) {
      input.spinPressure = this.dedicatedSpin || input.turn
      input.turn = 0
    }
    if (!space && this.flip === 'back') input.brake = 0
  }

  read(
    input: Pick<
      RideInput,
      | 'turn'
      | 'slash'
      | 'grab'
      | 'straighten'
      | 'switchStance'
      | 'brakeTurn'
      | 'turnResponse'
      | 'tuck'
      | 'brake'
      | 'throttle'
      | 'rider'
    >,
    keys: ReadonlySet<string>,
    sensitivity: number,
    dt = 0,
    speed = 0,
    vx?: number,
  ) {
    const direction = turnKeys(keys)
    // During a spin the second key is a check even if the first is still down.
    if (!this.flying && !this.grinding && direction === 0 && !this.stick) this.spin = null
    const tap = this.steering.sample(direction, dt, this.stick?.turn)
    // A lower sensitivity gives keyboard taps a finer first cut. Holding
    // the key still reaches full edge pressure. Touch already has a range.
    const held = this.steering.held
    const fast = smooth((speed - 10) / 16)
    const scale =
      (1 - Math.max(0, 1 - sensitivity) * (1 - smooth(held / 0.38))) *
      (1 - 0.52 * fast * (1 - smooth(held / 0.18)))
    input.turnResponse = !this.stick && direction ? Math.max(1, sensitivity) : 1
    input.turn =
      this.stick?.turn ?? (direction !== undefined ? direction * scale : tap * (1 - 0.52 * fast))
    // Finish as soon as the line settles. A fast traverse can need more
    // than a second on the edge, so the timer is only an upper bound.
    if (input.turn || this.flying || this.stick?.drive) this.pointDownhill(false)
    if (this.tapDelay > 0) {
      this.tapDelay -= dt
      if (this.tapDelay <= 0) this.alignTime = 2.5
    }
    if (vx !== undefined && Math.abs(vx) < 0.12) this.alignTime = 0
    input.switchStance = this.changeStance && input.rider !== 'snowmobile'
    this.changeStance = false
    input.straighten = !input.turn && (this.alignTime > 0 || keys.has('KeyX'))
    this.alignTime = Math.max(0, this.alignTime - dt)
    this.tapTime = Math.max(0, this.tapTime - dt)
    const shift = keys.has('ShiftLeft') || keys.has('ShiftRight')
    input.grab = shift
    input.slash = shift ? 1 : this.hook.pressure
    const drive = (this.speed ?? this.stick)?.drive ?? 0
    this.dedicatedSpin = Number(keys.has('KeyE')) - Number(keys.has('KeyQ'))
    this.dedicatedFlip = Number(keys.has('KeyF')) - Number(keys.has('KeyB'))
    this.pitchUp = this.dedicatedFlip > 0 || forwardKey(keys) ? 1 : Math.max(0, drive)
    this.pitchDown = this.dedicatedFlip < 0 || backKey(keys) ? 1 : Math.max(0, -drive)
    const stop = keys.has('Space') || backKey(keys)
    input.brake = stop ? 1 : Math.max(0, -drive)
    input.brakeTurn = 0
    const forward = forwardKey(keys)
    const power = input.brake ? 0 : forward ? 1 : Math.max(0, drive)
    input.throttle = input.rider === 'snowmobile' ? power : 0
    input.tuck = input.rider === 'snowmobile' ? 0 : power
  }
}

// Read swipes after trick detection. Residual edge pressure from the
// approach must never start a rotation on takeoff.
export function swipeRide(
  swipes: Swipes,
  input: Pick<
    RideInput,
    | 'turn'
    | 'slash'
    | 'throttle'
    | 'brake'
    | 'brakeTurn'
    | 'tuck'
    | 'rider'
    | 'spinPressure'
    | 'flipPressure'
  >,
  keys: ReadonlySet<string>,
  speed: number,
  flying: boolean,
  dt: number,
  grinding = false,
) {
  if (flying) swipes.takeoff()
  else if (turnKeys(keys) !== undefined || keys.has('KeyX')) swipes.center()
  if ((flying || grinding) && swipes.spinPressure) input.spinPressure = swipes.spinPressure
  if (flying && swipes.flipPressure) input.flipPressure = swipes.flipPressure
  // A flick sets a new bearing. Keep its impulse short because the skis
  // carry that bearing after the turn instead of unwinding immediately.
  // Allow a little more time for the skier and boarder to load the
  // new edge so small one-thumb corrections still cover the intended arc.
  // Shorten any remaining approach flick once the rider is on a rail.
  const turn = swipes.sample(dt, grinding ? 0.26 : input.rider === 'snowmobile' ? 0.64 : 0.7)
  if (!flying && swipes.slash) input.slash = swipes.slash
  if (turn) input.turn = turn * (1 - 0.22 * smooth((speed - 13) / 15) * (1 - Math.abs(turn)))
  input.brakeTurn = 0
  if (!flying && !forwardKey(keys)) {
    input.brake = Math.max(input.brake, swipes.brake)
    if (swipes.brake && input.rider !== 'snowmobile') input.brakeTurn = swipes.brakeTurn
  }
  const power = swipes.power ? 1 : 0
  if (input.rider === 'snowmobile')
    input.throttle = input.brake ? 0 : Math.max(input.throttle, power)
  else input.tuck = input.brake ? 0 : Math.max(input.tuck, power)
}
