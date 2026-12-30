import { mix, smooth, sq } from '../../shared/math.ts'

export const raceGrade = 0.395
export const startLine = 20
export const finish = 2016
export const sector = finish / 3
export const gates = [startLine, sector, 2 * sector, finish]
export const sectors = ['High saddle', 'Icefall', 'Eagle bowl']

// Metres in world space. The direct line crosses a lower snow chute.
// The two shoulders stay skiable at any speed, including after a crash.
export const gaps = [
  { lip: 255, x: 2, length: 46, depth: 10, lift: 0.209, crossing: false },
  { lip: 789, x: -15, length: 57, depth: 14, lift: 0.218, crossing: true },
  { lip: 1182, x: 17, length: 66, depth: 17, lift: 0.236, crossing: false },
  { lip: 1690, x: -9, length: 79, depth: 21, lift: 0.255, crossing: true },
] as const
export type Gap = (typeof gaps)[number]
export const lipWidth = 6
export function crossing(d: number) {
  return gaps[d < 520 ? 0 : d < 1010 ? 1 : d < 1440 ? 2 : 3]
}

// Survey the two bypasses once at the same spacing as streamed snow.
// They split around the rock spurs and rejoin in each timing bowl.
function survey(d: number, side: number) {
  const gap = crossing(d)
  const t = d - gap.lip
  const spread = smooth((t + 155) / 115) * smooth((gap.length + 134 - t) / 105)
  const bend = Math.sin(d * 0.018) * 13 + Math.sin(d * 0.043) * 4
  const lane = gap.x + side * (27 + Math.sin(t * 0.037 + side) * 4)
  const bowl = smooth((Math.abs(d - Math.round(d / sector) * sector) - 25) / 65)
  return mix(side * 5, mix(bend + side * 5, lane, spread), bowl)
}
const samples = (finish + 416) * 2
const west = new Float32Array(samples)
const east = new Float32Array(samples)
const fall = new Float32Array(samples)
for (let i = 0; i < samples; i++) {
  const d = i * 0.5 - 96
  west[i] = survey(d, -1)
  east[i] = survey(d, 1)
  fall[i] = 4.4 * Math.sin(0.016 * d) + 1.5 * Math.sin(0.034 * d)
}
function sample(values: Float32Array, d: number) {
  const k = (d + 96) * 2
  if (k < 0 || k >= samples - 1) return 0
  const i = Math.floor(k)
  return mix(values[i], values[i + 1], k - i)
}
export function bypass(d: number, side: number) {
  return sample(side < 0 ? west : east, d)
}

// At two crossings a narrow traverse enters from the side, passing
// under the flight line. It is possible to ride it without jumping.
export function chute(gap: Gap, d: number) {
  const t = d - gap.lip
  const width = 13
  if (t < 0) return mix(gap.x + width, bypass(d, 1), smooth((-t - 48) / 74))
  if (t > gap.length) return mix(gap.x - width, bypass(d, -1), smooth((t - gap.length - 48) / 74))
  return gap.x + width * (1 - (2 * t) / gap.length)
}

export function routeDistance(x: number, d: number) {
  const gap = crossing(d)
  const t = d - gap.lip
  const direct = Math.abs(x - gap.x) + Math.max(-95 - t, t - gap.length - 90, 0) * 0.26
  const lower =
    gap.crossing && t > -122 && t < gap.length + 122 ? Math.abs(x - chute(gap, d)) : Infinity
  return Math.min(direct, lower, Math.abs(x - sample(west, d)), Math.abs(x - sample(east, d)))
}

// An oblique cut with a shallow runout. Missing the jump drops the rider
// into real terrain with a way back out. No teleport or invisible floor.
export function ravine(x: number, d: number) {
  const gap = crossing(d)
  const t = d - gap.lip
  const end = t - gap.length
  const u = x - gap.x
  if (t <= -74 || end >= 72 || Math.abs(u) > 20) return 0
  const lower = gap.crossing
    ? smooth((5.4 - Math.abs(x - chute(gap, d))) / 3.5) *
      smooth((t + 74) / 78) *
      smooth((72 - end) / 76)
    : 0
  if (t <= 0 || end >= 32) return lower
  const reach = 17.5 + 1.15 * Math.sin(d * 0.24) - Math.abs(u)
  const far = end - u * Math.sign(gap.x) * 0.6
  return Math.max(lower, smooth(reach / 7) * smooth(t / 10) * smooth((20 - far) / 31))
}

export function raceHeight(x: number, d: number, lane = routeDistance(x, d)) {
  const gap = crossing(d)
  const t = d - gap.lip
  const u = Math.abs(x - gap.x)
  // The trough and snow lip are separate. Only the marked cornice launches.
  const ramp =
    t >= -32 && t <= 7 && u < lipWidth + 3
      ? gap.lift * 16 * sq(1 + t / (t > 0 ? -7 : 32)) * smooth((lipWidth + 3 - u) / 3)
      : 0
  const bank = smooth((lane - 5) / 10)
  const apron = Math.max(0, Math.abs(x) - 42)
  const wall = Math.max(0, Math.abs(x) - 138 - 8 * Math.sin(d * 0.033))
  const ridgeTop = (1.98 * sq(wall)) / (wall + 17) - 0.023 * sq(Math.max(0, wall - 24))
  const roll = 0.41 * Math.sin(d * 0.069 + x * 0.14) + 0.14 * Math.sin(d * 0.12 - x * 0.34)
  const ridge = 4.5 + 2.15 * Math.sin(x * 0.16 + d * 0.048) + 1.3 * Math.cos(x * 0.21 - d * 0.063)
  const cut = ravine(x, d)
  const crags =
    cut > 0
      ? (1 - cut) *
        cut *
        (Math.sin(x * 1.45 + d * 0.51) + 0.71 * Math.cos(x * 2.45 - d * 1.13)) *
        1.5
      : 0
  return (
    -raceGrade * d +
    sample(fall, d) +
    roll +
    bank * ridge +
    apron * (0.21 + 0.095 * Math.sin(d * 0.039 + x * 0.042)) +
    ridgeTop +
    ramp -
    gap.depth * cut +
    crags
  )
}
