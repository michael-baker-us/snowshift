// No key leaves the axis free for touch or a missed tap. Opposing keys
// actively centre it, even when the second press arrived between frames.
export function turnKeys(keys: ReadonlySet<string>) {
  const left = keys.has('ArrowLeft') || keys.has('KeyA')
  const right = keys.has('ArrowRight') || keys.has('KeyD')
  return left || right ? Number(right) - Number(left) : undefined
}

function turnKey(code: string) {
  if (code === 'ArrowLeft' || code === 'KeyA') return -1
  if (code === 'ArrowRight' || code === 'KeyD') return 1
  return 0
}

export const forwardKey = (keys: ReadonlySet<string>) => keys.has('ArrowUp') || keys.has('KeyW')
export const backKey = (keys: ReadonlySet<string>) => keys.has('ArrowDown') || keys.has('KeyS')

// Only the timing is common. Each vehicle shapes the response using speed,
// sensitivity, grip or stance. Advance once per physics step, even at rest.
export class Steering {
  direction = 0
  held = 0
  private pending = 0
  private remaining = 0
  private readonly tapDuration: number

  constructor(tapDuration: number) {
    this.tapDuration = tapDuration
  }

  reset() {
    this.direction = this.held = this.pending = this.remaining = 0
  }

  keyDown(code: string) {
    const direction = turnKey(code)
    if (direction) this.nudge(direction)
    return direction
  }

  nudge(amount: number) {
    this.pending = amount
    this.remaining = this.tapDuration
  }

  // Preserve a tap that began and ended between steps. Once we sample
  // a live control it owns the turn, so releasing it cannot replay the tap.
  sample(key: number | undefined, dt: number, touch?: number) {
    const direction = key ?? 0
    if (direction !== this.direction) this.held = 0
    this.direction = direction
    this.held = direction ? this.held + dt : 0
    if (touch !== undefined || key !== undefined) this.pending = 0
    if (!this.pending) return 0
    const tap = this.pending
    this.remaining -= dt
    if (!dt || this.remaining < 1e-9) this.pending = 0
    return tap
  }
}
