import { tick } from '../physics/physicsClock.ts'
import type { Sled } from '../physics/sled.ts'
import type { Impact, Rider } from '../types.ts'
import { chute, finish, gates, lipWidth, raceHeight, ravine, startLine, type Gap } from './route.ts'

export type Category = Rider | 'mixed'
export function raceTime(seconds: number) {
  const ms = Math.round(seconds * 1000)
  return (
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}

// The trial belongs to the simulated rider. No renderer, animation callback,
// preview, pause or wall-clock adjustment can start another clock.
export class Trial {
  elapsed = 0
  splits: number[] = []
  category?: Category
  cleared = 0
  private lastClear = -Infinity
  get justCleared() {
    return this.elapsed - this.lastClear < 1.15
  }
  misses = 0
  private attempt?: Gap
  private entered?: Gap
  get complete() {
    return this.splits.length === gates.length - 1
  }
  advance(from: number, to: number, rider: Rider) {
    if (this.complete || to <= startLine) return
    if (!this.category) this.category = rider
    else if (this.category !== rider) this.category = 'mixed'
    const gate = gates[1 + this.splits.length]
    if (from < gate && to >= gate) {
      const time = this.elapsed + (tick * (gate - from)) / (to - from)
      this.splits.push(time)
      if (gate === finish) {
        this.elapsed = time
        return
      }
    }
    this.elapsed += from < startLine ? (tick * (to - startLine)) / (to - from) : tick
  }

  cross(s: Sled, gap: Gap) {
    const past = s.d - gap.lip
    if (past < 0 || past >= tick * s.v || s.fallen) return
    const x = s.x - (past * s.vx) / s.v
    if (Math.abs(x - gap.x) > lipWidth) return
    this.attempt = gap
    if (!s.ground || s.v < 8) return
    const slope = (raceHeight(x, gap.lip) - raceHeight(x - (2 * s.vx) / s.v, gap.lip - 2)) / 2
    s.ground = false
    s.unload = 0
    s.vy = slope * s.v
    if (s.air.pop > 0 || s.air.preload > 0) s.air.push(s, 0, slope, true)
    s.y = raceHeight(x, gap.lip) + 0.01 + past * slope
  }

  checkLanding(s: Sled, gap: Gap, impact: Impact) {
    if (!s.ground) return
    if (this.entered !== gap && ravine(s.x, s.d) > 0.48) {
      this.entered = gap
      if (gap.crossing && s.d < gap.lip && Math.abs(s.x - chute(gap, s.d)) < 4) return
      this.attempt = undefined
      this.misses++
      const hit = s.v
      s.v *= 0.48
      if (hit > 16 && !s.fallen) {
        s.crash('Ravine', Math.sign(s.x - gap.x) || 1, hit * 0.6, hit)
        impact(null, Math.min(1, hit / 35))
      }
    }
    if (!this.attempt) return
    const { lip, length, x } = this.attempt
    this.attempt = undefined
    if (s.fallen || s.d < lip + length || Math.abs(s.x - x) > 13) return
    this.cleared++
    this.lastClear = this.elapsed
  }
}
