import { smooth, unit } from '../shared/math.ts'

// Coordinates travel with the swell. x runs from the crest (left) to the
// beach (right), d measures distance down the line, in metres. The break
// peels along the reef, alternating open shoulders and hollow sections.
const { sin, cos } = Math
export const line = (d: number) => 1.15 * sin(d * 0.038) + 0.48 * sin(d * 0.083)
export const size = (d: number) => 5.5 + 0.8 * cos(d * 0.043) + 0.48 * sin(d * 0.122)
export const hollow = (d: number) =>
  smooth(0.38 + 0.57 * sin(0.086 * d - 1.035) + 0.18 * cos(d * 0.036))
export const crest = -7.6

// A steep shoulder easing into the trough. Both contact and the visible
// surface sample this profile. Keep the small wind ripples in the shader.
export function profile(u: number, d: number, rise: number) {
  const t = unit((1.4 - u) / (1.4 - crest))
  const back = smooth((crest - u) / 16)
  const reef = rise * t * t * (1.22 - 0.22 * t) * (1 - 0.94 * back)
  const chop =
    0.095 * sin(0.46 * d + u * 0.61) +
    0.075 * cos(d * 0.73 - u * 0.96) +
    0.18 * sin(u * 0.38 - 0.11 * d)
  return (
    reef +
    chop * (0.24 + 0.76 * smooth((u + 3) / 8)) +
    smooth((u - 1) / 12) * (0.48 * sin(u * 0.22 + d * 0.152) + 0.13 * cos(0.38 * d - 0.52 * u))
  )
}
export function surface(x: number, d: number) {
  return profile(x - line(d), d, size(d))
}
export function slopeX(x: number, d: number) {
  return (surface(x + 0.16, d) - surface(x - 0.16, d)) / 0.32
}
export function slopeD(x: number, d: number) {
  return (surface(x, d + 0.32) - surface(x, d - 0.32)) / 0.64
}
