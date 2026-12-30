import { random } from '../../shared/math.ts'
import { base, ground } from './layout.ts'

export const portals = [
  [-94, 142, 19, 68],
  [108, 460, 26, 92],
  [-98, 849, 24, 96],
  [79, 735, 16, 47],
  [-65, 1460, 25, 101],
]
// Place once independently of the visual tessellation and art style.
// Store just the nearby column cores per 32 m strip for collision.
export type Column = [
  x: number,
  y: number,
  d: number,
  radius: number,
  height: number,
  lean: number,
  ice?: boolean,
]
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
    if (d < 171 || d > 232)
      spire(-20 - rand() * 4, base(d) - 14, d, 5 + rand() * 4, 26 + rand() * 19, 2 - rand() * 5)
    spire(68 + rand() * 15, base(d) - 30, d, 13, 33 + rand() * 33, rand() * 10)
  }

  for (const [x, d, width, h] of portals) {
    const y = ground(x, d)
    for (const side of [-1, 1]) {
      spire(x + width * side * 1.22, y - 39, d, width * 0.52, h + 43 + rand() * 18, side * 3)
      spire(x + width * side * 1.56, y - 29, d + 6, width * 0.53, h + 21, side * 4)
    }
  }
  function cascade(x: number, d: number, h: number) {
    const y = ground(x, d)
    for (let i = 0; i < 10; i++) {
      spire(
        x + (i - 5) * 0.91,
        y - 12,
        d - 2 * rand(),
        0.7 + rand() * 0.74,
        h + 12 - rand() * h * 0.4,
        rand() - 0.5,
        true,
      )
    }
  }
  for (const [x, d, h] of [
    [-17, 145, 19],
    [12, 228, 13],
    [65, 284, 22],
    [-18, 808, 18],
    [21, 778, 21],
    [33, 1180, 31],
    [-34, 1130, 21],
    [-36, 641, 27],
    [73, 459, 33],
  ])
    cascade(x, d, h)

  for (let i = 0; i < 14; i++) {
    const d = 482 + i * 8
    if (d < 556) spire(0, ground(0, d) - 14, d, 5 + rand() * 4, 23 + rand() * 15, rand() * 4)
    spire(-57 - rand() * 9, base(d) - 26, d, 13, 41 + rand() * 48, -rand() * 7)
    if (i < 7) spire(13 + rand() * 3, base(d + 184) - 21, d + 184, 5, 30 + i * 3, rand() * 3)
    spire(
      54 + rand() * 21,
      base(1200) - 49,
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
    const t = i * 0.2
    const x = 60 + 72 * Math.sin(t),
      d = 1160 + 72 * Math.cos(t)
    spire(
      60 + 92 * Math.sin(t),
      ground(x, d) - 29,
      1160 + 92 * Math.cos(t),
      12,
      42 + rand() * 41,
      rand() * 8,
    )
  }
  for (let d = 1320; d < 1550; d += 28) {
    for (const sign of [-1, 1]) {
      const x = sign * (66 + rand() * 50)
      spire(x, ground(x, d) - 50, d, 22, 60 + rand() * 42, sign * 10)
    }
  }
}
arrange()
