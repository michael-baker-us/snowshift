import { jumpAt } from '../crown/jumps.ts'
import { lipWidth } from './takeoffs.ts'
import { deck, high, crownIce } from '../crown/layout.ts'
import { mountainHeight, mountainLine, shoulderRise, trailGap } from './trails.ts'
import { clamp, mix, smooth, sq } from '../../shared/math.ts'
import { crossing, raceHeight, routeDistance, ravine } from '../prism/route.ts'
import { mountain, inPrism, inPark, parkHeight, pastLip } from './park.ts'

// Horizontal metres downhill are d = -world.z. Heights in metres.
export const center = (d: number) => (inPrism || inPark ? 0 : mountainLine(mountain ?? 'pass', d))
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
export function powderDepth(
  x: number,
  d: number,
  u = x - center(d),
  lane = inPrism ? routeDistance(x, d) : mountain ? trailGap(mountain, u, d) : Math.abs(u),
) {
  if (mountain === 'crown') return 0.065 + 0.69 * smooth((lane - 5) / 9)
  if (inPrism) {
    // The approaches and landing zones are packed. The open shoulders
    // collect powder, with the same resistance as the other mountains.
    const gap = crossing(d)
    const offset = Math.max(gap.lip - d, d - gap.lip - gap.length)
    const shoulder = smooth((Math.abs(x - gap.x) - 5) / 8) * smooth((135 - offset) / 45)
    const base = 0.04 + 0.25 * shoulder
    return mix(base, 0.94, smooth((lane - 4.5) / 7))
  }
  if (mountain === 'pass') lane = Math.min(lane, trailDistance(u, d) + 1.6)
  const base = mountain === 'cloudbreak' ? 0.21 : mountain === 'cinder' ? 0.025 : 0.06
  const bank = clamp((lane - 4.3 + 0.75 * Math.sin(0.35 * d + 0.47 * u)) / 4.9, 0, 1)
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
  if (mountain === 'crown') return crownIce(x, d)
  if (inPrism) return crossing(d).shape === 'spine' ? 0 : ravine(x, d)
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

export function height(x: number, d: number, u = x - center(d), gap?: number) {
  if (inPrism) return raceHeight(x, d, gap)
  if (inPark) return parkHeight(x, d)
  if (mountain && mountain !== 'pass') return mountainHeight(mountain, u, d, gap)
  const a = Math.abs(u)
  const edge = Math.max(0, a - 7.8)
  const bank = ((edge * edge) / (20 + edge)) * 0.54 * (1 + 0.37 * Math.sin(0.07 * d + 0.11 * x))
  // Beyond the glades the valley rises into a steep shoulder. Fade
  // the rolling bank into a consistent uphill grade near the tree line.
  const bowls =
    1.65 * Math.sin(0.091 * u + 0.012 * d) +
    1.8 * Math.cos(0.047 * d + 0.025 * x) +
    3.8 * Math.exp(-sq((a - 65) / 8)) * Math.sin(0.067 * d) +
    0.00037 * a * a
  const drop = 3.6 * Math.exp(-sq((a - 88) / 11)) * Math.tanh(5 * Math.sin(d * 0.034))
  const outer = 1.3 + bowls + drop + 4 * smooth((a - 90) / 28) + shoulderRise(u)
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
    swell * (1 - 0.85 * smooth((a - 172) / 18)) +
    mix(bank, outer, clamp((a - 11) / 15, 0, 1)) +
    lip +
    0.045 * Math.sin(0.8 * x + 0.4 * d) * Math.sin(0.39 * x - 0.43 * d)
  )
}
export function trialLip(d: number) {
  return inPrism ? crossing(d) : mountain === 'crown' ? jumpAt(d) : undefined
}

// At a kicker the part of a ski past the lip no longer carries load.
// At ravines keep the full footprint on the ramp until takeoff so the
// cliff face cannot pitch the rider down. In the park only the pose needs it.
export function grade(x: number, d: number, plantedGear = false) {
  const gap = trialLip(d)
  const past =
    gap && Math.abs(x - gap.x) <= lipWidth
      ? d - gap.lip
      : plantedGear && inPark
        ? pastLip(d)
        : Infinity
  const mid = past > -0.94 && past <= 0 ? d - past - 0.94 : d
  return [
    (height(x + 0.62, d) - height(x - 0.62, d)) / 1.24,
    (height(x, mid + 0.94) - height(x, mid - 0.94)) / 1.88,
  ]
}

export function particleFloor(x: number, d: number, y: number) {
  if (mountain === 'crown') {
    const a = deck(x, d)
    if (a) {
      const roof = high(a, x, d)
      if (y >= roof - 0.8) return roof
    }
  }
  return height(x, d)
}
