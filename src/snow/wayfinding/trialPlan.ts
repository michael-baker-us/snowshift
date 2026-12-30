import type { Lane } from './routeKeys.ts'
import { start } from '../crown/clock.ts'
import { jumps } from '../crown/jumps.ts'
import {
  finish,
  gate,
  ground,
  high,
  lanes,
  spiral,
  sweep,
  traverse,
  windowArch,
  type Arch,
} from '../crown/layout.ts'
import { bypass, chute, directLine, gaps, gates, raceHeight } from '../prism/route.ts'
import { lipWidth } from '../terrain/takeoffs.ts'
import type { Prop } from '../types.ts'

export type TrialId = 'prism' | 'crown'

export type Kind = 'gate' | 'fork' | 'bend' | 'blade' | 'wand' | 'approach' | 'lip' | 'landing'
export interface Mark {
  kind: Kind
  lane: Lane
  x: number
  d: number
  y: number
  // Radians from downhill. In the spiral the rider even faces back uphill.
  heading: number
  side: number
  index: number
}

export const timing = { prism: gates, crown: [start, finish] }
export const takeoffs = { prism: gaps, crown: jumps }
export const gateRadius = 8.6
const plans = new Map<TrialId, Mark[]>()

// Survey against the playable surfaces, once for all five looks. No trigger
// volumes or collision objects. The signs describe choices, never require one.
export function trialPlan(id: TrialId) {
  const cached = plans.get(id)
  if (cached) return cached
  const marks: Mark[] = []
  const floor = id === 'prism' ? raceHeight : ground
  function mark(
    kind: Kind,
    lane: Lane,
    x: number,
    d: number,
    side: number,
    heading = 0,
    index = 0,
    roof?: Arch,
  ) {
    const y = roof ? high(roof, x, d) : floor(x, d)
    marks.push({ kind, lane, x, d, y, side, heading, index })
  }
  for (const [i, d] of timing[id].entries()) mark('gate', 'jump', 0, d, 0, 0, i)

  for (const [i, j] of takeoffs[id].entries()) {
    for (const side of [-1, 1]) {
      // A numbered approach, a pair of forked pennants and low
      // runout brushes. Never repeat takeoff flags on the receiving slope.
      mark('approach', 'jump', j.x + side * 6.6, j.lip - 39, side, 0, i)
      mark('lip', 'jump', j.x + side * lipWidth, j.lip, side, 0, i)
      mark('landing', 'jump', j.x + side * 6.9, j.lip + j.length + 9, side)
    }
  }
  // Read from the incoming tangent, especially where a route doubles
  // back. Arrows refer to travel direction, independent of the mounting side.
  function along(line: (d: number) => number, d: number) {
    return Math.atan2(line(d) - line(d - 14), 14)
  }
  if (id === 'prism') {
    // Put both choices in view while the three trails still share a
    // shoulder. These clearings precede the six different branch points.
    const forks = [54, 351, 701, 1017, 1371, 1698]
    for (const [i, gap] of gaps.entries()) {
      const { lip, length } = gap
      for (const side of [-1, 1]) {
        const line = (d: number) => bypass(d, side)
        const lane = side < 0 ? 'west' : 'east'
        const place = (kind: Kind, d: number) =>
          mark(kind, lane, line(d) + side * 5.3, d, side, along(line, d))
        const fork = forks[i]
        const shoulder = side * Math.max(side * line(fork), side * directLine(fork))
        mark('fork', lane, shoulder + side * 4.1, fork, side, along(line, fork))
        place('blade', lip - 87)
        place('wand', lip - 52)
        place('wand', lip - 18)
        place('blade', lip + 17)
        place('wand', lip + length + 4)
        const bend = lip + length + 43
        // At Icefall and the couloir the west ridge keeps running west
        // while only the east trail curls back towards the centre.
        place((line(bend + 34) - line(bend)) * side < -3 ? 'bend' : 'blade', bend)
        if (!gap.crossing || side !== Math.sign(chute(gap, lip + length) - gap.x))
          place('wand', lip + length + 68)
      }
      if (!gap.crossing) continue
      const line = (d: number) => chute(gap, d)
      const side = Math.sign(line(lip) - gap.x)
      // The turn-off sits on the inside of the incoming ridge. Follow
      // the creek floor, not the much higher rim on either side of it.
      mark('fork', 'chute', line(lip - 66) - side * 3.6, lip - 66, -side, along(line, lip - 66))
      for (const t of [-33, -6, length * 0.5, length + 6, length + 33]) {
        const d = lip + t
        for (const edge of [-1, 1])
          mark('wand', 'chute', line(d) + edge * 3.3, d, edge, along(line, d))
      }
    }
  } else {
    const top = (d: number) => lanes(d)[0]
    const low = (d: number) => lanes(d)[2]
    function bank(kind: Kind, d: number, side: number, roof?: Arch) {
      const width = roof ? roof.width - 3.2 : 5.7
      mark(kind, 'high', top(d) + side * width, d, side, along(top, d), 0, roof)
    }
    function gully(kind: Kind, d: number) {
      mark(kind, 'gully', low(d) + 5.4, d, 1, along(low, d))
    }
    // Crown Gate. Guide riders across the high deck and through the two
    // tunnel mouths on their own floors. Keep the bowl at 420 m open.
    for (const d of [32, 433, 1254]) {
      const lines = lanes(d)
      mark('fork', 'high', Math.min(...lines) - 4.15, d, -1)
      mark('fork', 'gully', Math.max(...lines) + 4.15, d, 1)
    }
    bank('blade', 82, -1)
    bank('bend', 122, -1)
    for (const d of [151, 185, 219, 253, 286]) {
      bank(d === 151 || d === 219 || d === 286 ? 'blade' : 'wand', d, -1, gate)
      bank('wand', d, 1, gate)
    }
    bank('bend', 321, 1)
    bank('blade', 358, 1)
    for (const d of [78, 134, 195, 251, 309, 364])
      gully(d === 195 || d === 309 ? 'wand' : 'blade', d)

    // Switchyard. Mark the crossover, then pick up the high trail again
    // on the right before it sweeps left above the tunnel.
    bank('blade', 491, -1)
    bank('bend', 568, -1)
    bank('wand', 597, -1)
    for (const d of [499, 558, 602, 697, 756, 829, 905, 978, 1046]) gully('blade', d)
    for (const d of [577, 606]) mark('wand', 'chute', traverse(d) - 4, d, -1, along(traverse, d))
    bank('blade', 691, 1)
    bank('bend', 724, 1)
    for (const d of [744, 783, 821, 857, 887]) {
      bank('wand', d, -1, windowArch)
      bank(d === 744 || d === 821 || d === 887 ? 'blade' : 'wand', d, 1, windowArch)
    }
    // Crown Spiral. The last third of the turn faces the start line.
    for (const d of [932, 998, 1061]) bank('blade', d, -1)
    bank('bend', 1112, -1)
    for (const x of [-50, -27, -2, 23, 48]) {
      const heading = Math.atan2(90, 60 - x)
      for (const side of [-1, 1])
        mark(
          side < 0 && (x === -50 || x === -2 || x === 48) ? 'blade' : 'wand',
          'high',
          x,
          sweep(x) - side * 9,
          side,
          heading,
          0,
          spiral,
        )
    }
    for (let i = 0; i < 11; i++) {
      const theta = 0.11 + i * 0.34
      mark(
        i % 2 ? 'blade' : 'bend',
        'high',
        60 + 69 * Math.sin(theta),
        1160 + 69 * Math.cos(theta),
        -1,
        theta + Math.PI / 2 - 0.2,
      )
    }
    for (const d of [1326, 1392, 1459, 1515, 1576, 1640]) {
      const kind = d === 1640 ? 'bend' : d === 1392 || d === 1515 ? 'wand' : 'blade'
      bank(kind, d, -1)
      gully(kind, d)
    }
  }
  marks.sort((a, b) => a.d - b.d)
  plans.set(id, marks)
  return marks
}

// Reserve small planting pockets around the signs in this tile, including
// the neighbouring tile's boundary. Preserve the seeded forest elsewhere.
export function clearSigns(id: TrialId, props: Prop[], from: number, length: number) {
  const local = trialPlan(id).filter((m) => m.d >= from - 9 && m.d <= from + length + 17)
  return props.filter((p) => {
    const radius = p.type === 'Rock' ? p.rock!.width : p.scale * (p.type === 'Spruce' ? 1.45 : 0.65)
    for (const m of local) {
      if (Math.abs(m.d - p.d) > (m.kind === 'fork' ? 16 : radius + 5) || p.y + 9 * p.scale < m.y)
        continue
      if (
        m.kind === 'fork' &&
        p.d < m.d &&
        p.type === 'Spruce' &&
        Math.abs(p.x - m.x + m.side * (m.d - p.d) * 0.16) < radius + 2.02
      )
        return false
      const dx = m.kind === 'gate' ? Math.abs(p.x) - gateRadius : p.x - m.x
      const margin =
        m.kind === 'gate' ? 3.8 : m.kind === 'fork' ? 2.6 : m.kind === 'wand' ? 0.42 : 1.32
      if (dx * dx + (m.d - p.d) ** 2 < (radius + margin) ** 2) return false
    }
    return true
  })
}
