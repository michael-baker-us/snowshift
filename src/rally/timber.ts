import { GrandPrix, timber } from '../game/grandPrix.ts'

// Metres from the grid, length of turn, exit bearing in degrees. Long
// straights on the upper benches alternate with tighter wooded descents.
export const timberTurns = [
  [102, 146, 33],
  [296, 134, -21],
  [467, 127, -48],
  [637, 169, 31],
  [861, 107, -6],
  [1053, 142, 44],
  [1230, 168, -39],
  [1435, 119, 3],
  [1615, 160, 54],
  [1790, 179, -33],
  [2030, 132, 5],
  [2278, 125, -47],
  [2448, 181, 32],
  [2673, 145, -17],
  [2855, 153, 39],
  [3045, 166, -42],
  [3261, 130, -3],
  [3490, 171, 47],
  [3694, 162, -31],
  [3903, 143, 15],
  [4098, 152, 0],
]
export function ridgeHeight(s: number) {
  return (
    21 * Math.sin(s * 0.0063 - 1.1) +
    6 * Math.sin(s * 0.0142 + 1.5) +
    1.1 * Math.sin(s * 0.036) +
    0.15 * Math.sin(s * 0.12)
  )
}

export function rallycross(curve: (s: number) => number) {
  return new GrandPrix({
    ...timber,
    center: () => 0,
    launch: 0,
    acceleration: 6.7,
    lane: 3.16,
    stagger: 5.85,
    speed: 32.3,
    pace: (s) => {
      const bend = Math.max(Math.abs(curve(s + 17)), Math.abs(curve(s + 43)), Math.abs(curve(s + 70)))
      const slope = (ridgeHeight(s + 15) - ridgeHeight(s)) / 15
      return Math.min(1, Math.sqrt(10.7 / Math.max(0.001, bend)) / 38) - 0.28 * slope
    },
  })
}
