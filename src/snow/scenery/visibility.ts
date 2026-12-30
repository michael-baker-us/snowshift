import { inPark, mountain } from '../terrain/park.ts'
import type { Prop } from '../types.ts'
import { length, section } from '../terrain/course.ts'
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
  borrow?: (i: number) => Prop[] | undefined,
) {
  const live = new Map<number, Part>()
  const props = new Map<number, Prop[]>()
  let pending: { i: number; builder: Generator<void, Part> } | null = null
  function items(i: number) {
    // Borrow only deterministic placement. Each view still gets its own
    // working copy for wind and collisions until it takes over the ride.
    if (!props.has(i)) props.set(i, borrow?.(i) ?? section(i))
    return props.get(i)!
  }
  function follow(
    d: number,
    resume?: ReadonlyMap<number, Prop[]>,
    deadline?: number,
    ready?: ReadonlyMap<number, unknown>,
  ) {
    // Keep the return bank resident as the rider turns through 270°.
    const anchor = mountain === 'crown' && d >= 1050 && d <= 1300 ? 1050 : d
    const first = Math.floor((anchor - (inPark ? retain : 72)) / length)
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
      const urgent = i * length < d + horizon + 12
      if (pending?.i !== i) {
        // A standby view can wait for the active stream to finish distant
        // snow. Never wait inside the visible range or on a teleport.
        if (ready && !ready.has(i) && !urgent) break
        // Don't keep impacts, felled gates or wind state in the cache
        // used for the snow drifts of a neighbouring section.
        const objects = resume?.get(i) ?? items(i).map((p) => ({ ...p }))
        const nearby = [...items(i - 1), ...objects, ...items(i + 1)]
        pending = { i, builder: prepare(i, objects, nearby) }
      }
      let step
      do {
        step = pending.builder.next()
        if (urgent && !step.done && deadline !== undefined && performance.now() >= deadline)
          return false
      } while (urgent && !step.done)
      if (!step.done) break
      const part = step.value
      live.set(i, part)
      attach(part)
      pending = null
    }
    return true
  }
  return {
    live,
    templates: props,
    clear() {
      for (const part of live.values()) release(part)
      pending = null
      live.clear()
      props.clear()
    },
    follow,
    // Allow input and paint between batches at startup. Live movement
    // must still fill the visible region synchronously after a teleport.
    async prime(
      d: number,
      yieldToBrowser: () => Promise<void>,
      resume?: ReadonlyMap<number, Prop[]>,
      budget = 7,
    ) {
      while (!follow(d, resume, performance.now() + budget)) await yieldToBrowser()
    },
  }
}
