export type Gate = { x: number; d: number; width: number }

export class GateRun {
  readonly course: Gate[]
  constructor(course: Gate[]) {
    this.course = course
  }
  get penalty() {
    return (this.index - this.hits) * 5
  }
  index = 0
  hits = 0
  x = 0
  d = 0
  elapsed = 0
  split = ''
  splitUntil = 0
  update(x: number, d: number, elapsed: number) {
    const gates = this.course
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
