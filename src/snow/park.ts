import { smooth } from '../shared/math.ts'
import { mountainCourse, type Mountain } from '../shared/courseKinds.ts'
import type { Level } from './types.ts'
// The streamer, suspension, snow particles and collision probes sample
// the same course. Switch only during a world reset.
export let mountain: Mountain | null = 'pass'
export let inPipe = false
export let inGlacier = false
export let inPark = false
export let inAvalanche = false
export function selectLevel(level: Level, pipe = false, avalanche = false) {
  inAvalanche = avalanche && level === 'pass'
  mountain = mountainCourse(level) && !inAvalanche ? level : null
  inPipe = pipe && level === 'park'
  inGlacier = level === 'glacier'
  inPark = level === 'park'
}

export const parkFence = 13.6
export const parkLength = 72
export const towers = [
  { x: -14.9, d: 45 },
  { x: 14.9, d: 24 },
]
// Each section holds one long transition or a pair of shorter jumps.
// All lengths are in metres. A negative wing lowers the right-hand line.
export const lines = [
  [{ lip: 30, width: 5.4, rise: 3.8, run: 12, table: 8, landing: 33, wing: 0 }],
  [{ lip: 30, width: 6.3, rise: 4.9, run: 15, table: 11, landing: 31, wing: -1.35 }],
  [
    { lip: 15, width: 4.6, rise: 1.8, run: 9, table: 3, landing: 22, wing: 0 },
    { lip: 51, width: 5.6, rise: 2.2, run: 10, table: 4, landing: 22, wing: 0 },
  ],
  [{ lip: 30, width: 6.9, rise: 5.7, run: 17, table: 13, landing: 29, wing: 0 }],
]
function rampAt(index: number, local: number) {
  const line = lines[((index % lines.length) + lines.length) % lines.length]
  return line.length === 2 && local >= 40 ? line[1] : line[0]
}

export function pastLip(d: number) {
  const index = Math.floor(d / parkLength)
  const local = d - index * parkLength
  return local - rampAt(index, local).lip
}

export function parkHeight(x: number, d: number) {
  if (inPipe) {
    // A flat bottom and two concave walls, with a flared entrance.
    const a = Math.abs(x),
      t = Math.max(0, Math.min(1, (a - 4) / 6))
    const deck = 4.7 * t * t * smooth(d / 38)
    return -0.315 * d + deck + 0.31 * Math.max(0, a - 15)
  }
  // The second short landing rolls through the streaming seam. Allow
  // six metres of runout before the next section starts its transition.
  const index = Math.floor((d - 6) / parkLength)
  const local = d - index * parkLength
  const { lip, width, rise, run, table, landing, wing } = rampAt(index, local)
  const t = local - lip
  const a = Math.abs(x)
  const bank = Math.max(0, a - 8.8)
  const f = feature(index, x < 0 ? -1 : 1)
  const kicker =
    smooth((d - f.start + 5) / 5) * smooth(f.start + 1 - d) * smooth((2 - Math.abs(x - f.x)) / 1.5)
  const wall = Math.max(0, a - 11)
  const base =
    -0.315 * d +
    (bank * bank * 0.65) / (11 + bank) +
    f.rise * kicker +
    Math.min(2.8, 0.42 * wall * wall) * smooth((15 - a) / 2)
  const shoulder = 1 - smooth((a - width) / 3.4)
  if (!shoulder || t < -run || t > table + landing) return base
  // The curved takeoff rolls over a sharp lip to a knuckle. The long
  // downslope beyond it catches the rider before the next transition.
  const scale =
    t < 0
      ? (1 + t / run) ** 2
      : (1 - smooth(t / table) * 0.09) * (1 - smooth((t - table) / landing))
  return base + shoulder * (rise + wing * smooth((x - 1) / 4)) * scale
}

// Gallery footprints leave the right bank free for the existing chalet.
export function galleries(index: number) {
  const cycle = ((index % 4) + 4) % 4
  const seats = [{ x: -17.9, d: cycle === 2 ? 18 : 29 }]
  if (index % 3 !== 1 && cycle !== 2) seats.push({ x: 17.9, d: 53 })
  return seats
}

// Side hits run parallel to the pitch so the approach, deck and dismount
// agree with the metalwork rendered in the park.
export function feature(index: number, side: number) {
  const box = (index + (side > 0 ? 1 : 0)) % 2 === 0
  const start = index * parkLength + (side < 0 ? 20 : 31)
  return { box, x: side * 10.35, start, end: start + (box ? 20 : 15), rise: box ? 0.54 : 0.72 }
}
