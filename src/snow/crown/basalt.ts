import { random } from '../../shared/math.ts'
import { base, ground } from './layout.ts'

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
    spire(68 + rand() * 15, base(d) - 30, d, 13, 33 + rand() * 33, rand() * 10)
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
    [-16, 145, 19],
    [11, 228, 13],
    [65, 284, 22],
    [-18, 808, 18],
    [27, 804, 16],
    [33, 1180, 11],
    [-34, 1130, 9],
    [-36, 641, 12],
    [73, 459, 14],
  ])
    cascade(x, d, h)

  for (let i = 0; i < 14; i++) {
    const d = 482 + i * 8
    if (d >= 512 && d < 548)
      spire(0, ground(0, d) - 14, d, 5 + rand() * 4, 23 + rand() * 15, rand() * 4)
    spire(-57 - rand() * 9, base(d) - 26, d, 13, 41 + rand() * 48, -rand() * 7)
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
    if (i % 3 === 1) continue
    const t = i * 0.2,
      radius = 88 + rand() * 13
    const x = 60 + radius * Math.sin(t),
      d = 1160 + radius * Math.cos(t)
    spire(x, ground(x, d) - 15, d, 8 + rand() * 9, 23 + rand() * 16, rand() * 5)
  }
  for (let d = 1320; d < 1550; d += 28) {
    for (const sign of [-1, 1]) {
      const x = sign * (66 + rand() * 50)
      spire(x, ground(x, d) - 50, d, 22, 60 + rand() * 42, sign * 10)
    }
  }
}
arrange()
