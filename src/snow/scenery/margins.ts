import { mountainLimit } from '../terrain/trails.ts'
import type { Prop } from '../types.ts'
import { mountain, inPark, inPrism } from '../terrain/park.ts'
import { treeForm } from '../terrain/woodland.ts'
import { length, liftOffset } from '../terrain/course.ts'
import { height, center } from '../terrain/heightfield.ts'
import { random } from '../../shared/math.ts'

export function hasCanopy(p: Prop): p is Prop & Canopy {
  return p.form !== undefined
}
export interface Canopy {
  x: number
  y: number
  d: number
  scale: number
  form: ReturnType<typeof treeForm>
}

// Generate the ridge trees and young growth once per streamed section.
export function forestMargins(i: number, items: Prop[]) {
  const rand = random(510491 + i * 37)
  const margins: (Canopy & { ridge: boolean })[] = []
  if (inPrism) return margins
  function extra(x: number, d: number, scale: number, ridge: boolean) {
    margins.push({
      x,
      d,
      scale,
      ridge,
      y: height(x, d) + (ridge ? -0.67 : 0.038),
      form: treeForm(x, d, rand),
    })
  }
  for (const side of [-1, 1]) {
    for (let t = rand() * 7; t < length; t += 3 + rand() * 7) {
      if (i % 3 === 0 && Math.abs(t - liftOffset) < 6) continue
      const d = i * length + t
      extra(
        center(d) + side * ((mountain ? mountainLimit + 1 : inPark ? 34 : 116) + rand() * 9),
        d,
        0.51 + rand() * 1.03,
        true,
      )
    }
  }
  for (const p of items) {
    if (!['Rock', 'Spruce', 'Birch'].includes(p.type) || Math.abs(p.x - center(p.d)) < 14) continue
    const count = Math.floor(3.6 * rand() ** 2)
    for (let k = 0; k < count; k++) {
      const a = 2.4 * k + p.yaw
      const x = p.x + Math.sin(a) * (1.4 + rand() * 1.36)
      const d = p.d + Math.cos(a) * 1.94
      if (Math.abs(x - center(d)) > 13.3) extra(x, d, 0.085 + rand() * 0.28, false)
    }
  }
  return margins
}
