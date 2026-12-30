import { random } from '../../shared/math.ts'
import { base, ground, finish } from './layout.ts'

// Place once independently of the visual tessellation and art style.
// Store just the nearby column cores per 32 m strip for collision.
export type Column = [x: number, y: number, d: number, radius: number, height: number, lean: number]
const cells = new Map<number, Column[]>()
export const columns: Column[] = []
function spire(...shape: Column) {
  columns.push(shape)
  const [, , d, r] = shape
  for (let i = Math.floor((d - r - 2) / 32); i <= Math.floor((d + r + 2) / 32); i++) {
    if (!cells.has(i)) cells.set(i, [])
    cells.get(i)!.push(shape)
  }
}
export function nearby(d: number) {
  return cells.get(Math.floor(d / 32))
}

function arrange() {
  const rand = random(329)
  for (let i = 0; i < 22; i++) {
    const d = 85 + i * 8
    spire(68 + rand() * 15, base(d) - 30, d, 13, 33 + rand() * 33, rand() * 10)
  }

  // Glacial debris gathers at the mouths of the rock windows. Sink the
  // cores locally into both the steep banks and the lower ice channel.
  for (const [x, d, size] of [
    [-17, 145, 3.6],
    [11, 228, 2.2],
    [65, 284, 5],
    [-18, 808, 3.2],
    [27, 804, 4],
    [33, 1180, 3.3],
    [-34, 1130, 3.8],
    [-36, 641, 2.8],
    [73, 459, 4.8],
  ]) {
    for (const offset of [0, -1, 1, 1.5]) {
      const u = x + size * offset * 0.71
      const v = d + offset * size * (0.38 + rand())
      const r = size * (offset ? 0.37 + rand() * 0.35 : 1)
      spire(u, ground(u, v) - r * 0.64, v, r, r * (1.27 + rand() * 0.85), r * 0.19)
    }
  }

  for (let i = 0; i < 14; i++) {
    const d = 482 + i * 8
    spire(-57 - rand() * 9, base(d) - 26, d, 13, 41 + rand() * 48, -rand() * 7)
    spire(
      54 + rand() * 21,
      base(1160) - 33,
      1147 + rand() * 26,
      12,
      89 + rand() * 54,
      rand() * 16 - 8,
    )
  }
  for (let j = 0; j < 17; j++) {
    const d = 1145 + j * 5
    spire(-31 - rand() * 6, ground(-12, d) - 25, d, 11, 44 + rand() * 25, 3)
    if (j > 9) spire(33 + rand() * 6, ground(8, d) - 22, d, 11, 41 + rand() * 18, -3)
  }

  for (let i = 0; i < 16; i++) {
    if (i % 3 === 1) continue
    const t = i * 0.2,
      radius = 88 + rand() * 13
    const x = 60 + radius * Math.sin(t),
      d = 1160 + radius * Math.cos(t)
    spire(x, ground(x, d) - 15, d, 8 + rand() * 9, 23 + rand() * 16, rand() * 5)
  }
  for (let d = 1320; d < finish; d += 28) {
    for (const sign of [-1, 1]) {
      const x = sign * (66 + rand() * 50)
      spire(x, ground(x, d) - 50, d, 22, 60 + rand() * 42, sign * 10)
    }
  }
}
arrange()
