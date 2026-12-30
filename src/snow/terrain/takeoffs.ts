import { smooth, sq } from '../../shared/math.ts'

export const lipWidth = 6
// Keep the last ski length of packed snow tangent to the takeoff.
// On either shoulder the drift feathers out and curls downwind.
export function cornice(lift: number, t: number, offset: number, wind: number) {
  const u = Math.abs(offset)
  if (t < -32 || t > 30 || u > 16) return 0
  const flank = smooth((u - 1.5) / 10)
  const tail = 10 + 4 * wind + flank * 5 + wind * offset * 0.22
  const radius = Math.min(
    16,
    12.1 + wind * offset * 0.31 + 0.07 * Math.abs(t) + Math.sin(0.17 * t + wind),
  )
  const drift = t - smooth((u - lipWidth) / 6) * (3 + 2.6 * wind * Math.sign(offset))
  const profile = 1 + Math.max(0, Math.min(1, -t / 32)) * flank * (0.64 + wind * Math.sin(t * 0.24))
  const crest = 1 - smooth((u - 0.85) / 9.8) * (0.36 - 0.17 * wind * Math.sign(offset))
  const top = lift * 16 * sq(Math.max(0, 1 + drift / (drift > 0 ? -tail : 32)))
  return top * smooth((radius - u) / (radius - 2.9)) * profile * crest
}

// Project a dome of snow into the bowl from the far side. The toe
// reaches furthest on the windward flank. Round the crest into the
// measured landing tangent without extending a flat wall across it.
export function knuckle(end: number, offset: number, reach: number, skew: number) {
  const u = Math.abs(offset)
  const nose = reach + skew * offset - 0.065 * sq(offset) + 1.25 * Math.sin(offset * 0.6 + skew)
  const toe = smooth((end + nose) / Math.max(6, nose))
  const shoulder = smooth((15 - u) / 10)
  return toe * shoulder
}
export function roundOver(end: number, offset: number, grade: number) {
  const climb = Math.min(0, end)
  return (grade * sq(Math.min(25, -climb))) / 36 + smooth(-end / 18) * 0.026 * sq(offset)
}
