import type { Drive, GameInput } from './types.ts'
import { comboWindow } from './aerial.ts'
import { axis, clamp, smooth } from '../shared/math.ts'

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
const nudgeTime = 1 / 60

export class RideControls {
  private tap = 0
  private tapTime = 0
  private heldDirection = 0
  private heldTime = 0
  private spin: 'left' | 'right' | null = null
  private flip: 'front' | 'back' | null = null
  private spinTime = 0
  private flipTime = 0
  private flying = false
  private spinning = false
  private backHeld = false
  private backflip = false

  stick: Stick | null = null
  speed: Stick | null = null
  reset() {
    this.stick = this.speed = null
    this.tap = this.tapTime = this.heldDirection = this.heldTime = 0
    this.spin = this.flip = null
    this.flying = this.spinning = this.backHeld = this.backflip = false
  }

  keyDown(code: string) {
    const left = code === 'ArrowLeft' || code === 'KeyA'
    if (left || code === 'ArrowRight' || code === 'KeyD') {
      this.tap = left ? -1 : 1
      this.tapTime = nudgeTime
      this.queueSpin(this.tap)
    }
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
      this.tap = p.turn
      this.tapTime = nudgeTime
    } else p.x = x
    if (split) p.y = y
    else {
      const reach = clamp((dy > 0 ? p.height - p.y : p.y) - 5, 26, p.rangeY)
      p.drive = axis(-dy, reach, 8 + 9 * smooth(Math.abs(p.turn)))
    }
    if (crossed(previousTurn, p.turn)) this.queueSpin(p.turn)
    if (crossed(previousDrive, p.drive)) this.queueFlip(p.drive)
    return p
  }

  release(id: number) {
    if (this.speed?.id === id) this.speed = null
    else if (this.stick?.id === id) this.stick = null
  }

  // Call after reading the ground controls. The existing aerial simulation
  // decides whether there's time for a full rotation, a tweak, or neither.
  applyTricks(input: Drive, airtime: number, dt: number, space: boolean) {
    this.spinTime -= dt
    this.flipTime -= dt
    if (this.spinTime <= 0) this.spin = null
    if (this.flipTime <= 0) this.flip = null

    if (!airtime) {
      if (this.flying) this.spin = this.flip = null
      this.flying = this.spinning = this.backHeld = this.backflip = false
      // Accelerating into a ramp or slowing on the approach is not a flip.
      if (!input.jumpHeld && !input.jump) this.flip = null
      return
    }
    if (!this.flying && !this.spin && Math.abs(input.turn) >= push) this.queueSpin(input.turn)
    this.flying = true

    // Send one gesture at a time. An explicit Trick swipe or key wins.
    // A late pull opens the stance unless it repeats a backflip.
    if (airtime > comboWindow && !this.backflip && this.flip === 'back') this.flip = null
    if (input.trick) {
      this.spin = this.flip = null
    } else if (this.spin) {
      input.trick = this.spin
      this.spin = null
      this.spinning = true
    } else if (this.flip) {
      input.trick = this.flip
      this.backHeld = this.flip === 'back'
      this.flip = null
    }

    if (input.trick === 'back') this.backflip = true
    // Don't yaw across the landing or open out of a backflip just because
    // the player kept the direction held. Space always opens the tuck.
    if (this.spinning) input.turn = 0
    if (!input.brake) this.backHeld = false
    if (!space && (this.backHeld || this.flip === 'back')) input.brake = 0
  }

  read(
    input: Pick<GameInput, 'turn' | 'turnResponse' | 'tuck' | 'brake' | 'throttle' | 'rider'>,
    keys: ReadonlySet<string>,
    sensitivity: number,
    dt = 0,
    speed = 0,
  ) {
    const right = keys.has('ArrowRight') || keys.has('KeyD')
    const left = keys.has('ArrowLeft') || keys.has('KeyA')
    const direction = Number(right) - Number(left)
    // A lower sensitivity gives keyboard taps a finer first cut. Holding
    // the key still reaches full edge pressure. Touch already has a range.
    if (direction !== this.heldDirection) this.heldTime = 0
    this.heldDirection = direction
    this.heldTime += dt
    const fast = smooth((speed - 10) / 16)
    const scale =
      (1 - Math.max(0, 1 - sensitivity) * (1 - smooth(this.heldTime / 0.38))) *
      (1 - 0.52 * fast * (1 - smooth(this.heldTime / 0.18)))
    input.turnResponse = !this.stick && direction ? Math.max(1, sensitivity) : 1
    // Keep a brief nudge that started and ended between two frames.
    input.turn = this.stick?.turn ?? (right || left ? direction * scale : this.tap * (1 - 0.52 * fast))
    this.tapTime -= dt
    if (!dt || this.stick || left || right || this.tapTime <= 0) this.tap = 0
    const drive = (this.speed ?? this.stick)?.drive ?? 0
    const stop = keys.has('Space') || keys.has('ArrowDown') || keys.has('KeyS')
    input.brake = stop ? 1 : Math.max(0, -drive)
    const forward = keys.has('ArrowUp') || keys.has('KeyW')
    const power = input.brake ? 0 : forward ? 1 : Math.max(0, drive)
    input.throttle = input.rider === 'snowmobile' ? power : 0
    input.tuck = input.rider === 'snowmobile' ? 0 : power
  }
}
