import { routeKeys } from '../wayfinding/routeKeys.ts'
import { crownPaths, ground, spiralGap } from '../crown/layout.ts'
import type { Mountain } from './levels.ts'
import { smooth, sq } from '../../shared/math.ts'

// Index 2 is the fall line. The outer runs share their approach with the
// inner runs. Two traverses (5 and 6) cross the wooded islands midway down.
export const trailNames: Record<Mountain, string[]> = {
  pass: ['Hare Run', 'Aspen Way', 'Frostline', 'Split Rock', 'Razorback'],
  aurora: ['Hearthside', 'Lantern Way', 'North Star', 'Wolf Pine', 'Polar Drop'],
  cinder: ['Pumice', 'West Rim', 'The Chute', 'Hot Ash', 'Inferno'],
  crown: ['The Narrows', routeKeys.gully.name, routeKeys.high.name],
  cloudbreak: ['Cirrus', 'Snowfield', 'Skyline', 'Hang Time', 'Freefall'],
}
export const trailColors = [
  '#29d49b',
  '#29d49b',
  '#48adff',
  '#48adff',
  '#141c31',
  '#bdd7ee',
  '#bdd7ee',
]
export const mountainLimit = 215
export const valleyLength = 1152
const { sin, cos, abs, min } = Math
// Aurora's west trail takes the long way around the village. In Cinder
// the west rim rejoins early and the expert run follows the east ridge.
const profiles = {
  pass: { seed: 1, west: 0, east: 0, traverse: 56 },
  aurora: { seed: 3, west: 88, east: -48, traverse: -72 },
  cinder: { seed: 5, west: -79, east: 67, traverse: 98 },
  cloudbreak: { seed: 8, west: 92, east: 95, traverse: -25 },
}

const linkStart = 344
const linkReturn = 620
const outerFork = (side: number) => 148 + 19 * side
export type OpenMountain = Exclude<Mountain, 'crown'>

// The signs use the same distances as the groomer. An arrow points to a
// destination, even when the rider reaches it via an unnamed traverse.
export function junctions(id: OpenMountain, base: number) {
  const signs: { x: number; d: number; yaw: number; labels: { trail: number; arrow: number }[] }[] =
    []
  function post(
    q: number,
    source: number,
    side: number,
    branch: number,
    dest: number,
    all = false,
  ) {
    const d = base + q
    const row = routes(id, d)
    const edge = all
      ? side * Math.min(5.95, Math.abs(row[2 + side]) + 3.24)
      : row[source] + side * 5.55
    const mid = mountainLine(id, d)
    const x = mid + edge
    const incoming = mid + row[source] - mountainLine(id, d - 13) - routes(id, d - 13)[source]
    const ahead = routes(id, d + 64)
    const turn = Math.sign(ahead[branch] - ahead[source])
    const labels = all
      ? [
          { trail: 1, arrow: -1 },
          { trail: 2, arrow: 0 },
          { trail: 3, arrow: 1 },
        ]
      : [
          { trail: dest, arrow: turn },
          { trail: source, arrow: 0 },
        ].sort((a, b) => a.arrow - b.arrow)
    signs.push({ x, d, yaw: -Math.atan2(incoming, 13) - side * 0.15, labels })
  }
  if (id === 'cinder') post(26, 2, 1, 3, 3, true)
  else post(22, 2, -1, 1, 1, true)
  for (const side of [-1, 1]) {
    const ridge = 2 + side,
      outer = ridge + side,
      link = side < 0 ? 5 : 6
    const offset = side * profiles[id].traverse
    post(outerFork(side) - 4, ridge, side, outer, outer)
    post(linkStart + offset + 4, 2, side, link, ridge)
    post(linkReturn + offset + 4, ridge, -side, link, 2)
  }
  return signs
}

// All consumers share the exact same fork positions. Cache one scanline,
// since every row of the terrain mesh samples it hundreds of times.
let lastD = NaN,
  lastMountain: Mountain
const paths = new Float64Array(7)
// A borrowed row, valid until the next height or trail query.
export function routes(id: Mountain, d: number) {
  if (d === lastD && id === lastMountain) return paths
  lastD = d
  lastMountain = id
  if (id === 'crown') {
    crownPaths(d, paths)
    return paths
  }
  const q = d - Math.floor(d / valleyLength) * valleyLength
  const { seed: k, west, east, traverse } = profiles[id]
  for (const side of [-1, 1]) {
    const phase = k + side * 2.5
    const open = smooth(q / (187 + side * 19)) * smooth((valleyLength - q - 14) / (245 - side * 32))
    const extension = side < 0 ? west : east
    const outer =
      smooth((q - outerFork(side)) / 257) *
      smooth((valleyLength - q - 224 - 18 * side + extension) / 275)
    const width = 76 + 10 * sin(d * 0.017 + phase) + 5 * sin(d * 0.033 - k)
    const first = side * open * width
    paths[2 + side] = first
    paths[2 + 2 * side] = first + side * outer * (170 + 13 * cos(d * 0.024 + phase) - width)
    const u = q - side * traverse
    paths[side < 0 ? 5 : 6] =
      first * smooth((u - linkStart) / 210) * smooth((linkReturn + 211 - u) / 211)
  }
  return paths
}

export function trailGap(id: Mountain, u: number, d: number) {
  const p = routes(id, d)
  if (id === 'crown' && d > 1085 && d < 1240) return min(abs(u - p[3]), spiralGap(u, d))
  return min(
    abs(id === 'crown' ? u - p[2] : u),
    abs(u - p[1]),
    abs(u - p[3]),
    abs(u - p[0]),
    abs(u - p[4]),
    abs(u - p[5]),
    abs(u - p[6]),
  )
}
export function closestTrail(id: Mountain, u: number, d: number) {
  const p = routes(id, d)
  let best = 2
  // At a fork show the shared approach until the runs separate.
  for (const i of [1, 3, 0, 4, 5, 6]) if (abs(p[i] - u) + 0.6 < abs(p[best] - u)) best = i
  return best
}

export function mountainLine(id: Mountain, d: number) {
  if (id === 'crown') return 0
  if (id === 'aurora') return 11 * sin(0.017 * d) - 4 * sin(0.038 * d) + 8 * sin(0.009 * d)
  if (id === 'cinder') return 8 * sin(0.029 * d) - 3 * sin(0.056 * d) - 6 * sin(0.012 * d)
  if (id === 'cloudbreak') return 17 * sin(0.012 * d) - 5 * sin(0.033 * d)
  return 6 * sin(d * 0.019) - 3 * sin(d * 0.034) + 8 * sin(d * 0.008)
}

export function shoulderRise(u: number) {
  const edge = Math.max(0, abs(u) - mountainLimit + 26)
  // Round off the skyline behind the treeline. The tile boundary falls
  // away on the far side, out of sight even from the outermost run.
  const crest = Math.max(0, edge - 13)
  return (1.45 * sq(edge)) / (12 + edge) - 0.041 * sq(crest)
}

export function mountainHeight(
  id: Exclude<Mountain, 'pass'>,
  u: number,
  d: number,
  gap = trailGap(id, u, d),
) {
  if (id === 'crown') return ground(u, d)
  const left = smooth((-u - 8) / 63)
  const right = smooth((u - 46) / 110)
  const bank = smooth((gap - 3) / (id === 'cinder' ? 17 : 31))
  const ridges = 1 + 0.32 * cos(0.053 * d + u * 0.1) + 0.12 * cos(0.138 * d - u * 0.12)
  const base = -0.315 * d + shoulderRise(u) + 0.00019 * u * u
  const chop = 0.16 * sin(d * 0.186 + u * 0.12) + 0.053 * sin(0.39 * d - 0.2 * u)
  // Left trails wrap gently around each shoulder. To the right steeper
  // pitches alternate with runouts. The long-term grade stays the same.
  const rolls = (1 - 0.7 * left + 0.54 * right) * sin(0.047 * d + 0.023 * u)
  if (id === 'aurora') {
    return (
      base +
      1.38 * rolls +
      0.52 * cos(d * 0.088 + 0.061 * u) +
      chop +
      bank * (3.7 * ridges) +
      right * 0.68 * sin(0.182 * d + 0.09 * u)
    )
  }
  if (id === 'cinder') {
    const cradle = 1.95 * smooth((gap - 1.6) / 11)
    return (
      base +
      3.4 * rolls -
      1.26 * sin(d * 0.094 + u * 0.044) +
      chop +
      cradle +
      bank * 6.1 * ridges +
      right * 1.14 * Math.tanh(2.3 * sin(0.071 * d - 0.04 * u))
    )
  }
  // Asymmetric wind lips have a long approach and a short leeward face.
  // A rider can bypass the crown or preload a jump on its rising face.
  const n = Math.floor((d + 20) / 82)
  const t = d - n * 82 - 4 * sin(0.086 * u + n)
  const crown = 0.59 + 0.41 * cos(u * 0.17 + n * 2.7)
  const lip =
    n > 0 && t > -44 && t < 15 ? Math.exp(-sq(t / (t < 0 ? 9.5 : 4))) * (1.2 + 2.1 * crown) : 0
  return (
    base +
    2.13 * rolls +
    0.78 * cos(d * 0.077 - u * 0.08) +
    bank * 4.2 * ridges +
    (1 - 0.8 * left + right * 0.25) * lip +
    chop * 0.6
  )
}
