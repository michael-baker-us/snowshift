import { random, sq } from '../shared/math.ts'
import type { Prop, PropKind } from './types.ts'
import { gates, slalom } from './race.ts'
import { lake } from './glacier.ts'
import { inAvalanche, inGlacier, galleries, inPark, parkLength, towers } from './park.ts'
import { center, height, trailDistance } from './terrain.ts'
import { growForest } from './scenery/woodland.ts'

// Heights measured from the buried origins of the three Blender variants.
// Flatten large outcrops beside the trail and share the cap with collision.
const rockTops = [1.13, 1.73, 0.93]
export function rockShape(x: number, d: number, scale: number, bank: number) {
  const variant = Math.abs(Math.floor(x * 93 + d * 31)) % 3
  const width = scale * (bank < 14 ? [0.83, 0.81, 0.88][variant] : 1)
  const rise = scale * (0.91 + Math.sin(x * 5.8 + d) * 0.12)
  const top = Math.min(rise * rockTops[variant], bank > 9.5 && bank < 14 ? 1.45 : Infinity)
  return { variant, width, rise: top / rockTops[variant], top }
}

export function solidRadius(p: Prop) {
  if (p.type === 'Rock') return 0.93 * (p.rock?.width ?? p.scale)
  return (p.type === 'Lodge' ? 3.9 : p.type === 'Birch' ? 0.21 : 0.34) * p.scale
}

export const length = parkLength
export const pisteColumns = 201
export const pisteOffsets = Array.from({ length: pisteColumns }, (_, i) => {
  const signed = i - (pisteColumns - 1) / 2
  const a = Math.abs(signed)
  return Math.sign(signed) * (0.4 * a + Math.max(0, a - 28) * 1.45 + Math.max(0, a - 90) * 2)
})
export const liftOffset = 49
export function section(index: number) {
  const rand = random(92573 + index * 829)
  const base = index * length,
    props: Prop[] = []
  function add(type: PropKind, u: number, t: number, scale = 1, yaw = 0) {
    const d = base + t,
      x = center(d) + u
    const p: Prop = { type, x, d, y: height(x, d), scale, yaw }
    if (type === 'Rock') p.rock = rockShape(x, d, scale, Math.abs(u))
    props.push(p)
    return p
  }
  if (inPark) {
    const stands = galleries(index)
    // Keep the entire landing and both bypass lanes clear.
    for (const side of [-1, 1]) {
      if (index % 3 === 1 && side === 1) add('Lodge', 21, 51, 1.1, -0.56)
      for (let i = 0; i < 37; i++) {
        const t = rand() * length
        const bank = side * (16.5 + rand() * 22)
        if (stands.some((stand) => Math.abs(stand.x - bank) < 5 && Math.abs(stand.d - t) < 9)) continue
        if (towers.some((p) => Math.abs(p.d - t) < 3.6 && Math.abs(p.x - bank) < 3.9)) continue
        if (props.some((p) => sq(p.x - bank) + sq(p.d - base - t) < (p.type === 'Lodge' ? 49 : 12)))
          continue
        add(i % 9 ? 'Spruce' : 'Rock', bank, t, 0.68 + rand() * 0.93, rand() * 6)
      }
    }
    return growForest(props, center, random(747 + index * 5527))
  }
  if (inGlacier) {
    for (const side of [-1, 1]) {
      for (let t = 8; t < length; t += 18) add('Flag', side * 6.8, t, 1, side === 1 ? Math.PI : 0)
      if (index % 5 === 0 && side === 1) add('Lodge', 15, 36, 1, -0.6)
      for (let k = 0; k < 64; k++) {
        const t = rand() * length,
          u = side * (11 + rand() * 47 + lake(base + t) * 31)
        if (
          props.some(
            (p) => sq(p.d - base - t) + sq(p.x - center(base + t) - u) < (p.type === 'Lodge' ? 60 : 14),
          )
        )
          continue
        add(k % 5 ? 'Spruce' : 'Rock', u, t, 0.7 + rand() * (k % 5 ? 1 : 3), rand() * 6)
      }
    }
    return growForest(props, center, random(index * 997 + 392))
  }
  if (index === 0) {
    add('Lodge', 12, 26, 1.04, -0.48)
    add('Spruce', -9.7, 7, 1.27)
    add('Spruce', 10.8, 8, 1.15)
    add('Spruce', -8.8, 21, 0.85)
    // Two low crowns within steering reach on the opening traverse.
    add('Spruce', 3.95, 27, 0.86)
    if (slalom) {
      // Put the start marshal's chalet outside the first slalom traverse.
      // Insert before forest growth so the course clears its full footprint.
      add('Lodge', -9.53, 43, 0.604, -0.088)
      add('Spruce', -13.53, 57, 1.95)
      add('Spruce', -5.36 - center(35), 35, 0.297)
      add('Spruce', -6.93 - center(30.8), 30.8, 0.85)
      add('Spruce', -5.46 - center(60), 60, 1.143)
    } else add('Spruce', -7.45, 34, 0.94)
    add('Rock', -6.8, 18, 1.53)
    add('Rock', -5.4, 19, 0.69)
    add('Rock', 8.4, 12, 1.19)
    add('Fence', 4.7, 40, 1, -0.15)
    add('Rock', -2.6, 53, 1.5)
  } else if (index > 0) {
    if (index % 3 !== 1) {
      const side = index % 2 === 0 ? -1 : 1
      add('Lodge', side * 12, 32, 0.9 + rand() * 0.32, -side * 0.48)
    }
    for (let t = 9; t < 68; t += 16 + rand() * 7) {
      const u = (rand() - 0.5) * 15
      const type = rand()
      if (type < 0.32) add('Fence', u, t, 1, rand() * 0.6 - 0.3)
      else if (type < 0.62) add('Spruce', u, t, 0.61 + rand() * 0.34)
      else {
        add('Rock', u, t, 1.1 + rand() * 0.87, rand() * 6)
        add('Rock', u + 1.2, t + 0.45, 0.8, rand() * 6)
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      // Frame the launch line on a narrow phone display. Further down the
      // mountain the gates mark the outer banks of the full-width route.
      const entry = index === 0 && i === 0
      const t = entry ? 9.6 : i * 24 + (index === 0 ? 7 : 5)
      const u = entry ? side * 3.31 - center(t) : side * 8.25
      add('Flag', u, t, 1, side === 1 ? Math.PI : 0)
    }
    for (let i = 0; i < 47; i++) {
      const t = rand() * length,
        u = side * (9.6 + rand() ** 1.35 * 26)
      if (index === 0 && t < 9) continue
      const x = center(t + base) + u
      if (props.some((p) => sq(p.x - x) + sq(p.d - t - base) < (p.type === 'Lodge' ? 47 : 10))) continue
      add(i % 7 ? 'Spruce' : 'Rock', u, t, 0.6 + rand() * (i % 7 ? 0.94 : 2.6), rand() * 6)
    }
  }
  // Cluster trees on spurs, leaving continuous paths across the bowls.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 68; i++) {
      const t = rand() * length,
        u = side * (34 + rand() * 81)
      if (trailDistance(u, t + base) < 7 || Math.sin(u * 0.13 + t * 0.07 + index * 5) + rand() < 0.1)
        continue
      add(i % 5 ? 'Spruce' : 'Rock', u, t, 0.8 + rand() * (i % 5 ? 1 : 3.7), rand() * 6)
    }
  }
  // Include trees on the piste as well as the embankments under both lanes.
  if (index % 3 === 0) {
    for (const p of props) {
      if (p.type === 'Spruce' && Math.abs(p.d - base - liftOffset) < 5.5)
        p.scale = Math.min(0.39, p.scale * 0.25)
    }
  }
  // Leave a snowmobile-width gap between large forest obstacles.
  // A pair of overlapping collision circles can otherwise trap a rider.
  const trees = growForest(props, center, random(71291 + index * 1777))
  const spaced: Prop[] = []
  for (const p of trees) {
    if (
      Math.abs(p.x - center(p.d)) > 9.5 &&
      p.type !== 'Lodge' &&
      spaced.some(
        (q) =>
          q.type !== 'Fence' &&
          q.type !== 'Flag' &&
          Math.abs(p.d - q.d) < 10 &&
          sq(p.d - q.d) + sq(p.x - q.x) < sq(solidRadius(p) + solidRadius(q) + 1.55),
      )
    )
      continue
    spaced.push(p)
  }
  if (inAvalanche) {
    // Leave room to slalom between the moving ice and the alternating spurs.
    return spaced.filter((p) => {
      if (p.type === 'Flag') return true
      const side = p.x - center(p.d)
      const bank = 9.6 + Math.sign(side) * 1.9 * Math.sin(p.d * 0.045)
      return Math.abs(side) > bank + solidRadius(p)
    })
  }
  if (!gates.length) return spaced
  // A race crew clears the entire route between markers, including
  // diagonal approaches to the wide backcountry checkpoints.
  return spaced.filter((p) => {
    if (p.type === 'Flag') return false
    const j = gates.findIndex((g) => g.d >= p.d)
    if (j < 0) return true
    const b = gates[j],
      a = gates[j - 1] ?? { x: 0, d: 0 }
    const x = a.x + ((b.x - a.x) * (p.d - a.d)) / (b.d - a.d)
    return Math.abs(p.x - x) > b.width + 5 + solidRadius(p)
  })
}
