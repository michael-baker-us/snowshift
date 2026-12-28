import { clamp, mix, sq } from '../shared/math.ts'
import { inPark, parkHeight } from './park.ts'

// Horizontal metres downhill are d = -world.z. Heights in metres.
export const center = (d: number) =>
  inPark ? 0 : 6 * Math.sin(d * 0.019) - 3 * Math.sin(d * 0.034) + 8 * Math.sin(d * 0.008)
// Relative depth of loose snow. The banks collect powder and irregular
// tongues of windblown snow extend across the hardpack.
export function powderDepth(x: number, d: number) {
  const u = x - center(d)
  const bank = clamp((Math.abs(u) - 4.3 + 0.75 * Math.sin(0.35 * d + 0.47 * u)) / 4.9, 0, 1)
  if (inPark) return 0.025 + 0.8 * bank ** 2
  const dune =
    Math.sin(0.39 * u + 0.132 * d) + 0.68 * Math.sin(0.83 * u - 0.237 * d + 0.8 * Math.cos(0.21 * d))
  return clamp(0.06 + 0.86 * bank * bank * (3 - 2 * bank) + 0.36 * sq(Math.max(0, dune - 0.54)), 0, 1)
}

// Thickness over the hard base, in metres. The pressed floor always retains snow.
export const blanket = (depth: number) => 0.085 + 0.115 * depth
export function penetration(depth: number, load: number, churn: number) {
  return Math.min(blanket(depth) - 0.012, (0.043 + 0.053 * depth) * load + 0.049 * churn)
}

export function height(x: number, d: number) {
  if (inPark) return parkHeight(x, d)
  const u = x - center(d)
  const edge = Math.max(0, Math.abs(u) - 7.8)
  const bank = ((edge * edge) / (20 + edge)) * 0.54 * (1 + 0.37 * Math.sin(0.07 * d + 0.11 * x))
  // Beyond the glades the valley rises into a steep shoulder. Fade
  // the rolling bank into a consistent uphill grade near the tree line.
  const ridge = Math.max(0, Math.abs(u) - 19)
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
    swell +
    mix(bank, 2.3 + ridge * 0.9, clamp(ridge / 8, 0, 1)) +
    lip +
    0.045 * Math.sin(0.8 * x + 0.4 * d) * Math.sin(0.39 * x - 0.43 * d)
  )
}
export function grade(x: number, d: number) {
  return [
    (height(x + 0.62, d) - height(x - 0.62, d)) / 1.24,
    (height(x, d + 0.94) - height(x, d - 0.94)) / 1.88,
  ]
}
