import { mix, smooth, sq } from '../../shared/math.ts'
import { cornice, knuckle, roundOver } from '../terrain/takeoffs.ts'

export const crownGrade = 0.412

// The fast line has a landing and room for a carve before each
// takeoff. A packed trail runs either side of every snow lip.
export const jumps = [
  {
    lip: 119,
    x: -3,
    lift: 0.366,
    length: 40,
    drop: 18,
    grade: 0.62,
    shape: 'shoulder',
    wind: -0.54,
  },
  { lip: 307, x: 0, lift: 0.346, length: 53, drop: 23, grade: 0.66, shape: 'drift', wind: 0.68 },
  { lip: 510, x: 7, lift: 0.415, length: 53, drop: 24, grade: 0.69, shape: 'saddle', wind: -0.73 },
  { lip: 703, x: -6, lift: 0.327, length: 45, drop: 20, grade: 0.64, shape: 'notch', wind: 0.47 },
  { lip: 925, x: 3, lift: 0.445, length: 60, drop: 27, grade: 0.77, shape: 'plunge', wind: 1 },
  { lip: 1101, x: 0, lift: 0.305, length: 40, drop: 18, grade: 0.65, shape: 'roll', wind: -0.43 },
  { lip: 1307, x: 5, lift: 0.384, length: 53, drop: 23, grade: 0.7, shape: 'ridge', wind: -0.2 },
  { lip: 1541, x: -7, lift: 0.437, length: 61, drop: 27, grade: 0.77, shape: 'gorge', wind: 0.69 },
] as const
// Ignore the ramp outside its approach and recovery. Neighbouring
// profiles never overlap, including the two closely spaced tunnel jumps.
const runout = 83
export function jumpAt(d: number) {
  for (const jump of jumps) {
    if (d < jump.lip - 32) return
    if (d < jump.lip + jump.length + runout) return jump
  }
}
export function snowJump(x: number, d: number, bed: (x: number, d: number) => number) {
  const floor = bed(x, d)
  const j = jumpAt(d)
  if (!j) return floor
  const u = Math.abs(x - j.x)
  if (u >= 16) return floor
  const t = d - j.lip
  const end = t - j.length
  const offset = x - j.x
  let gully = floor + cornice(j.lift, t, offset, j.wind)
  if (t <= 0) return gully
  const bank = smooth((16 - u) / 12)
  // Leave the snow continuous beneath the wind drift and
  // the plunge, cutting deeper where the trail crosses a creek.
  if (j.shape === 'shoulder') {
    gully -= 4.8 * bank * smooth(t / 11) * smooth(-end / 19)
  } else if (j.shape === 'notch' || j.shape === 'gorge') {
    const side = j.shape === 'notch' ? 1 : -1
    const groove = offset + side * 5 * Math.sin(t * 0.099)
    const cut =
      smooth((14 - Math.abs(groove)) / 8) *
      smooth(t / 10) *
      smooth((-end + offset * 0.57 * side) / 19)
    gully -= (j.shape === 'notch' ? 11 : 18) * bank * cut
  } else if (j.shape === 'roll') {
    gully += 2.1 * bank * smooth(t / 9) * smooth(-end / 20)
  } else if (j.shape === 'drift') {
    gully += 2.3 * bank * smooth(t / 16) * smooth(-end / 22)
  } else if (j.shape === 'saddle') {
    // A diagonal gap which opens towards the lower trail, with a
    // convex shoulder on the uphill side.
    const diagonal = t + 1.8 * offset + 1.3 * Math.sin(x * 0.69)
    gully -=
      6 *
      bank *
      smooth(t / 8) *
      smooth(diagonal / 12) *
      smooth((36 - diagonal) / 22) *
      smooth(-end / 6)
  } else if (j.shape === 'plunge') {
    gully += 6.2 * bank * smooth(t / 31) * smooth(-end / 17)
  } else {
    const spine = offset - 3.5 * Math.sin(t * 0.126)
    gully +=
      smooth(t / 16) * smooth(-end / 25) * (3.8 * smooth((9 - Math.abs(spine)) / 9) - 2 * bank)
  }
  if (end <= -36) return gully
  const lip = bed(j.x, j.lip) + j.lift * 16
  // The third jump feeds directly into the steep descent under the
  // spiral. The other landings roll back out onto the shallower valley.
  const roll = ((j.grade - crownGrade) * sq(Math.max(0, end - 21))) / 52
  const fall = lip - j.drop - j.grade * end + roll
  const reach = j.shape === 'saddle' ? 24 : j.shape === 'plunge' ? 25 : 27
  return mix(
    gully,
    fall - roundOver(end, offset, j.grade),
    knuckle(end, offset, reach, j.wind) * smooth((runout - end) / (runout - 21)),
  )
}
