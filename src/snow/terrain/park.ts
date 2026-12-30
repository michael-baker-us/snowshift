import { mix, smooth } from '../../shared/math.ts'
import { mountainCourse, type Mountain } from './levels.ts'
import type { Level } from '../types.ts'
// The streamer, suspension, snow particles and collision probes sample
// the same course. Switch only during a world reset.
export let mountain: Mountain | null = 'pass'
export let inPark = false
export let inPrism = false
export function selectLevel(level: Level) {
  mountain = mountainCourse(level) ? level : null
  inPark = level === 'park'
  inPrism = level === 'prism'
}

export const parkFence = 13.6
export const parkLength = 72
export const parkGrade = 0.315
export const railPitch = -Math.atan(parkGrade)
export const railSlope = [0, -parkGrade]
export const towers = [
  { x: -14.9, d: 45 },
  { x: 14.9, d: 24 },
]
// The painted course spans six scenery tiles. Long landings can cross
// tile boundaries. All distances are metres along the fall line.
export const parkCycle = parkLength * 6
export const landingWidth = 6.7
export const jumps = [
  {
    name: 'KICKER',
    boards: [-1],
    lip: 30,
    width: 4.8,
    rise: 3.65,
    run: 12,
    table: 12,
    landing: 46,
    wing: 0,
    step: -0.46,
  },
  {
    name: 'SPLIT',
    boards: [-1],
    lip: 105,
    width: 6.4,
    rise: 5.35,
    run: 17,
    table: 16,
    landing: 42,
    step: -0.4,
    wing: -1.55,
  },
  {
    name: 'ROLLER',
    boards: [],
    lip: 183,
    width: 4.6,
    rise: 4.15,
    run: 16,
    table: 17,
    landing: 43,
    wing: 0,
    step: 0,
  },
  {
    name: 'STEP UP',
    boards: [1],
    lip: 266,
    width: 6.6,
    rise: 6.25,
    run: 20,
    table: 20,
    landing: 48,
    step: 0.8,
    wing: -1.95,
  },
  {
    name: 'BIG AIR',
    boards: [-1, 1],
    lip: 363,
    width: 6.1,
    rise: 7,
    run: 18.5,
    table: 23,
    landing: 53,
    wing: 0,
    step: -1.6,
  },
]
export const boardX = 15.9
export const parkBoards = jumps.flatMap((jump, i) =>
  jump.boards.map((side) => ({
    side,
    d: jump.lip + 6,
    row: 5 + i * 2,
    big: jump.boards.length === 2,
  })),
)
// Test the nearest copy, including boards across a streaming seam.
export function underBoard(x: number, d: number) {
  if (Math.abs(x) > boardX + 5.8) return false
  return parkBoards.some(
    (sign) =>
      x * sign.side > 0 &&
      Math.abs(d - sign.d - parkCycle * Math.round((d - sign.d) / parkCycle)) < 8.5,
  )
}
const start = jumps[0].lip - jumps[0].run
const wrap = (d: number) => d - Math.floor((d - start) / parkCycle) * parkCycle

// The first run-in begins after the last landing. Include the tail of
// the previous cycle when sampling the first few metres of the next.
function rampAt(local: number) {
  for (let i = jumps.length - 1; i > 0; i--) {
    const j = jumps[i]
    if (local >= j.lip - j.run) return j
  }
  return jumps[0]
}

export function pastLip(d: number) {
  const local = wrap(d)
  return local - rampAt(local).lip
}

export function parkHeight(x: number, d: number) {
  const a = Math.abs(x)
  const bank = Math.max(0, a - 8.8)
  const wall = Math.max(0, a - 11)
  let base =
    -parkGrade * d +
    (bank * bank * 0.65) / (11 + bank) +
    Math.min(2.8, 0.42 * wall * wall) * smooth((15 - a) / 2)
  if (a > 8.35) {
    const f = feature(Math.floor(d / parkLength), x < 0 ? -1 : 1)
    // Pack a level runway across the bank. The old short convex lip
    // launched fast riders over the metal even on a dead straight line.
    const runway =
      smooth((d - f.start + 13) / 12) *
      smooth((f.start + 1.9 - d) / 1.4) *
      smooth((2 - Math.abs(x - f.x)) / 0.89)
    base = mix(base, railHeight(f, d) - 0.066, runway)
    if (a >= landingWidth + 2.35) return base
  }
  const local = wrap(d)
  const { lip, width, rise, run, table, landing, wing, step } = rampAt(local)
  const t = local - lip
  if (t > table + landing) return base
  const deck = rise + wing * smooth((x - 2.55) / 1.95)
  // The steep cut behind the takeoff separates the lip and the
  // knuckle. Widen the landing hill to catch a drifting rider.
  if (t < 0) return base + (1 - smooth((a - width) / 2.35)) * deck * (1 + t / run) ** 2
  const flare = smooth(t / table)
  const shoulder = 1 - smooth((a - width - (landingWidth - width) * flare) / 2.35)
  const platform = deck - 1.2 * smooth(t / 3.5) + (1.2 + rise - deck + step) * flare
  return base + shoulder * platform * (1 - smooth((t - table) / landing) ** 1.65)
}

// Gallery footprints leave the right bank free for the existing chalet.
export function galleries(index: number) {
  const cycle = ((index % 4) + 4) % 4
  const seats = [{ x: -17.9, d: cycle === 2 ? 18 : 29 }]
  if (index % 3 !== 1 && cycle !== 2) seats.push({ x: 17.9, d: 53 })
  for (const seat of seats) {
    if (underBoard(seat.x, index * parkLength + seat.d)) seat.d -= 13
  }
  return seats
}

// Side hits run parallel to the pitch so the approach, deck and dismount
// agree with the metalwork rendered in the park.
export function feature(index: number, side: number) {
  const box = (index + (side > 0 ? 1 : 0)) % 2 === 0
  const start = index * parkLength + (side < 0 ? 20 : 31)
  return {
    box,
    x: side * 10.35,
    start,
    end: start + (box ? 25 : 22),
    rise: box ? 0.54 : 0.72,
    width: box ? 1.51 : 0.27,
  }
}

export type ParkFeature = ReturnType<typeof feature>

// Top of the wearing surface at a given downhill coordinate, in metres.
export function railHeight(f: ParkFeature, d: number) {
  return 0.153 + f.rise - parkGrade * d
}
