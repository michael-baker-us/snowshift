import { tick } from '../physics/physicsClock.ts'
import type { Category } from '../prism/trial.ts'
import type { Sled } from '../physics/sled.ts'
import { ground, finish } from './layout.ts'

export const start = 18
// Sweep the segment through a vertical timing plane. A pass under or
// high above the snow apron must not arm the clock on a different floor.
function crossing(s: Sled, x: number, d: number, y: number, line: number) {
  if (d >= line || s.d < line) return
  const t = (line - d) / (s.d - d)
  const lateral = x + (s.x - x) * t
  const clearance = y + (s.y - y) * t - ground(lateral, line)
  if (Math.abs(lateral) <= 215 && clearance >= -0.5 && clearance <= 10) return t
}

export class CrownClock {
  elapsed = 0
  category?: Category
  splits: number[] = []
  get complete() {
    return this.splits.length === 1
  }
  observe(s: Sled, x: number, d: number, y: number) {
    if (this.complete) return
    const rider = s.motor ? 'snowmobile' : s.board ? 'snowboarder' : 'skier'
    if (!this.category) {
      const fraction = crossing(s, x, d, y, start)
      if (fraction === undefined) return
      this.category = rider
      this.elapsed = tick * (1 - fraction)
      return
    }
    if (this.category !== rider) this.category = 'mixed'
    const fraction = crossing(s, x, d, y, finish)
    this.elapsed += tick * (fraction ?? 1)
    if (fraction !== undefined) this.splits.push(this.elapsed)
  }
}
