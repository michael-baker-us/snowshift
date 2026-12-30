// The race uses the same downhill coordinate as the snow simulation.
// Each survey point is [distance, lateral offset] in metres. The end of
// each sector opens out before the timing gate.
import { clamp, smooth } from '../../shared/math.ts'

export const raceGrade = 0.405
export const startLine = 20
export const finish = 2016
export const sector = finish / 3
export const halfWidth = 10
export const lips = [314, 764, 1220, 1712]
export const gates = [startLine, sector, 2 * sector, finish]
export const sectors = ['Starfall', 'Ion storm', 'Terminal velocity']
export const pads = [
  [54, 0],
  [211, -4],
  [288, 2],
  [443, 4],
  [603, -3],
  [736, 3],
  [897, -4],
  [1036, 4],
  [1194, -2],
  [1322, 1],
  [1426, -4],
  [1584, 4],
  [1684, 0],
  [1843, -3],
  [1960, 3],
] as const
export const padHalfWidth = 2.85
export const padLength = 10
const bends = [
  [0, 0],
  [50, 0],
  [136, 29],
  [236, -17],
  [310, -9],
  [395, 1],
  [475, 36],
  [551, -7],
  [613, -34],
  [693, -2],
  [761, 16],
  [850, 27],
  [938, -25],
  [1009, 11],
  [1083, -22],
  [1154, -48],
  [1221, -20],
  [1308, 9],
  [1379, 0],
  [1464, 46],
  [1538, 4],
  [1614, 44],
  [1714, 6],
  [1787, -9],
  [1857, -42],
  [1947, 0],
  [finish, 0],
] as const

// Cache a smooth line and cant every half metre. Surface generation,
// rail collision and the illuminated borders all sample the exact same bend.
const leadIn = 96
const line = new Float32Array((finish + 2 * leadIn) * 2 + 1)
const bank = new Float32Array(line.length)
function tangent(i: number) {
  if (i === 0 || i === bends.length - 1) return 0
  const [a, x] = bends[i - 1],
    [b, y] = bends[i + 1]
  return (y - x) / (b - a)
}
for (let i = 1; i < bends.length; i++) {
  const [start, x] = bends[i - 1],
    [end, y] = bends[i]
  const span = end - start
  for (let d = start; d < end; d += 0.5) {
    const t = (d - start) / span
    line[(d + leadIn) * 2] =
      x + (y - x) * smooth(t) + span * t * (1 - t) * ((1 - t) * tangent(i - 1) - t * tangent(i))
  }
}
for (let i = 42; i < line.length - 42; i++) {
  const curvature = (line[i + 42] + line[i - 42] - 2 * line[i]) / (21 * 21)
  bank[i] = -0.34 * Math.tanh(51 * curvature)
}
function sample(values: Float32Array, d: number) {
  const k = (d + leadIn) * 2
  if (k < 0 || k >= values.length - 1) return 0
  const i = Math.floor(k)
  return values[i] + (values[i + 1] - values[i]) * (k - i)
}
export const raceLine = (d: number) => sample(line, d)
export const raceTangent = (d: number) => raceLine(d + 0.5) - raceLine(d - 0.5)
export const cant = (d: number) => sample(bank, d)

export function raceHeight(u: number, d: number) {
  const offset = clamp(u, -halfWidth, halfWidth)
  const edge = Math.max(0, Math.abs(offset) - 6)
  // The grade steepens under each straight. Wide rollers give the horizon
  // room to drop away as the rider approaches the next turn.
  let y = -raceGrade * d + 8.1 * Math.sin(d * 0.019) + 3.5 * Math.sin(d * 0.037)
  for (const lip of lips) {
    const t = d - lip
    if (t >= -30 && t < 18) y += t <= 0 ? 3.55 * (1 + t / 30) ** 2 : 3.55 * (1 - t / 18) ** 2
  }
  return y + offset * cant(d) + 0.052 * edge * edge
}
