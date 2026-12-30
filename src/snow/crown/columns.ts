import { ground } from './layout.ts'
import { columns } from './basalt.ts'
import { rockTops } from '../terrain/course.ts'

// Use the same baked stone variants, material and instance buffers as
// the rest of the mountain. Bury the downhill edge of each buttress.
export function buttresses() {
  return columns.map(([x, y, d, r, h, lean], i) => {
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
