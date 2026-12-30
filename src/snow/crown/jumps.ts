import { mix, smooth, sq } from '../../shared/math.ts'
import { cornice, knuckle, roundOver } from '../terrain/takeoffs.ts'

// Alternate which line gets the big air. Outside the lip the shoulder
// stays connected even at walking speed.
export const jumps = [
  { lip: 298, x: 0, lift: 0.292, length: 42, drop: 17, grade: 0.62, shape: 'drift', wind: 0.68 },
  { lip: 541, x: 39, lift: 0.436, length: 38, drop: 16, grade: 0.63, shape: 'saddle', wind: -0.73 },
  { lip: 945, x: 0, lift: 0.36, length: 55, drop: 30, grade: 0.82, shape: 'plunge', wind: 1 },
  { lip: 1375, x: 0, lift: 0.353, length: 48, drop: 20, grade: 0.68, shape: 'ridge', wind: -0.2 },
] as const
export function jumpAt(d: number) {
  const jump = jumps[d < 480 ? 0 : d < 800 ? 1 : d < 1140 ? 2 : 3]
  return d >= jump.lip - 32 && d < jump.lip + jump.length + 60 ? jump : undefined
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
  // Four different landforms. No trench below the opening roll or
  // the long plunge. Their snow simply falls away under the rider.
  if (j.shape === 'drift') {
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
    gully -= 3.2 * bank * smooth(t / 38) * smooth(-end / 18)
  } else {
    const spine = offset - 3.5 * Math.sin(t * 0.126)
    gully +=
      smooth(t / 16) * smooth(-end / 25) * (3.8 * smooth((9 - Math.abs(spine)) / 9) - 2 * bank)
  }
  if (end <= -36) return gully
  const lip = bed(j.x, j.lip) + j.lift * 16
  // The third jump feeds directly into the steep descent under the
  // spiral. The other landings roll back out onto the shallower valley.
  const roll = j.shape === 'plunge' ? 0 : ((j.grade - 0.315) * sq(Math.max(0, end - 15))) / 52
  const fall = lip - j.drop - j.grade * end + roll
  const reach = j.shape === 'saddle' ? 24 : j.shape === 'plunge' ? 14 : 27
  return mix(
    gully,
    fall - roundOver(end, offset, j.grade),
    knuckle(end, offset, reach, j.wind) * smooth((60 - end) / 36),
  )
}
