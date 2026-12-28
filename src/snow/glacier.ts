import { mix, smooth, sq } from '../shared/math.ts'

// Survey stations (downtrack, lateral offset, elevation). Straight valley
// floors separate the switchbacks. Repeat past the finish for free riding.
const stations = [
  [0, 0, 0],
  [125, 0, -11],
  [250, 52, -26],
  [345, 13, -34],
  [470, -34, -12],
  [635, -34, 9],
  [720, 10, 14],
  [815, -32, 4],
  [925, 19, -17],
  [1130, 19, -17],
  [1240, -26, -25],
  [1350, 28, -13],
  [1460, -8, 6],
  [1580, -8, 6],
  [1690, 39, -8],
  [1800, 0, 0],
  [1940, -56, 15],
  [2070, 5, 28],
  [2200, 67, 32],
  [2360, 67, 44],
  [2470, 2, 39],
  [2580, 53, 20],
  [2710, -15, 1],
  [2840, -47, -13],
  [3020, -47, -13],
  [3190, 31, -22],
  [3310, -9, -24],
  [3440, -43, -10],
  [3600, 0, 0],
  [3790, 0, 13],
  [3880, -32, 22],
  [4010, 31, 21],
  [4170, -39, -4],
  [4340, -39, -4],
  [4470, 10, -15],
  [4610, 62, -38],
  [4720, 9, -26],
  [4820, -39, -14],
  [4960, 18, 8],
  [5100, -52, 20],
  [5250, 0, 7],
  [5400, 0, 0],
]
function survey(d: number, axis: number) {
  const t = ((d % 5400) + 5400) % 5400
  let lo = 0,
    i = stations.length - 1
  while (i - lo > 1) {
    const m = (lo + i) >> 1
    if (stations[m][0] < t) lo = m
    else i = m
  }
  const a = stations[i - 1],
    b = stations[i]
  return mix(a[axis], b[axis], smooth((t - a[0]) / (b[0] - a[0])))
}
export const road = (d: number) => survey(d, 1)
export function lake(d: number) {
  const t = ((d % 5400) + 5400) % 5400
  return (
    smooth((t - 925) / 22) * smooth((1130 - t) / 22) +
    smooth((t - 2840) / 22) * smooth((3020 - t) / 22) +
    smooth((t - 4170) / 22) * smooth((4340 - t) / 22)
  )
}
export function roadHeight(u: number, d: number) {
  const a = Math.abs(u)
  const bank = Math.max(0, a - 6)
  const wall = Math.max(0, a - 35)
  const ridge = 1 - Math.exp(-wall * 0.012)
  return (
    survey(d, 2) +
    (1 - lake(d)) *
      (0.075 * Math.sin(d * 0.41) +
        0.31 * Math.sin(d * 0.064) +
        (sq(bank) / (9 + bank)) *
          (0.37 + 0.15 * Math.sin(d * 0.04 + u * 0.076)) *
          Math.exp(-bank * 0.013)) +
    ridge * (15 + 8 * Math.sin(0.068 * d + 0.016 * u) + 5 * Math.cos(0.024 * d + u * 0.065)) +
    Math.max(0, a - 105) * 0.33
  )
}
