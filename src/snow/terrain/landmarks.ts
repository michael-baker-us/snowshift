import { random } from '../../shared/math.ts'
import { gaps } from '../prism/route.ts'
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
          item.rock.top *= stretch
          item.rock.rise *= stretch
        }
      }
    }
  }
}
