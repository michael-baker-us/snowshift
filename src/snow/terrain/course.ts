import { landmarks, trailIslands, scree } from './landmarks.ts'
import { deck, crownIce } from '../crown/layout.ts'
import { nearby } from '../crown/basalt.ts'
import { crossing, routeDistance, gates } from '../prism/route.ts'
import { mountainLimit, trailGap } from './trails.ts'
import { random, sq } from '../../shared/math.ts'
import type { Prop, PropKind } from '../types.ts'
import { mountain, galleries, inPark, inPrism, parkLength, towers, underBoard } from './park.ts'
import { center, height, trailDistance } from './heightfield.ts'
import { growForest } from './woodland.ts'

// Heights measured from the buried origins of the three Blender variants.
// Flatten large outcrops beside the trail and share the cap with collision.
export const rockTops = [1.13, 1.73, 0.93]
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
export const pisteColumns = 229
export const pisteOffsets = Array.from({ length: pisteColumns }, (_, i) => {
  const signed = i - (pisteColumns - 1) / 2
  const a = Math.abs(signed)
  return Math.sign(signed) * (0.4 * a + Math.max(0, a - 28) * 1.45 + Math.max(0, a - 44) * 1.04)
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
  if (mountain === 'crown') {
    for (let i = 0; i < 76; i++) {
      const x = (rand() - 0.5) * 225,
        t = length * rand()
      const gap = trailGap('crown', x, base + t)
      if ((base + t > 990 && base + t < 1340) || gap < 16 || Math.abs(x) < 58) continue
      add(rand() < 0.32 ? 'Rock' : 'Spruce', x, t, 1 + rand() * 1.55, rand() * 6.28)
    }
    // Islands of timber break up the bare benches. Reserve both floors,
    // the middle-to-gully drop and the full approach to the spiral.
    const grove = random(73443 + index * 23)
    for (let i = 0; i < 81; i++) {
      const t = grove() * length,
        d = base + t
      const x = (grove() - 0.5) * 126
      if ((d > 977 && d < 1338) || Math.abs(x) < 12 || trailGap('crown', x, d) < 12.8) continue
      if (d > 865 && d < 1035 && Math.abs(x) < 22) continue
      if ((x > 0 && x < 40 && d < 350 && d > 55) || crownIce(x, d) > 0.36) continue
      if (deck(x, d) || deck(x - 4, d) || deck(x + 4, d)) continue
      if (Math.abs(height(x + 1, d) - height(x - 1, d)) > 1.34) continue
      if (nearby(d)?.some(([cx, , cd, r]) => sq(cx - x) + sq(cd - d) < sq(r + 2))) continue
      const scale = 0.58 + grove() ** 1.4 * 1.18
      if (props.some((p) => sq(p.x - x) + sq(p.d - d) < sq(2.7 + scale + solidRadius(p)))) continue
      add('Spruce', x, t, scale, grove() * 6.28)
    }
    landmarks(true, base, length, add)
    trailIslands(true, base, length, props, add)
    scree(true, base, length, add)
    return growForest(props, center, random(412 + index))
  }
  if (inPrism) {
    // Broken ribs of granite divide the packed trails. Clear all three
    // lines through the approaches and keep the lower chutes rideable.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 94; i++) {
        const t = rand() * (length - 4) + 2
        const d = base + t
        const gap = crossing(d)
        const x = side * (3 + 174 * rand() ** 1.76)
        const flank = Math.abs(x) > 48
        const rock = rand() < (flank ? 0.37 : 0.56)
        const scale = rock ? 1.2 + rand() * (flank ? 5.8 : 2.3) : 0.7 + rand() * 1.23
        if (Math.abs(x) < 14 && gates.some((g) => Math.abs(d - g) < 24)) continue
        if (d > gap.lip - 75 && d < gap.lip + gap.length + 75 && Math.abs(x - gap.x) < 17) continue
        if (routeDistance(x, d) < (rock ? 6 + scale : 7.8)) continue
        if (props.some((p) => sq(p.x - x) + sq(p.d - d) < sq(scale + solidRadius(p) + 0.8)))
          continue
        const prop = add(rock ? 'Rock' : 'Spruce', x, t, scale, rand() * 6.28)
        if (prop.rock && flank) {
          const spire = 1.35 + rand() * 1.6
          prop.rock.top *= spire
          prop.rock.rise *= spire
        }
      }
    }
    landmarks(false, base, length, add)
    trailIslands(false, base, length, props, add)
    scree(false, base, length, add)
    return growForest(props, center, random(924 + index * 611))
  }
  if (inPark) {
    const stands = galleries(index)
    // Keep the entire landing and both bypass lanes clear.
    for (const side of [-1, 1]) {
      if (index % 3 === 1 && side === 1) add('Lodge', 21, 51, 1.1, -0.56)
      for (let i = 0; i < 37; i++) {
        const t = rand() * length
        const bank = side * (16.5 + rand() * 22)
        if (underBoard(bank, base + t)) continue
        if (stands.some((stand) => Math.abs(stand.x - bank) < 5 && Math.abs(stand.d - t) < 9))
          continue
        if (towers.some((p) => Math.abs(p.d - t) < 3.6 && Math.abs(p.x - bank) < 3.9)) continue
        if (props.some((p) => sq(p.x - bank) + sq(p.d - base - t) < (p.type === 'Lodge' ? 49 : 12)))
          continue
        add(i % 9 ? 'Spruce' : 'Rock', bank, t, 0.68 + rand() * 0.93, rand() * 6)
      }
    }
    return growForest(props, center, random(747 + index * 5527))
  }
  if (mountain && mountain !== 'pass') {
    const night = mountain === 'aurora'
    const canyon = mountain === 'cinder'
    const density = night ? 118 : canyon ? 68 : 36
    if (canyon) {
      for (const sign of [-1, 1]) {
        for (const t of [18, 41, 62]) {
          const u = sign * (14 + rand() * 5)
          if (trailGap('cinder', u, base + t) < 13.5) continue
          const tower = add('Rock', u, t, 3.4 + rand() * 1.6, rand() * 6)
          tower.rock!.rise *= 2.2
          tower.rock!.top *= 2.2
        }
      }
    }
    const side = index % 2 ? -1 : 1
    if (night) {
      // Every village follows the trail as it fans out.
      for (const sign of [-side, side]) {
        const t = sign === side ? 33 : 12
        for (let u = 10.5; u < 82; u += 4) {
          if (trailGap(mountain, sign * u, base + t) < 10.3) continue
          add('Lodge', sign * u, t, sign === side ? 1.08 : 0.75, -sign * 0.52)
          break
        }
      }
    }
    for (const sign of [-1, 1]) {
      for (let k = 0; k < density; k++) {
        const t = rand() * (length - 6) + 3
        const d = base + t
        const u = sign * (8 + 199 * rand() ** 1.65)
        const gap = trailGap(mountain, u, d)
        const rock = rand() < (canyon ? 0.69 : night ? 0.09 : 0.55)
        const tower = canyon && rock && gap > 14 && rand() < 0.45
        const scale = tower
          ? 2.8 + rand() * 3.1
          : rock
            ? 0.8 + rand() * 2.5
            : (night ? 0.86 : 0.43) + rand() * 0.86
        if (gap < (night ? 9.3 : canyon ? 8.3 : 11) + (rock ? scale : 0)) continue
        const x = center(d) + u
        const radius = rock ? scale : 1.48
        if (
          props.some(
            (p) =>
              Math.abs(p.d - d) < 13 &&
              sq(p.d - d) + sq(p.x - x) < sq(radius + solidRadius(p) + 1.2),
          )
        )
          continue
        const prop = add(rock ? 'Rock' : 'Spruce', u, t, scale, rand() * 6.28)
        if (prop.rock && tower) {
          const stretch = 1.9 + rand() * 1.6
          prop.rock.rise *= stretch
          prop.rock.top *= stretch
        }
      }
    }
    return growForest(props, center, random(416 + index * 5519))
  }
  if (index === 0) {
    add('Lodge', 12, 26, 1.04, -0.48)
    add('Spruce', -9.7, 7, 1.27)
    add('Spruce', 10.8, 8, 1.15)
    add('Spruce', -8.8, 21, 0.85)
    // Two low crowns within steering reach on the opening traverse.
    add('Spruce', 3.95, 27, 0.86)
    add('Spruce', -7.45, 34, 0.94)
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
      if (props.some((p) => sq(p.x - x) + sq(p.d - t - base) < (p.type === 'Lodge' ? 47 : 10)))
        continue
      add(i % 7 ? 'Spruce' : 'Rock', u, t, 0.6 + rand() * (i % 7 ? 0.94 : 2.6), rand() * 6)
    }
  }
  // Cluster trees on spurs, leaving continuous paths across the bowls.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 68; i++) {
      const t = rand() * length,
        u = side * (34 + rand() * 81)
      if (
        trailDistance(u, t + base) < 7 ||
        Math.sin(u * 0.13 + t * 0.07 + index * 5) + rand() < 0.1
      )
        continue
      add(i % 5 ? 'Spruce' : 'Rock', u, t, 0.8 + rand() * (i % 5 ? 1 : 3.7), rand() * 6)
    }
  }
  if (mountain) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 34; i++) {
        const t = rand() * length,
          u = side * (115 + rand() * (mountainLimit - 115))
        if (trailGap(mountain, u, t + base) < 10) continue
        add(i % 4 ? 'Spruce' : 'Rock', u, t, 0.72 + rand() * (i % 4 ? 0.84 : 2.7), rand() * 6)
      }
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
    const bank = Math.abs(p.x - center(p.d))
    if (mountain && bank > 8 && trailGap(mountain, p.x - center(p.d), p.d) < 7.4 + solidRadius(p))
      continue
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
  return spaced
}
