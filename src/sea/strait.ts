import { smooth, mix } from '../shared/math.ts'
import { checkpoints, GrandPrix, strait } from '../game/grandPrix.ts'
import type { Boat } from '../game/vehicles.ts'
import type { Island } from './chart.ts'

// One station every 120 m. Two fast channels open into a long slalom
// around the offshore stacks, then the final reach straightens out.
const courses = [
  0, 0, 32, 89, 64, 9, -32, -32, -32, 11, 66, 36, -18, -70, -21, 37, 37, 37, 78, 34, -24, -79, -35, 9,
  0, 0,
]
export function sailingLine(d: number) {
  const t = Math.max(0, d / strait.spacing)
  const index = Math.floor(t) % courses.length
  return mix(courses[index], courses[(index + 1) % courses.length], smooth(t - Math.floor(t)))
}
export const marks = checkpoints({ ...strait, center: sailingLine })
export function regatta(model: Boat) {
  return new GrandPrix({
    ...strait,
    center: sailingLine,
    launch: 6.4,
    acceleration: 4.4,
    lane: 14,
    stagger: 22,
    speed: { kestrel: 20.5, marlin: 25.8, orca: 30.5 }[model],
    pace: (d) => 1 / Math.hypot(1, (sailingLine(d + 46) - sailingLine(d - 14)) / 60),
  })
}

export function raceIslands() {
  const coast: Island[] = []
  // Include the two lighthouse sites in the chart. Choose the outermost
  // track coordinate over each rock's whole footprint to keep the line clear.
  function stack(d: number, side: number, radius: number, high: number, pad: number) {
    let bound = -Infinity
    for (let i = -radius * 1.3; i <= radius * 1.3 + 6; i += 6)
      bound = Math.max(bound, side * sailingLine(d + i))
    coast.push({
      x: side * (bound + radius * 1.28 + pad),
      z: -d,
      radius,
      high,
      seed: coast.length * 17.42 + 2,
    })
  }
  stack(129, -1, 30, 15, 35)
  stack(114, 1, 57, 58, 30)
  stack(235, -1, 67, 79, 44)
  stack(274, 1, 37, 28, 40)
  stack(-20, -1, 51, 45, 64)
  stack(-58, 1, 44, 43, 55)
  stack(436, 1, 26, 19, 35)
  for (let i = 3; i <= 26; i++) {
    const side = i % 2 === 0 ? 1 : -1
    stack(
      120 * i + 15,
      -side,
      47 + 29 * Math.cos(i * 1.56),
      55 + 40 * Math.sin(i * 1.43),
      35 + 12 * (1 + Math.cos(i)),
    )
    stack(
      120 * i + 54,
      side,
      24 + 14 * Math.sin(i * 1.71),
      23 + 14 * Math.cos(i * 2.08),
      32 + 12 * (1 + Math.sin(i)),
    )
  }
  return coast
}

// Inflatable marks yield sideways at the bow and drift back to their
// anchors. Their original moorings remain the two ends of the timing line.
export function buoyShift(
  along: number,
  across: number,
  length: number,
  beam: number,
  previous: number,
  dt: number,
) {
  const drift = previous * Math.exp(-3.3 * dt)
  const radius = 2.52 + 3.62 * beam
  const end = Math.max(0, Math.abs(along) - 6.55 * length)
  if (end >= radius) return drift
  const clearance = Math.sqrt(radius * radius - end * end)
  if (Math.abs(across + drift) >= clearance) return drift
  return (across + drift < 0 ? -clearance : clearance) - across
}
