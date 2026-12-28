import * as T from 'three/webgpu'
import { fade } from './visibility.js'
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

export function lift(put, index, time, wind, weight = 1) {
  const d = index * length + 49
  const a = center(d)
  const y = height(a, d) + 11.9
  for (const side of [-1, 1]) {
    const x = side * span * 0.5
    put('Tower', a + x, y + cableY(x), d, 0, 1, 1, 1, 0, 0, weight)
    put('Cable', a, y, d + side * 2, 0, 1, 1, 1, 0, 0, weight)
    const offset = (time * 3.22 + index * 4.1 + (side > 0 ? 8 : 19)) % 34
    for (let i = -2; i < 2; i++) {
      const u = (offset + i * 34) * side
      const gust = typeof wind === 'number' ? wind : wind.at(a + u, d + side * 2, 10)
      const sway = 0.006 * Math.sin(time * 2.57 + u * 0.041) + gust * 0.0036
      const angle = 0.004 * Math.cos(u * 0.19 + time) + gust * 0.0016
      const cabin = (name) =>
        put(
          name,
          a + u,
          y + cableY(u),
          d + side * 2,
          side < 0 ? Math.PI : 0,
          1,
          1,
          1,
          sway * side,
          angle * side,
          weight * fade(Math.abs(u), 54, 68),
        )
      cabin('Lift')
      cabin('Glazing')
      if (side > 0) cabin('Basket')
    }
  }
}
