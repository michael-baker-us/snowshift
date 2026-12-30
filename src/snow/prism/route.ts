import { weathered } from '../terrain/erosion.ts'
import { cornice, knuckle, roundOver } from '../terrain/takeoffs.ts'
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
  {
    lip: 201,
    shape: 'scoop',
    wind: 0.84,
    toe: 21,
    x: 2,
    length: 49,
    drop: 23,
    grade: 0.65,
    depth: 12,
    lift: 0.327,
    crossing: false,
  },
  {
    lip: 487,
    shape: 'gully',
    wind: -0.74,
    toe: 24,
    x: -11,
    length: 49,
    drop: 21,
    grade: 0.64,
    depth: 13,
    lift: 0.392,
    crossing: true,
  },
  {
    lip: 842,
    shape: 'cleft',
    wind: -0.91,
    toe: 20,
    x: 13,
    length: 55,
    drop: 23,
    grade: 0.69,
    depth: 19,
    lift: 0.463,
    crossing: false,
  },
  {
    lip: 1137,
    shape: 'spine',
    wind: 0.35,
    toe: 36,
    x: -6,
    length: 59,
    drop: 25,
    grade: 0.73,
    depth: 2.8,
    lift: 0.347,
    crossing: false,
  },
  {
    lip: 1518,
    shape: 'couloir',
    wind: 0.52,
    toe: 27,
    x: 14,
    length: 59,
    drop: 25,
    grade: 0.73,
    depth: 18,
    lift: 0.333,
    crossing: true,
  },
  {
    lip: 1817,
    shape: 'bowl',
    wind: -0.31,
    toe: 30,
    x: -9,
    length: 58,
    drop: 27,
    grade: 0.77,
    depth: 21,
    lift: 0.341,
    crossing: false,
  },
] as const
export type Gap = (typeof gaps)[number]
export function crossing(d: number) {
  return gaps[d < 353 ? 0 : d < sector ? 1 : d < 1004 ? 2 : d < 2 * sector ? 3 : d < 1684 ? 4 : 5]
}

// Survey the two bypasses once at the same spacing as streamed snow.
// They split around the rock spurs and rejoin in each timing bowl.
function survey(d: number, side: number) {
  const gap = crossing(d)
  const t = d - gap.lip
  const longExit = gap.crossing && gap.lip < sector
  const spread =
    smooth((t + 132) / 84) *
    smooth((gap.length + (longExit ? 121 : 101) - t) / (longExit ? 80 : 65))
  const bend = Math.sin(d * 0.018) * 8 + Math.sin(d * 0.043) * 3
  const lane = gap.x + side * (24 + Math.sin(t * 0.046 + side) * 2.45)
  const bowl = smooth((Math.abs(d - Math.round(d / sector) * sector) - 25) / 65)
  return mix(side * 5, mix(bend + side * 5, lane, spread), bowl)
}
const samples = (finish + 416) * 2
const west = new Float32Array(samples)
const east = new Float32Array(samples)
const line = new Float32Array(samples)
const fall = new Float32Array(samples)
for (let i = 0; i < samples; i++) {
  const d = i * 0.5 - 96
  west[i] = survey(d, -1)
  east[i] = survey(d, 1)
  // Connect the exits to the next lip with a carve, leaving the
  // runout clear before the next decision.
  let x: number = gaps[0].x
  for (let j = 1; j < gaps.length; j++) {
    const prior = gaps[j - 1]
    const begin = prior.lip + prior.length + 35
    x = mix(x, gaps[j].x, smooth((d - begin) / (gaps[j].lip - 64 - begin)))
  }
  line[i] = mix(x, 0, smooth((d - (finish - 83)) / 62))
  fall[i] = 4.4 * Math.sin(0.016 * d) + 1.5 * Math.sin(0.034 * d)
}
export function directLine(d: number) {
  return sample(line, d)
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
  const width = gap.shape === 'couloir' ? -13 : 14
  if (t < -12) return mix(gap.x + width, bypass(d, width), smooth((-t - 48) / 74))
  if (t > gap.length + 12)
    return mix(gap.x - width, bypass(d, -width), smooth((t - gap.length - 48) / 74))
  return gap.x + width * (1 - 2 * smooth((t + 12) / (gap.length + 24)))
}

export function routeDistance(x: number, d: number) {
  const gap = crossing(d)
  const t = d - gap.lip
  const direct = Math.abs(x - directLine(d))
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
  if (t <= -80 || end >= 80 || Math.abs(u) > 24) return 0
  let lower = 0
  if (gap.crossing) {
    const offset = x - chute(gap, d)
    // The creek meanders between unequal banks. Hold the bottom 9 m
    // and the entries fixed so the lower route stays clear at speed.
    const bend = Math.sin(d * 0.22 + Math.sign(offset) * 1.7) + 0.41 * Math.sin(d * 0.61)
    const edge = smooth((t - 3) / 12) * smooth((-end - 12) / 15) * 1.7 * bend
    lower =
      smooth((9.6 + edge - Math.abs(offset)) / (5.1 + edge)) *
      smooth((21 - Math.abs(u)) / 5) *
      smooth((t + 80) / 78) *
      smooth((80 - end) / 65)
  }
  if (t <= 0 || end >= 32) return lower
  // Surface and ice follow the actual drainage. Leave the flanking
  // pistes continuous even where the gully crosses the fall line.
  const bank = smooth((19 - Math.abs(u)) / 7)
  const lip = smooth(t / 9)
  const phase = t / gap.length
  const drift = 2.1 * Math.sin(u * 0.59 + gap.wind) + 0.83 * Math.sin(u * 1.47 + t * 0.19)
  const diagonal = t - gap.wind * u * 1.3 + drift
  switch (gap.shape) {
    case 'scoop': {
      const basin = sq((u + 3 * Math.sin(phase * 4)) / 17) + sq((diagonal - 25) / 28)
      return lip * smooth((1 - basin) / 0.79)
    }
    case 'gully':
      // A single creek crossing. The two banks grow into opposite sides.
      return lower
    case 'cleft': {
      const slot = u + 6 * Math.sin(t * 0.086) - 1.4 * Math.cos(t * 0.24)
      return lip * smooth(-end / 22) * smooth((12 - Math.abs(slot)) / 9) * bank
    }
    case 'spine': {
      const fan = 5 * Math.sin(phase * 3.1) + drift * 0.61
      return lip * smooth(-end / 26) * smooth((17 - Math.abs(u - fan)) / 11) * bank
    }
    case 'couloir':
      return Math.max(lower, lip * smooth((43 - diagonal) / 21) * bank * 0.69)
    case 'bowl': {
      const radius = 9 + 6 * smooth(t / 29)
      const ridge = Math.abs(u + 2.5 * Math.cos(t * 0.2) + drift * 0.55)
      return (
        lip *
        smooth(-end / 17) *
        smooth((gap.length - 4 - diagonal) / 25) *
        smooth((radius - ridge) / 8) *
        bank
      )
    }
  }
}

function baseHeight(x: number, d: number) {
  return (
    -raceGrade * d +
    sample(fall, d) +
    0.41 * Math.sin(d * 0.069 + x * 0.14) +
    0.14 * Math.sin(d * 0.12 - x * 0.34)
  )
}

export function raceHeight(x: number, d: number, lane = routeDistance(x, d)) {
  const gap = crossing(d)
  const t = d - gap.lip
  const u = Math.abs(x - gap.x)
  // The trough and snow lip are separate. Only the marked cornice launches.
  const ramp = cornice(gap.lift, t, x - gap.x, gap.wind)
  const bank = smooth((lane - 6) / 14)
  const apron = Math.max(0, Math.abs(x) - 42)
  const wall = Math.max(0, Math.abs(x) - 138 - 8 * Math.sin(d * 0.033))
  const ridgeTop = (1.98 * sq(wall)) / (wall + 17) - 0.023 * sq(Math.max(0, wall - 24))
  const ridge = 4.5 + 2.15 * Math.sin(x * 0.16 + d * 0.048) + 1.3 * Math.cos(x * 0.21 - d * 0.063)
  const channel = ravine(x, d)
  // Only fracture the banks alongside a lower chute. Keep the approach,
  // floor and exit smooth, including the long glide into the next fork.
  const edge =
    gap.crossing && channel > 0 && channel < 1
      ? smooth(t / 12) * smooth((gap.length - t) / 14) * smooth((lane - 4) / 3)
      : 0
  const cut = edge ? mix(channel, weathered(channel, x, d), edge) : channel
  const crags =
    cut > 0 && !gap.crossing && gap.shape !== 'spine'
      ? (1 - cut) *
        cut *
        (Math.sin(x * 1.45 + d * 0.51) + 0.71 * Math.cos(x * 2.45 - d * 1.13)) *
        1.5
      : 0
  const ground =
    baseHeight(x, d) +
    bank * ridge +
    apron * (0.21 + 0.095 * Math.sin(d * 0.039 + x * 0.042)) +
    ridgeTop +
    ramp -
    gap.depth * cut +
    crags
  const end = t - gap.length
  if (end < -40 || end > 94 || u >= 15) return ground
  const across =
    knuckle(end, x - gap.x, gap.toe, gap.wind) *
    (gap.crossing ? smooth((Math.abs(x - chute(gap, d)) - 6) / 3.4) : 1)
  // Meet the incoming trajectory on sloped snow and ease back to the
  // hillside. Keep the lower crossing clear of the landing shoulder.
  const lip = baseHeight(gap.x, gap.lip) + gap.lift * 16
  const runout = ((gap.grade - raceGrade) * sq(Math.max(0, end - 16))) / 52
  const landing = lip - gap.drop - end * gap.grade + runout
  return mix(
    ground,
    landing - roundOver(end, x - gap.x, gap.grade),
    across * smooth((94 - end) / 73),
  )
}
