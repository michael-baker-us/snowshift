import { clamp, smooth, unit } from '../../shared/math.ts'

export type Gesture = 'left' | 'right' | 'up' | 'down' | 'center'

// CSS pixels, independent of the canvas resolution. A stroke commits to
// one axis so the arc of a sideways flick never changes power or brakes.
const threshold = 13
function direction(dx: number, dy: number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return
  // Bias ambiguous diagonals toward steering.
  return Math.abs(dy) > Math.abs(dx) * 1.15 ? (dy < 0 ? 'up' : 'down') : dx < 0 ? 'left' : 'right'
}

// A quick upstroke is power. Pause before the first movement to load a
// jump instead. Use pointer timestamps so a missed frame can't change the
// meaning of a swipe. Both steering modes share this distinction.
const holdMs = 180
type Pointer = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'timeStamp'>

export class JumpSwipe {
  lateral = 0
  private start?: Pointer & { air: boolean; trick: boolean; grab: boolean }

  press({ pointerId, clientX, clientY, timeStamp }: Pointer, airborne: boolean) {
    this.lateral = 0
    this.start = {
      pointerId,
      clientX,
      clientY,
      timeStamp,
      air: airborne,
      trick: false,
      grab: false,
    }
  }

  held(airborne: boolean, now = performance.now()) {
    const p = this.start
    if (!p) return false
    // A stationary thumb can grab in flight, but never reload on landing.
    if (airborne) p.air = true
    if (p.trick) return airborne && p.grab
    return (airborne || !p.air) && now - p.timeStamp >= holdMs
  }

  move(e: Pointer, airborne: boolean) {
    const p = this.start
    if (p?.pointerId !== e.pointerId) return false
    const cue = direction(e.clientX - p.clientX, e.clientY - p.clientY)
    if (!cue) return false
    // A long rotation alone must not also request a grab. Hold still
    // first to keep the hand on the gear while steering the trick.
    if (p.air && airborne) {
      if (!p.trick) p.grab = e.timeStamp - p.timeStamp >= holdMs
      p.trick = true
      return false
    }
    this.reset()
    if (p.air || airborne || e.timeStamp - p.timeStamp < holdMs) return false
    if (cue !== 'up') return false
    // On steel, an upstroke angled to one side directs the pop. Read
    // its slope so the gesture works at different touch sample rates.
    const slope = (e.clientX - p.clientX) / (p.clientY - e.clientY)
    this.lateral = Math.sign(slope) * smooth((Math.abs(slope) - 0.15) / 0.47)
    return true
  }

  release(e: Pointer) {
    const p = this.start
    if (p?.pointerId !== e.pointerId) return false
    this.reset()
    // Only discard a stationary hold. Releasing a joystick flick must
    // leave the queued rotation intact until the next simulation tick.
    return !p.trick && e.timeStamp - p.timeStamp >= holdMs
  }

  reset() {
    this.lateral = 0
    this.start = undefined
  }
}

// Only arm after a sideways push. Moving farther across the screen
// moves the origin along with the thumb, so a diagonal is still one axis.
export class CarveHook {
  private x = 0
  private y = 0
  private side = 0
  private vertical = false
  pressure = 0

  reset() {
    this.side = this.pressure = 0
    this.vertical = false
  }

  move(x: number, y: number, turn: number, down: number) {
    const side = Math.sign(turn)
    if (this.side && (side !== this.side || Math.abs(turn) < 0.25)) this.reset()
    if (!this.side && Math.abs(down) > 20) this.vertical = true
    if (this.vertical) return
    if (!this.side) {
      if (Math.abs(turn) < 0.4) return
      this.side = side
      this.x = x
      this.y = y
    }
    const run = Math.abs(x - this.x)
    if (!this.pressure && (y < this.y || run > 0.7 * (y - this.y))) {
      this.x = x
      this.y = y
    }
    this.pressure = smooth((y - this.y - 18) / 29)
  }
}

type Stroke = {
  id: number
  x: number
  y: number
  reach: number
  direction?: Gesture
  held: number
  peak: number
  trick: boolean
  rotation?: number
  resting: number
}

export class Swipes {
  private stroke?: Stroke
  private readonly hook = new CarveHook()
  private pulse = 0
  private hooked = 0
  slash = 0
  private amount = 0
  private remaining = 0
  private duration = 0
  private stopping = 0
  private pressure = 0
  power = false
  brake = 0
  // Lateral intent within a downward stroke only picks the skid side.
  // It never applies a steering pulse or starts a slash.
  brakeTurn = 0

  reset() {
    this.stroke = undefined
    this.center()
    this.power = false
    this.stopping = this.brake = this.pressure = this.brakeTurn = 0
  }

  center() {
    this.amount = this.remaining = 0
    this.hook.reset()
    this.pulse = this.hooked = this.slash = 0
  }

  takeoff() {
    // A ground stroke held past the lip is spent. Only a fresh gesture
    // can start a trick, and the old turn must not resume on landing.
    if (this.stroke?.direction) this.stroke.trick = true
    this.center()
    this.stopping = this.brake = this.brakeTurn = 0
  }

  get trick() {
    return !!this.stroke?.trick
  }

  get spinPressure() {
    const p = this.stroke
    return p?.direction === 'left' || p?.direction === 'right' ? (p.rotation ?? 0) : 0
  }

  get flipPressure() {
    const p = this.stroke
    return p?.direction === 'up' || p?.direction === 'down' ? -(p.rotation ?? 0) : 0
  }

  press(id: number, x: number, y: number, width: number, height: number, sensitivity: number) {
    if (this.stroke) return false
    this.hook.reset()
    this.hooked = this.pulse = this.slash = 0
    const reach = clamp(Math.min(width, height) * 0.24, 78, 112) / Math.sqrt(sensitivity)
    this.stroke = { id, x, y, reach, held: 0, peak: 0, trick: false, resting: 0 }
    return true
  }

  move(id: number, x: number, y: number, airborne = false, grinding = false): Gesture | undefined {
    const p = this.stroke
    if (!p || id !== p.id) return
    if (p.trick) {
      if ((!airborne && !grinding) || p.rotation === undefined) return
      const horizontal = p.direction === 'left' || p.direction === 'right'
      if (grinding && horizontal) {
        this.hook.move(x, y, p.rotation, y - p.y)
        this.slash = this.hook.pressure
      }
      // The farthest point follows the thumb. Relax over a short distance
      // or cross neutral to check the turn, even at the screen edge.
      const sign = p.direction === 'left' || p.direction === 'up' ? -1 : 1
      const distance = sign * (horizontal ? x - p.x : y - p.y)
      const retreat = p.peak - distance
      if (retreat >= p.reach * 0.42) {
        const next = horizontal ? (sign > 0 ? 'left' : 'right') : sign > 0 ? 'up' : 'down'
        if (horizontal) p.x = x + sign * retreat
        else p.y = y + sign * retreat
        p.direction = next
        p.peak = retreat
        p.rotation = -sign * unit((retreat - 6) / (p.reach * 0.54))
        return next
      }
      p.peak = Math.max(p.peak, distance)
      const amount = unit((p.peak - 6) / (p.reach * 0.54))
      p.rotation = sign * amount * unit(1 - Math.max(0, retreat) / (p.reach * 0.38))
      return
    }
    const dx = x - p.x
    const dy = y - p.y
    let cue: Gesture | undefined
    if (!p.direction) {
      cue = direction(dx, dy)
      if (!cue) return
      p.direction = cue
      const sideways = cue === 'left' || cue === 'right'
      if (airborne || (grinding && sideways)) {
        this.center()
        p.trick = true
        const distance = sideways ? dx : dy
        p.peak = Math.abs(distance)
        p.rotation = Math.sign(distance) * unit((p.peak - 6) / (p.reach * 0.54))
        if (grinding) this.hook.move(x, y, p.rotation, 0)
        return cue
      }
      if (cue === 'up' || cue === 'down') {
        this.power = cue === 'up'
        this.brake = this.stopping = this.brakeTurn = 0
      }
    }
    if (p.direction === 'up') return cue
    if (p.direction === 'down') {
      if (!this.brakeTurn && Math.abs(dx) >= Math.max(17, dy * 0.32)) this.brakeTurn = Math.sign(dx)
      p.peak = Math.max(p.peak, dy)
      this.pressure = 0.36 + 0.64 * unit((p.peak - threshold) / 52)
      this.brake = this.pressure
      return cue
    }

    let sign = p.direction === 'right' ? 1 : -1
    let distance = dx * sign
    // Ease off the edge as the thumb relaxes. A new edge only starts
    // across neutral. Follow overshoot to keep that point within reach.
    if (distance <= -threshold) {
      distance = -distance
      sign = -sign
      cue = p.direction = sign > 0 ? 'right' : 'left'
      p.held = p.peak = 0
    }
    if (distance > p.reach) {
      p.x = x - sign * p.reach
      distance = p.reach
    }
    if (distance < threshold * 0.65) {
      p.peak = p.held = 0
      this.center()
      return cue
    }
    p.peak = Math.min(p.peak, distance + 7)
    p.peak = Math.max(distance, p.peak)
    const strength = unit((p.peak - threshold) / (p.reach - threshold))
    const pressure = (0.16 + 0.84 * strength) * smooth(distance / threshold)
    this.amount = sign * pressure
    this.hook.move(x, y, this.amount, dy)
    this.slash = this.hook.pressure
    if (!this.slash) this.hooked = 0
    this.duration = 0.22 + 0.55 * strength
    this.remaining = this.duration
    return cue
  }

  // Consume only the current stroke. Keep the rider's line and power.
  discard(id: number) {
    if (this.stroke?.id === id) this.stroke = undefined
  }

  release(id: number, cancelled = false): Gesture | undefined {
    const p = this.stroke
    if (p?.id !== id) return
    this.stroke = undefined
    if (cancelled) {
      this.reset()
      return
    }
    if (!p.direction) {
      // A resting thumb that never steered should not change the line.
      if (p.resting > 0.26) return
      this.center()
      return 'center'
    }
    if (p.trick) {
      this.center()
      return
    }
    if (p.direction === 'down') this.stopping = Math.max(0.12, 0.27 + 0.53 * this.pressure - p.held)
    if (p.direction === 'left' || p.direction === 'right') {
      // Keep a quick hook that arrived between ticks, but don't replay
      // a whole steering arc after the rider deliberately releases a slash.
      if (this.slash > 0) {
        this.pulse = Math.max(0, 0.105 - this.hooked)
        if (!this.pulse) this.center()
        return
      }
      // A held turn has already delivered most of the requested arc.
      this.remaining = Math.max(0, this.duration - p.held)
      if (!this.remaining) this.center()
    }
  }

  // Advance on the vehicle's fixed physics clock. Short flicks that start
  // and end between rendered frames still get the full steering impulse.
  sample(dt: number, turnTime = 1) {
    const p = this.stroke
    if (p && !p.direction) p.resting += dt
    if (p?.direction === 'down' && !p.trick) p.held += dt
    else {
      this.brake = this.pressure * smooth(this.stopping / 0.2)
      this.stopping = Math.max(0, this.stopping - dt)
    }
    if (!this.amount) return 0
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt)
      return this.amount
    }
    if (this.slash && !p) this.center()
    if (this.slash) this.hooked += dt
    if (p && !p.trick && (p.direction === 'left' || p.direction === 'right')) {
      p.held += dt / turnTime
      return this.amount
    }
    const turn = this.amount * smooth(this.remaining / (this.duration * 0.6))
    this.remaining -= dt / turnTime
    if (this.remaining <= 0) this.center()
    return turn
  }
}
