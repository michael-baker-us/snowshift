import { random as rng } from '../shared/math.ts'

// The same shoreline profile drives collision, cliff generation and surf.
export interface Island {
  x: number
  z: number
  radius: number
  high: number
  seed: number
}
const islands: Island[] = []
function island(x: number, z: number, radius: number, high: number) {
  islands.push({ x, z, radius, high, seed: islands.length * 17.42 + 2 })
}
island(-68, -125, 23, 12)
island(-124, -79, 36, 51)
island(-171, -128, 63, 70)
island(-105, -38, 12, 19)
island(86, -68, 28, 41)
island(109, -124, 45, 77)
island(55, -111, 10, 17)
island(-37, -240, 10, 22)
island(78, -320, 62, 66)
island(-144, -376, 70, 94)
island(65, 142, 31, 18)
island(110, 150, 48, 52)
island(-90, 213, 32, 38)
const random = rng(517)
for (let i = 0; i < 52; i++) {
  const a = i * 2.4,
    r = 322 + random() * 750
  const radius = 12 + random() * 104
  const x = Math.sin(a) * r,
    z = Math.cos(a) * r
  if (islands.every((p) => Math.hypot(x - p.x, z - p.z) > radius + p.radius + 16))
    island(x, z, radius, radius * (0.55 + random() * 1.5))
}
export { islands }
export function shore(p: Island, a: number) {
  return (
    p.radius *
    (1 +
      0.128 * Math.sin(a * 3 + p.seed) +
      0.074 * Math.sin(a * 7 - p.seed) +
      0.037 * Math.cos(a * 13 + p.seed))
  )
}

// Test the camera boom against the waterline, with enough clearance for
// a jutting ledge. Shortening the boom also raises the eye over the deck.
export function boomLength(x: number, z: number, angle: number, reach: number, rocks = islands) {
  const s = Math.sin(angle),
    c = Math.cos(angle)
  let length = reach
  for (const p of rocks) {
    const dx = x - p.x,
      dz = z - p.z
    if (Math.abs(dx) > 1.26 * p.radius + length + 6 || Math.abs(dz) > 1.26 * p.radius + length + 6)
      continue
    for (let d = 3; d < length + 6; d += 2) {
      const u = dx - d * s,
        v = dz + d * c
      if (Math.hypot(u, v) < shore(p, Math.atan2(v, u)) + 2.3) {
        length = Math.min(length, Math.max(2, d - 6))
        break
      }
    }
  }
  return length
}
