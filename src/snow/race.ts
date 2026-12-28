import { center } from './terrain.ts'
import type { EventSpec } from '../game/career.ts'

const courses: Record<string, number[]> = {
  // separation, offset, half width
  slalom: [20, 3.4, 2.55],
  giant: [37, 6.8, 4.3],
  superg: [55, 8.6, 5.7],
  downhill: [82, 8, 6.8],
  backcountry: [135, 45, 12],
  race: [90, 0, 7.5],
}
export type Gate = { x: number; d: number; width: number }
export let slalom = false
export let gates: Gate[] = []
export function setGates(e?: EventSpec) {
  gates = []
  slalom = e?.id === 'slalom'
  if (!e || !courses[e.id]) return
  const [step, offset, width] = courses[e.id]
  for (let d = step, i = 0; d <= e.distance - step * 0.5; d += step, i++) {
    const sign = i % 2 ? 1 : -1
    const u =
      e.id === 'backcountry'
        ? [0, -0.85, -1, 0, 0.9, 1, 0.4, -0.7, 0][i] * offset
        : sign * offset * (0.85 + 0.15 * Math.sin(i * 2))
    gates.push({ d, x: center(d) + u, width })
  }
  gates.push({ d: e.distance, x: center(e.distance), width: Math.max(width, 6) })
}
export class GateRun {
  index = 0
  hits = 0
  x = 0
  d = 0
  elapsed = 0
  split = ''
  splitUntil = 0
  update(x: number, d: number, elapsed: number) {
    const g = gates[this.index]
    let missed = false
    if (g && this.d < g.d && d >= g.d) {
      const f = (g.d - this.d) / (d - this.d)
      missed = Math.abs(this.x + (x - this.x) * f - g.x) > g.width
      if (!missed) this.hits++
      this.index++
      this.split = missed
        ? 'Miss +5 s'
        : 'Split ' + (this.elapsed + (elapsed - this.elapsed) * f).toFixed(1) + ' s'
      this.splitUntil = elapsed + 1.5
    }
    this.elapsed = elapsed
    this.d = d
    this.x = x
    const next = gates[this.index]
    const aim = next ? next.x - x : 0
    const cue = Math.abs(aim) < (next?.width ?? 1) ? '↑' : aim > 0 ? '→' : '←'
    const detail =
      this.hits +
      '/' +
      gates.length +
      '  ' +
      (next ? cue + ' ' + Math.ceil(next.d - d) + ' m' : 'gates')
    return { missed, detail, split: elapsed < this.splitUntil ? this.split : '' }
  }
}

type Frame = [number, number, number, number, number]
export class Replay {
  key: string
  frames: Frame[] = []
  best: Frame[] = []
  index = 0
  constructor(key: string) {
    this.key = 'wildline.ski.' + key
    try {
      const stored = JSON.parse(localStorage.getItem(this.key) ?? 'null')
      if (
        Array.isArray(stored) &&
        stored.every((row) => Array.isArray(row) && row.length === 5 && row.every(Number.isFinite))
      )
        this.best = stored
    } catch {}
  }
  sample(time: number, s: { x: number; y: number; d: number; yaw: number }) {
    if (!this.frames.length || time - this.frames[this.frames.length - 1][0] >= 0.09)
      this.frames.push([time, s.x, s.y, s.d, s.yaw].map((n) => Math.round(n * 100) / 100) as Frame)
    while (this.index + 1 < this.best.length && this.best[this.index + 1][0] < time) this.index++
    const a = this.best[this.index],
      b = this.best[this.index + 1]
    if (!a || !b) return
    const f = Math.max(0, (time - a[0]) / Math.max(0.01, b[0] - a[0]))
    const at = (i: number) => a[i] + f * (b[i] - a[i])
    return { x: at(1), y: at(2), d: at(3), yaw: at(4) }
  }
  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.frames))
    } catch {}
  }
}
