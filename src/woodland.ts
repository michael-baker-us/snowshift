import type { Prop } from './types.ts'
// Neighbours share growing conditions, but not a single shape or age.
// Evaluate in world coordinates so stands cross the 72 m streaming seams.
const { sin, cos, abs } = Math
const unit = (v: number) => Math.max(0, Math.min(1, v))

export function treeForm(x: number, d: number, rand: () => number) {
  const cold = 0.5 + 0.28 * cos(0.078 * d + 0.17 * x) + 0.22 * sin(0.34 * x - 0.16 * d)
  const frost = unit(cold + 0.66 * (rand() - 0.5))
  const column = frost > 0.69 ? 0 : rand() < 0.56 ? 1 : 2
  const habit = sin(x * 0.21 + d * 0.113) + 1.45 * (rand() - 0.5)
  const narrow = habit > 0.47
  const broad = habit < -0.43
  return {
    column,
    frost,
    width: (narrow ? 0.57 : broad ? 1.08 : 0.81) + rand() * 0.24,
    // Height of the lowest live limbs, change in taper, and branch phase.
    skirt: (broad ? 0.045 : narrow ? 0.125 : 0.071) + rand() ** 2 * (narrow ? 0.19 : 0.089),
    taper: (broad ? -0.32 : narrow ? 0.27 : -0.09) + rand() * 0.19,
    phase: rand() * 6.283,
    lean: (rand() - 0.5) * 0.105 + 0.023 * sin(d * 0.26),
    yaw: (rand() - 0.5) * 1.08,
  }
}

export function growForest(items: Prop[], center: (d: number) => number, rand: () => number) {
  return items.filter((p) => {
    if (p.type !== 'Spruce') return true
    const { x, d } = p
    const bank = abs(x - center(d))
    // Thin the outer forest into glades and thickets. Preserve every
    // obstacle in steering range and the low growth under the cables.
    const clearing = sin(0.113 * d + 0.14 * x) + 0.64 * cos(0.22 * x - 0.078 * d)
    if (bank > 13 && clearing > 0.78 + rand() * 0.74) return false
    if (bank > 9.5 && p.scale > 0.42) {
      const grove = cos(0.18 * x + 0.098 * d) + 0.51 * sin(0.38 * x - 0.21 * d)
      if (grove > 0.91 + rand() * 0.38 || rand() < 0.045) {
        p.type = 'Birch'
        p.scale = 0.68 + rand() * 0.58
        return true
      }
      if (rand() < 0.084) {
        p.type = 'Snag'
        p.scale = 0.57 + rand() * 0.84
        return true
      }
      if (bank > 13) p.scale *= 0.87 - 0.19 * clearing + 0.21 * rand()
    }
    p.form = treeForm(x, d, rand)
    // Keep low branches within brushing reach along the playable line.
    if (bank < 9.5) {
      p.form.width = 0.91 + 0.16 * rand()
      p.form.skirt = Math.min(p.form.skirt, 0.115)
    }
    return true
  })
}
