import { random } from '../../shared/math.ts'
import { Surface, type outcrop, type Relief } from '../scenery/crags.ts'
import type { Column } from './basalt.ts'
import { ground } from './layout.ts'

import { columns } from './basalt.ts'
import { rockTops } from '../terrain/course.ts'

// Use the same baked stone variants, material and instance buffers as
// the rest of the mountain. Bury the downhill edge of each buttress.
export function buttresses() {
  return columns
    .filter((c) => !c[6])
    .map(([x, y, d, r, h, lean], i) => {
      const top = y + h,
        centre = x + lean * 0.42
      const bed = Math.min(ground(centre, d) - r * 0.4, top - r * 0.58)
      const variant = i % 3
      return {
        name: 'Rock' + variant,
        x: centre,
        y: bed,
        d,
        yaw: i * 2.4,
        width: r * 1.1,
        rise: (top - bed) / rockTops[variant],
        h: top - bed,
      }
    })
}

// The narrower ice columns merge into a frozen cascade.
export function iceFall(
  body: ReturnType<typeof outcrop>,
  style: Relief['style'],
  [x, y, d, r, h, lean]: Column,
) {
  const { sin, cos, PI, min } = Math
  const soft = style === 'miniature'
  const poly = style === 'poly'
  const count = poly ? 7 : 10
  const rand = random(Math.floor(275 * x + 973 * d))
  const start = rand() * 2 * PI
  const joint = Array.from({ length: count }, (_, j) => {
    const a = start + (2 * PI * j) / count
    const u = cos(a),
      v = sin(a)
    const summit =
      (sin(3 * a) * 0.23 + cos(2 * a) * 0.34 + rand() * 0.29 - 0.13) * min(h * 0.2, r * 1.1)
    const rough = soft ? 0.36 : 1
    return {
      u,
      v,
      summit,
      scale: 1 + rough * (0.16 * cos(4 * a) + 0.19 * (rand() - 0.5)),
      shade: 0.68 + rand() * 0.56,
      burial: min(-1, ground(x + u * r, d + v * r) - y - 4),
    }
  })
  const thick = min(2, r * 0.21, h * 0.052) * (soft ? 1.6 : 1)
  const row = body.strip(true)
  function ring(t: number, w: number, kind: Surface, light = 1, lift = 0) {
    row(
      joint.map(({ u, v, scale, summit, shade, burial }, j) => {
        const weathered = (soft ? 0.035 : 0.086) * sin(j * 2.34 + t * 18 + start)
        const k = w * r * (scale + weathered)
        const elevation =
          y + t * h + summit * t * min(1, 2 * w) + thick * lift + (t === 0 ? burial : 0)
        return body.vertex(
          [x + lean * t + u * k, elevation, d + v * k],
          kind,
          light * (kind === Surface.Snow ? 1 : shade),
        )
      }),
    )
  }
  ring(0, 1.17, Surface.Ice, 0.53)
  ring(0.29, 1.05, Surface.Ice, 0.91)
  ring(0.77, 0.87, Surface.Ice, 1.24)
  ring(0.94, 0.77, Surface.Frost)
  ring(1, 0.665, Surface.Rime, 0.8, -1.3)
  ring(1, 0.696, Surface.Snow, 1, -0.55)
  ring(1, 0.655, Surface.Snow, 1, 0.13)
  ring(1, 0.45, Surface.Snow, 1, 0.65)
  ring(1, 0, Surface.Snow, 1, 1)
}
