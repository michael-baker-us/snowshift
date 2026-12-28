import { step, type Cutter } from './navigation.ts'
import { haulLimit } from '../game/career.ts'

export const port = { x: 0, z: 0 }
export const pots = [
  { x: 5, z: -39 },
  { x: -3, z: -81 },
  { x: -11, z: -123 },
  { x: -14, z: -171 },
  { x: 22, z: -181 },
  { x: 21, z: -137 },
  { x: 19, z: -91 },
  { x: 25, z: -43 },
]
export const liftTime = 3
export class Fishing {
  caught = new Set<number>()
  lifting = -1
  progress = 0
  get full() {
    return this.caught.size === pots.length
  }
  get storm() {
    return Math.min(1, Math.pow((1.15 * this.elapsed) / haulLimit, 1.7))
  }
  elapsed = 0
  reset() {
    this.caught.clear()
    this.lifting = -1
    this.progress = this.elapsed = 0
  }
  target(b: Cutter) {
    const distance = (p: typeof port) => Math.hypot(b.x - p.x, b.z - p.z)
    // Keep the suggested string stable even when another lane is closer.
    // Any uncollected pot in winch range can still be retrieved.
    const nearby = pots.findIndex((p, i) => !this.caught.has(i) && distance(p) <= 14)
    const id =
      this.lifting >= 0
        ? this.lifting
        : nearby >= 0
          ? nearby
          : pots.findIndex((_, i) => !this.caught.has(i))
    const p = pots[id] ?? port
    const delta = Math.atan2(p.x - b.x, b.z - p.z) - b.heading
    const angle = Math.atan2(Math.sin(delta), Math.cos(delta))
    const range = distance(p)
    const slow = Math.hypot(b.vx, b.vz) < 4
    const near = range <= (this.full ? 18 : 14)
    const ready = near && slow
    return { range, angle, near, slow, ready, id }
  }
  winch(b: Cutter) {
    const t = this.target(b)
    if (!t.ready || this.lifting >= 0 || this.full) return false
    this.lifting = t.id
    this.progress = 0
    b.throttle = 0
    return true
  }
  advance(b: Cutter) {
    this.elapsed = b.time
    // Deck load adds drag and a small list. A tensioned line damps
    // drift but parts if the skipper drives away during retrieval.
    // Low-speed bow thruster helps turn a laden cutter between strings.
    b.yawRate += step * 0.27 * b.rudder * Math.max(0, 1 - Math.abs(b.speed) / 6)
    const loaded = this.caught.size / pots.length
    const hauling = this.lifting >= 0
    const resistance = Math.exp(-step * (loaded * 0.036 + (hauling ? 0.98 : 0)))
    b.vx *= resistance
    b.vz *= resistance
    b.rollRate += step * (loaded * (0.24 + 1.9 * b.roll) + (hauling ? -0.7 : 0))
    if (!hauling) return
    if (this.target(b).range > 19 || b.hit > 0 || Math.abs(b.throttle) > 0.45) {
      this.lifting = -1
      this.progress = 0
    } else {
      this.progress += step / liftTime
      if (this.progress >= 1) {
        this.caught.add(this.lifting)
        this.lifting = -1
        this.progress = 0
      }
    }
  }
  sample(b: Cutter) {
    const t = this.target(b)
    const turn = Math.abs(t.angle) < 0.17 ? '↑' : t.angle < 0 ? '←' : '→'
    const task = this.full ? 'Port' : this.caught.size + '/8 pots'
    const cue =
      this.lifting >= 0
        ? 'Hauling ' + Math.floor(this.progress * 100) + '%'
        : t.near && !t.slow
          ? 'Slow to 7 kn'
          : t.ready && !this.full
            ? 'Winch now'
            : turn + ' ' + Math.ceil(t.range) + ' m'
    return {
      detail: this.full && t.ready ? '8/8 pots · Docked' : task + ' · ' + cue,
      distance: b.distance,
      progress: this.full && t.ready ? 1 : (this.caught.size + this.progress) / 9,
      complete: this.full && t.ready,
    }
  }
}
