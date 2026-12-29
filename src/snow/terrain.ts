import { mountainHeight, mountainLine, shoulderRise, trailGap } from './trails.ts'
import { clamp, mix, smooth, sq } from '../shared/math.ts'
import { road, roadHeight, lake } from './glacier.ts'
import { mountain, inAvalanche, inPipe, inGlacier, inPark, parkHeight, pastLip } from './park.ts'

// Horizontal metres downhill are d = -world.z. Heights in metres.
export const center = (d: number) =>
  inGlacier
    ? road(d)
    : inPark
      ? 0
      : inAvalanche
        ? 6.15 * Math.sin(d * 0.015) - 3.5 * Math.sin(d * 0.025) + 2 * Math.sin(d * 0.008)
        : mountainLine(mountain ?? 'pass', d)
// Two winding runs on either side of the fall line.
export function trailDistance(u: number, d: number) {
  const a = Math.abs(u)
  return Math.min(
    Math.abs(a - 43 - 8 * Math.sin(0.018 * d)),
    Math.abs(a - 83 + 11 * Math.sin(d * 0.014 + 1)),
  )
}
// Relative depth of loose snow. The banks collect powder and irregular
// tongues of windblown snow extend across the hardpack.
export function powderDepth(x: number, d: number) {
  const u = x - center(d)
  if (inGlacier) return (1 - lake(d)) * (0.035 + 0.94 * clamp((Math.abs(u) - 5.6) / 4, 0, 1))
  let lane = Math.abs(u)
  if (mountain) {
    lane = trailGap(mountain, u, d)
    if (mountain === 'pass') lane = Math.min(lane, trailDistance(u, d) + 1.6)
  }
  const base = mountain === 'cloudbreak' ? 0.21 : mountain === 'cinder' ? 0.025 : 0.06
  const bank = clamp((lane - 4.3 + 0.75 * Math.sin(0.35 * d + 0.47 * u)) / 4.9, 0, 1)
  if (inPipe) return 0.015
  if (inPark) return 0.025 + 0.8 * bank ** 2
  const dune =
    Math.sin(0.39 * u + 0.132 * d) +
    0.68 * Math.sin(0.83 * u - 0.237 * d + 0.8 * Math.cos(0.21 * d))
  return clamp(
    base + 0.86 * bank * bank * (3 - 2 * bank) + 0.36 * sq(Math.max(0, dune - 0.54)),
    0,
    1,
  )
}

// Wind strips shallow cover from exposed ribs. The same world-space
// field drives the streamed piste, the loaded edges and their sound.
export function surfaceIce(x: number, d: number, depth: number) {
  if (inGlacier) return lake(d)
  if (!mountain || d < 40 || depth >= 0.32) return 0
  const shift =
    mountain === 'cinder' ? 0 : mountain === 'pass' ? 38 : mountain === 'aurora' ? 17 : 63
  const z = d - 68 - shift
  const crest = Math.cos(0.059 * z + 0.042 * x + 0.62 * Math.sin(0.084 * x + 0.026 * z))
  if (crest < 0.29) return 0
  const strip = Math.cos(0.248 * x - 0.089 * z + 0.94 * Math.sin(0.071 * z))
  const grain = 0.074 * Math.sin(0.33 * z + 0.72 * x)
  const exposed = smooth((0.61 * crest + 0.39 * strip + grain - 0.65) / 0.29)
  return exposed * smooth((0.32 - depth) / 0.2) * smooth((d - 40) / 12)
}

// Thickness over the hard base, in metres. The pressed floor always retains snow.
export const blanket = (depth: number) => 0.085 + 0.115 * depth
export function penetration(depth: number, load: number, churn: number, ice = 0) {
  const pressed = Math.min(blanket(depth) - 0.012, (0.043 + 0.053 * depth) * load + 0.049 * churn)
  return pressed * (1 - ice * 0.96)
}

export function height(x: number, d: number) {
  if (inPark) return parkHeight(x, d)
  const u = x - center(d)
  if (inGlacier) return roadHeight(u, d)
  if (mountain && mountain !== 'pass') return mountainHeight(mountain, u, d)
  const a = Math.abs(u)
  const edge = Math.max(0, a - 7.8)
  const bank = ((edge * edge) / (20 + edge)) * 0.54 * (1 + 0.37 * Math.sin(0.07 * d + 0.11 * x))
  // Beyond the glades the valley rises into a steep shoulder. Fade
  // the rolling bank into a consistent uphill grade near the tree line.
  const ridge = Math.max(0, a - 103)
  const bowls =
    1.65 * Math.sin(0.091 * u + 0.012 * d) +
    1.8 * Math.cos(0.047 * d + 0.025 * x) +
    3.8 * Math.exp(-sq((a - 65) / 8)) * Math.sin(0.067 * d) +
    0.00037 * a * a
  const drop = 3.6 * Math.exp(-sq((a - 88) / 11)) * Math.tanh(5 * Math.sin(d * 0.034))
  const outer =
    1.3 +
    bowls +
    drop +
    (inAvalanche
      ? ((ridge * ridge) / (6 + ridge)) * 1.32
      : 4 * smooth((a - 90) / 28) + shoulderRise(u))
  const swell =
    0.96 * Math.sin(d * 0.071) +
    0.5 * Math.cos(d * 0.143 + 0.095 * x) +
    0.2 * Math.sin(x * 0.41 + d * 0.203)
  // Repeated, staggered wind lips with a steeper downhill face.
  const n = Math.floor((d + 12) / 64)
  const t = d - 64 * n
  const lip =
    n > 0 && Math.abs(t) < 12
      ? 2.15 * Math.exp(-sq(t / (t > 0 ? 3 : 6)) - sq((u - 4.8 * Math.sin(n * 3.9)) / 4.8))
      : 0
  return (
    -0.315 * d +
    swell * (inAvalanche ? 1 : 1 - 0.85 * smooth((a - 172) / 18)) +
    mix(bank, outer, clamp((a - 11) / 15, 0, 1)) +
    lip * (inAvalanche ? 0.71 : 1) +
    0.045 * Math.sin(0.8 * x + 0.4 * d) * Math.sin(0.39 * x - 0.43 * d)
  )
}
// At a kicker the part of a ski past the lip no longer carries load.
// Slide the sampled footprint back onto the ramp for the pose only.
// Physics still sees the full change of grade at the lip.
export function grade(x: number, d: number, plantedGear = false) {
  const past = plantedGear && inPark && !inPipe ? pastLip(d) : Infinity
  const mid = past > -0.94 && past <= 0 ? d - past - 0.94 : d
  return [
    (height(x + 0.62, d) - height(x - 0.62, d)) / 1.24,
    (height(x, mid + 0.94) - height(x, mid - 0.94)) / 1.88,
  ]
}
