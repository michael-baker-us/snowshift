import { Steering, turnKeys, forwardKey, backKey } from '../shared/steering.ts'
import { axis, clamp, mix, smooth } from '../shared/math.ts'
import { step, type Input } from './drive.ts'

interface Stick {
  id: number
  x: number
  y: number
  width: number
  height: number
  pad: number
  turn: number
  pull: number
}

export class RallyControls {
  private keys = new Set<string>()
  private stick: Stick | undefined
  private readonly steering = new Steering(0.05)
  private catching = false
  private input: Input = { gas: 0, steer: 0, brake: 0, hand: false }
  brake = false
  hand = false
  sensitivity = 1

  reset() {
    this.keys.clear()
    this.stick = undefined
    this.steering.reset()
    this.catching = this.brake = this.hand = false
  }

  keyDown(code: string) {
    this.keys.add(code)
    this.steering.keyDown(code)
  }

  keyUp(code: string) {
    this.keys.delete(code)
  }

  // Drag anywhere, or press either end of the visible steering pad directly.
  press(
    id: number,
    x: number,
    y: number,
    width: number,
    height: number,
    pad?: Pick<DOMRect, 'width' | 'left'>,
  ) {
    if (this.stick) return false
    this.stick = {
      id,
      x: pad ? pad.left + pad.width / 2 : x,
      y,
      width,
      height,
      pad: pad?.width ?? 0,
      turn: 0,
      pull: 0,
    }
    this.move(id, x, y)
    return true
  }

  move(id: number, x: number, y: number) {
    const p = this.stick
    if (p?.id !== id) return
    const range = p.pad ? p.pad * 0.34 : Math.min(94, p.width * 0.19) / this.sensitivity
    const dx = clamp(x - p.x, -range, range)
    if (!p.pad) p.x = x - dx
    const reach = p.pad ? range : clamp((dx > 0 ? p.width - p.x : p.x) - 5, 22, range)
    const travel = clamp(p.height - p.y - 5, 42, clamp(p.height * 0.15, 64, 112))
    const dy = clamp(y - p.y, 0, travel)
    p.y = y - dy
    const dead = p.pad ? 3 : 4 + 4 * smooth(dy / travel)
    const turn = axis(dx, reach, dead)
    p.turn = p.pad ? Math.sign(turn) * Math.abs(turn) ** (1 / this.sensitivity) : turn
    this.steering.nudge(p.turn)
    // Ignore the natural arc of a sideways thumb stroke. Pull down farther
    // to lift off the throttle, coast, then progressively apply the brakes.
    p.pull = p.pad ? 0 : axis(dy, travel, 13 + 12 * Math.abs(turn))
  }

  release(id: number, cancelled = false) {
    if (this.stick?.id !== id) return
    this.stick = undefined
    if (cancelled) this.steering.reset()
  }

  // Sample on the same 120 Hz clock as the tyres. Preserve a short press
  // between frames, but unwind immediately when the driver lets go.
  read(speed: number, yawRate: number, auto: boolean) {
    const key = turnKeys(this.keys)
    const dir = key ?? 0
    if (dir !== this.steering.direction) this.catching = dir * yawRate < -0.13
    const tap = this.steering.sample(key, step, this.stick?.turn)
    const input = this.input
    input.hand = this.hand || this.keys.has('Space')
    const pull = this.stick?.pull ?? 0
    input.brake = this.brake || backKey(this.keys) ? 1 : smooth((pull - 0.5) / 0.5)
    const fast = smooth((speed - 7) / 26)
    if (input.hand && dir) this.catching = true
    const ramp = (this.catching ? 0.16 : 0.25 + 0.15 * fast) / this.sensitivity
    const first = mix(0.46, 0.22, fast) * this.sensitivity
    const lock = mix(first, 1, smooth(this.steering.held / ramp))
    input.steer = key !== undefined ? dir * lock : (this.stick?.turn ?? tap * first)
    const forward = forwardKey(this.keys)
    const power = !input.brake && (auto || this.stick || forward)
    // Ease auto throttle during committed turns. Keep a straight-line
    // launch and manual accelerator at full power.
    const lift = forward ? 0 : smooth((Math.abs(input.steer) - 0.35) / 0.65) * smooth((speed - 9) / 16)
    input.gas = power ? (1 - smooth(pull / 0.46)) * (1 - 0.84 * lift) : 0
    return input
  }
}
