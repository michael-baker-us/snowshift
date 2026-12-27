import * as T from 'three/webgpu'
import { center, height, length } from './pass.js'

// Towers at ±19 m. A parabolic span meets each sheave at the anchor
// height. The hangers follow exactly the same curve as the cable mesh.
const span = 38
export function cableY(x) {
  const u = x / span + 0.5
  const t = u - Math.floor(u)
  return x * 0.086 - 2.08 * t * (1 - t)
}

export function cableGeometry() {
  const points = []
  for (let i = -76; i <= 76; i++) points.push(new T.Vector3(i, cableY(i), 0))
  return new T.TubeGeometry(new T.CatmullRomCurve3(points), 152, 0.034, 6, false)
}

export function lift(put, index, time, wind) {
  const d = index * length + 49
  const a = center(d)
  const y = height(a, d) + 11.9
  for (const side of [-1, 1]) {
    const x = side * span * 0.5
    put('Tower', a + x, y + cableY(x), d, 0, 1)
    put('Cable', a, y, d + side * 2, 0, 1)
    const offset = (time * 3.22 + index * 4.1 + (side > 0 ? 8 : 19)) % 34
    for (let i = -2; i < 2; i++) {
      const u = (offset + i * 34) * side
      const sway = 0.014 * Math.sin(time * 2.57 + u * 0.041) + wind * 0.0017
      put(
        'Lift',
        a + u,
        y + cableY(u),
        d + side * 2,
        side < 0 ? Math.PI : 0,
        1,
        1,
        1,
        sway * side,
        0.009 * Math.cos(u * 0.19 + time),
      )
    }
  }
}
