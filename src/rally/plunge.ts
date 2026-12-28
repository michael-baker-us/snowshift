import { clamp, random, smooth } from '../shared/math.ts'
import type { Obstacle } from './stage.ts'

// Metres north and metres east. The trails bend across the face while the
// car stays in world space, so leaving a rut never steers it back onto a path.
const { sin, cos, abs } = Math
let quarry = false
export function selectQuarry(enabled: boolean) {
  quarry = enabled
  row = NaN
}
export const fallLine = (s: number) =>
  quarry
    ? 7 * sin(s * 0.013) - 3.5 * sin(s * 0.022) + 2 * sin(s * 0.033)
    : 9.5 * sin(s * 0.013) + 5 * sin(s * 0.022) - 3 * sin(s * 0.041)
export const trailWidth = (s: number) => 5.6 + 0.9 * cos(s * 0.037) + 0.4 * sin(s * 0.07)
export const limit = 40
export const dropSpacing = 220

// Each crest has a compression, a long takeoff and a recessed landing.
export function crest(s: number) {
  const index = Math.floor((s + 20) / dropSpacing)
  return index * dropSpacing + 94 + 22 * sin(index * 4.1)
}

function profile(s: number) {
  const d = s - crest(s)
  const rise = 2.45 * smooth((d + 27) / 27) * (1 - smooth(d / 22))
  if (quarry) return -0.43 * s + 2.1 * (cos(s * 0.032) - 1) + 0.63 * sin(s * 0.055) + rise * 0.83
  return -0.39 * s + 3.1 * (cos(s * 0.024) - 1) + 0.54 * sin(s * 0.064) + rise
}

// The road builder samples the entire cross-section left to right. Keep
// only the current row, so an endless descent needs no route table.
let row = NaN,
  line = 0,
  fork = 0,
  half = 0,
  level = 0
function sample(s: number) {
  if (s === row) return
  row = s
  line = fallLine(s)
  const sector = Math.floor((s + 20) / dropSpacing)
  const phase = (s + 20) / dropSpacing - sector
  const side = sin(sector * 2.17 + 0.2) > 0 ? 1 : -1
  fork =
    line - (line * 0.82 + side * 14) * smooth((phase - 0.12) / 0.32) * smooth((0.92 - phase) / 0.29)
  half = trailWidth(s)
  level = profile(s)
}

export function trailEdge(s: number, r: number) {
  sample(s)
  return Math.min(abs(r - line) - half, abs(r - fork) - 3.25)
}

export function plungeBed(s: number, r: number) {
  sample(s)
  const x = abs(r - (abs(r - line) < abs(r - fork) ? line : fork) - 0.26 * sin(s * 0.096))
  const gap = abs(x - 0.88)
  const wear = 1 - smooth((gap - 0.13) / 0.62)
  const loose = clamp(
    0.53 - 0.44 * wear + 0.14 * sin(s * 0.67 + r * 2.1) + 0.14 * cos(s * 0.12 - r),
    0,
    1,
  )
  return { wear, loose, relief: -0.044 * wear + 0.018 * loose }
}

export function plungeHeight(s: number, r: number) {
  const edge = trailEdge(s, r)
  const off = smooth((edge + 0.4) / 6)
  const roll = sin(r * 0.29 + s * 0.053) * 0.29 + sin(r * 0.095 - s * 0.034) * 0.6
  const base = level + roll + 0.013 * sin(s * 1.18 + r * 1.74) + 0.008 * sin(s * 2.74 - r)
  const rough = 0.54 * sin(r * 0.37 - s * 0.083) + 0.36 * sin(s * 0.137 + r * 0.16)
  const bank = Math.max(0, abs(r) - 28 - 5 * sin(s * 0.04 + r * 0.02))
  // A succession of ridges opens onto the valley. Limit the relief in
  // the distance so the farthest triangles disappear below the skyline.
  const flank = sin(s * 0.009 + 0.65) * Math.sign(r)
  const height = Math.min(bank, 76) * smooth(bank / 27) * (1 - smooth((bank - 134) / 210))
  const face =
    height *
    (0.42 + 0.49 * flank + 0.27 * sin(s * 0.024 + r * 0.044) + 0.12 * cos(s * 0.082 - r * 0.16))
  return (
    base +
    (quarry ? 11 * smooth((abs(r - line) - 19) / 21) * (1 + 0.28 * sin(s * 0.08)) : 0) +
    face +
    off * (0.33 + rough) +
    (edge < 2 ? (1 - smooth(edge / 2)) * plungeBed(s, r).relief : 0)
  )
}

export function plungeSection(start: number, length: number) {
  const rand = random((quarry ? 908212 : 735231) + start * 127)
  const objects: Obstacle[] = []
  for (let j = 0; j < 96; j++) {
    const s = start + rand() * length
    const side = rand() > 0.5 ? 1 : -1
    const r = side * (j < 28 ? rand() * 33 : 24 + rand() * 36)
    const kind = rand() < (quarry ? 0.85 : j < 28 ? 0.65 : 0.27) ? 'rock' : 'pine'
    const radius = kind === 'pine' ? 0.36 : 0.8 + rand() ** 2 * (j < 28 ? 1.65 : 4.7)
    if (trailEdge(s, r) < radius + 1.3 || (s < 52 && abs(r) < 14)) continue
    if (objects.some((o) => (s - o.s) ** 2 + (r - o.r) ** 2 < (o.radius + radius + 1.4) ** 2)) continue
    objects.push({ s, r, radius, kind, seed: rand() })
  }
  return { start, objects }
}
