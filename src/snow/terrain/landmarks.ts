import { deck, crownIce, directLine as crownLine, finish as crownFinish } from '../crown/layout.ts'
import { nearby } from '../crown/basalt.ts'
import { height } from './heightfield.ts'
import { trailGap } from './trails.ts'
import { random, sq } from '../../shared/math.ts'
import {
  gaps,
  directLine as prismLine,
  finish as prismFinish,
  routeDistance,
  ravine,
} from '../prism/route.ts'
import { jumps } from '../crown/jumps.ts'
import type { Prop } from '../types.ts'

type Cluster = [offset: number, downhill: number, count: number, size: number, stretch?: number]
type Add = (type: 'Spruce' | 'Rock', x: number, t: number, scale: number, yaw: number) => Prop

// Offset from the snow lip, not the tile boundary. The taller end of
// each rib faces the gap. Clumps can straddle two streamed sections.
const groups: Record<(typeof gaps | typeof jumps)[number]['shape'], Cluster[]> = {
  scoop: [
    [-14, 11, 3, 2.4, 1.8],
    [14, 29, 4, 1.3],
    [-14, 37, 2, 0.8],
  ],
  gully: [
    [-12, 6, 3, 1.3],
    [14, 39, 4, 1.4],
    [15, 26, 2, 2.5, 2.3],
  ],
  cleft: [
    [-12, 22, 5, 3.1, 3.6],
    [11, 42, 3, 3.1, 2.8],
    [10, 27, 3, 1.6, 2],
  ],
  spine: [
    [-13, 7, 6, 1.45],
    [13, 16, 8, 1.6],
    [-12, 43, 5, 1.1],
  ],
  couloir: [
    [13, 12, 4, 3, 3.2],
    [-14, 37, 4, 2.8, 2.7],
    [-12, 52, 3, 1.15],
  ],
  bowl: [
    [-11, 17, 3, 2.6, 2.1],
    [11, 28, 5, 3, 3.8],
    [-14, 45, 3, 2.3, 3.8],
  ],
  shoulder: [[-12, 10, 3, 1.2]],
  notch: [[-13, 13, 3, 2.6, 1.7]],
  roll: [],
  gorge: [
    [13, 14, 5, 2.4, 2.8],
    [-14, 19, 5, 1.32],
    [-10, 46, 3, 2.1, 3.1],
  ],
  drift: [[-13, 14, 4, 0.95]],
  saddle: [
    [14, 4, 4, 2.9, 2],
    [-11, 32, 3, 2, 1.8],
    [15, 18, 3, 1.25],
  ],
  plunge: [
    [-14, 18, 4, 3.2, 2.9],
    [-17, 42, 4, 1.3],
  ],
  ridge: [
    [-10, 24, 4, 1.5],
    [11, 9, 3, 0.93],
    [11, 27, 3, 2.1, 1.7],
  ],
}
export function landmarks(crown: boolean, base: number, length: number, add: Add) {
  for (const { lip, shape, x } of crown ? jumps : gaps) {
    if (lip - 13 >= base + length || lip + 76 < base) continue
    const rand = random(3685 + lip)
    for (const [dx, t, count, size, stretch] of groups[shape]) {
      for (let i = 0; i < count; i++) {
        const offset = dx + Math.sign(dx) * (rand() * 2 - 1.2)
        const d = lip + t + (i - (count - 1) * 0.5) * (3 + rand())
        const scale = size * (i === 0 ? 1 : 0.52 + 0.48 * rand())
        const yaw = rand() * 6.28
        if (d < base || d >= base + length) continue
        const item = add(stretch ? 'Rock' : 'Spruce', x + offset, d - base, scale, yaw)
        if (item.rock && stretch) {
          // Keep a broad base under each cap even on the taller rock variants.
          const factor = Math.min(stretch, (1.82 * item.rock.width) / item.rock.top)
          item.rock.top *= factor
          item.rock.rise *= factor
        }
      }
    }
  }
}

// Place mixed islands inside the course as well as on its perimeter.
// Keep a clear view through the takeoff and between merging trails.
// The close trees use normal brush, impact, wind and branch physics.
export function trailIslands(
  crown: boolean,
  base: number,
  length: number,
  items: Prop[],
  add: Add,
) {
  const rand = random(8509 + base * 71 + (crown ? 341 : 0))
  const limit = crown ? crownFinish : prismFinish
  if (base + length < 0 || base > limit) return
  const line = crown ? crownLine : prismLine
  const candidates = crown ? 37 : 49
  for (let i = 0; i < candidates; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const anchor = base + 4 + rand() * (length - 8)
    const offset = side * (i < 26 ? 6.4 + rand() * 9 : 15 + rand() * 24)
    const near = line(anchor) + offset
    if (crown && anchor > 1050 && anchor < 1244 && near > 0) continue
    if (anchor < 17 || anchor > limit - 20) continue
    // Alternate open patches and copses so a sight line never becomes
    // an evenly spaced fence of identical trees.
    if (Math.sin(anchor * 0.056 + side * 1.88) > 0.79 && i > 12) continue
    const spread = 3 + rand() * 4
    for (let k = 0; k < 5; k++) {
      const x = near + (k ? rand() * spread * 2 - spread : 0)
      const d = anchor + (k ? rand() * 13 - 6.5 : 0)
      if (d < base + 1.5 || d > base + length - 1.5) continue
      const dx = Math.abs(x - line(d))
      if (dx < 6.95 || Math.abs(x) < 4.6) continue
      if (crown) {
        if (d > 990 && d < 1265 && x > 0) continue
        if ((x > 0 && d < 145 && d > 55) || crownIce(x, d) > 0.36) continue
        if (trailGap('crown', x, d) < 5.35 || deck(x, d) || deck(x - 3, d) || deck(x + 3, d))
          continue
        if (nearby(d)?.some(([cx, , cd, r]) => sq(cx - x) + sq(cd - d) < sq(r + 2))) continue
      } else if (routeDistance(x, d) < 6.45 || ravine(x, d) > 0.13) continue
      if (
        Math.abs(height(x + 1, d) - height(x - 1, d)) > 1.55 ||
        Math.abs(height(x, d + 1) - height(x, d - 1)) > 2.13
      )
        continue
      const stone = rand() < (crown ? 0.14 : 0.18)
      const size = (k === 0 ? 0.91 + rand() * 0.94 : 0.37 + rand() * 0.58) * (stone ? 1.24 : 1)
      if (items.some((p) => sq(p.x - x) + sq(p.d - d) < sq(0.97 + size + p.scale * 0.67))) continue
      add(stone ? 'Rock' : 'Spruce', x, d - base, size, rand() * 6.28)
    }
  }
}

// Survey the sides of cuts once per streamed section. Only plant a shelf
// where it intersects a steep bank, with its foot buried in the slope.
export function scree(crown: boolean, base: number, length: number, add: Add) {
  const rand = random(103723 + base * 31)
  const line = crown ? crownLine : prismLine
  const clearance = crown ? (x: number, d: number) => trailGap('crown', x, d) : routeDistance
  for (let d = base + 1; d < base + length; d += 2.7 + rand() * 2.9) {
    const cut = (crown ? jumps : gaps).find((j) => d > j.lip - 8 && d < j.lip + j.length + 16)
    if (!cut && (!crown || d < 81 || d > 1265)) continue
    for (const side of [-1, 1]) {
      if (rand() < 0.24) continue
      const chute = crown && d > 890 && d < 1250
      const reach = chute ? 37 : cut ? 20 : 27
      const size = (0.94 + rand() ** 2 * 2.4) * (chute ? 1.65 : 1)
      for (let u = 5.6 + size + rand() * 4; u < reach; u += 1.85) {
        const x = line(d) + u * side
        if (clearance(x, d) < 5.6 + size) continue
        if (crown && d > 1060 && d < 1240 && x > 0 && x < 19 + size) continue
        const bank = Math.abs(height(x + 1, d) - height(x - 1, d))
        if (bank < 2.1 || rand() < 0.27) continue
        const prop = add('Rock', x, d - base, size, rand() * 6.28)
        const scale = 1.22 + rand() * 0.67
        prop.y -= size * 0.54
        prop.rock!.rise *= scale
        prop.rock!.top *= scale
        break
      }
    }
  }
}
