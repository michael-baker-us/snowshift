import { clamp } from './pass.js'

// Distances are CSS pixels. Keep the centre quiet even with a gloved
// thumb, then ease into the turn without sacrificing full lock.
function axis(distance, range, dead) {
  const amount = clamp((Math.abs(distance) - dead) / (range - dead), 0, 1)
  return Math.sign(distance) * amount * (0.66 + 0.34 * amount) || 0
}

export class RideControls {
  reset() {
    this.stick = this.speed = null
  }

  press(id, x, y, width, height, sensitivity) {
    const slot = this.stick ? 'speed' : 'stick'
    if (this[slot]) return
    this[slot] = {
      id,
      x,
      y,
      fingerY: y,
      turn: 0,
      drive: 0,
      rangeX: Math.max(24, Math.min(86, width * 0.19) / sensitivity),
      rangeY: Math.max(32, Math.min(65, height * 0.12)),
    }
    if (this.speed) {
      this.stick.y = this.stick.fingerY
      this.stick.drive = 0
    }
  }

  move(id, x, y) {
    const p = this.stick?.id === id ? this.stick : this.speed?.id === id ? this.speed : null
    if (!p) return
    // Follow overshoot so reversing direction works even at a screen edge.
    const dx = clamp(x - p.x, -p.rangeX, p.rangeX)
    const dy = clamp(y - p.y, -p.rangeY, p.rangeY)
    p.fingerY = y
    p.x = x - dx
    p.y = y - dy
    if (p === this.stick) p.turn = axis(dx, p.rangeX, 4)
    else p.x = x
    if (this.speed && p === this.stick) p.y = y
    else p.drive = axis(-dy, p.rangeY, 8)
    return p
  }

  release(id) {
    if (this.speed?.id === id) this.speed = null
    else if (this.stick?.id === id) this.stick = null
  }

  read(input, keys, sensitivity) {
    const right = keys.has('ArrowRight') || keys.has('KeyD')
    const left = keys.has('ArrowLeft') || keys.has('KeyA')
    input.turn = this.stick?.turn ?? clamp((right - left) * sensitivity, -1, 1)
    const drive = (this.speed ?? this.stick)?.drive ?? 0
    const stop = keys.has('Space') || keys.has('ArrowDown') || keys.has('KeyS')
    input.brake = stop ? 1 : Math.max(0, -drive)
    const forward = keys.has('ArrowUp') || keys.has('KeyW')
    const power = input.brake ? 0 : forward ? 1 : Math.max(0, drive)
    input.throttle = input.rider === 'snowmobile' ? power : 0
    input.tuck = input.rider === 'snowmobile' ? 0 : power
  }
}
