import { inGlacier, inPark } from '../park.ts'
import type { Prop } from '../types.ts'
import { length, section } from '../course.ts'
import { smooth } from '../../shared/math.ts'

// Distances along the course in metres. The terrain outlasts its trees,
// including overhangs and the few metres advanced during a simulation frame.
export const horizon = 300
export const sceneryEnd = 280
export const retain = 24
const preload = horizon + 60

export function fade(distance: number, start: number, end: number) {
  return smooth((end - distance) / (end - start))
}

export function branchDetail(distance: number, lateral: number, scale: number) {
  if (scale <= 0.42) return 0
  // The approach along the side of a tree should have the same gradual
  // transition as a head-on approach. Keep the canopy while passing it.
  return (
    fade(Math.hypot(Math.max(0, distance), lateral * 1.46), 27, 48) *
    fade(lateral, 18, 27) *
    fade(-distance, 10, 18)
  )
}

export function visibility(type: string, distance: number, scale: number) {
  if (type === 'Rock') return fade(distance, 106, 178)
  if (type === 'Birch' || type === 'Snag') return fade(distance, 132, 205)
  if (type === 'Spruce' && scale < 0.42) return fade(distance, 85, 152)
  return fade(distance, 221, sceneryEnd)
}

// Keep one partially built section outside the visible horizon. An ordinary
// frame prepares a few rows. Boot, restart and a large jump may need more.
export function streamCourse<Part>(
  prepare: (i: number, items: Prop[], nearby: Prop[]) => Generator<void, Part>,
  attach: (part: Part) => void,
  release: (part: Part) => void,
) {
  const live = new Map<number, Part>()
  const props = new Map<number, Prop[]>()
  let pending: { i: number; builder: Generator<void, Part> } | null = null
  function items(i: number) {
    if (!props.has(i)) props.set(i, section(i))
    return props.get(i)!
  }
  return {
    live,
    clear() {
      for (const part of live.values()) release(part)
      pending = null
      live.clear()
      props.clear()
    },
    follow(d: number, resume?: ReadonlyMap<number, Prop[]>) {
      const first = Math.floor((d - (inGlacier ? 180 : inPark ? retain : 72)) / length)
      const last = Math.floor((d + preload) / length)
      for (const [i, part] of live) {
        if (i >= first && i <= last) continue
        release(part)
        live.delete(i)
      }
      for (const i of props.keys()) if (i < first - 1 || i > last + 1) props.delete(i)
      if (pending && (pending.i < first || pending.i > last)) pending = null
      for (let i = first; i <= last; i++) {
        if (live.has(i)) continue
        if (pending?.i !== i) {
          // Don't keep impacts, felled gates or wind state in the cache
          // used for the snow drifts of a neighbouring section.
          const objects = resume?.get(i) ?? items(i).map((p) => ({ ...p }))
          const nearby = [...items(i - 1), ...objects, ...items(i + 1)]
          pending = { i, builder: prepare(i, objects, nearby) }
        }
        const urgent = i * length < d + horizon + 12
        let step
        do step = pending.builder.next()
        while (urgent && !step.done)
        if (!step.done) break
        const part = step.value
        live.set(i, part)
        attach(part)
        pending = null
      }
    },
  }
}
