import { random as rng } from '../shared/math.ts'

// The same shoreline profile drives collision, cliff generation and surf.
export interface Island {
  x: number
  z: number
  radius: number
  high: number
  seed: number
}
export let islands: Island[] = []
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
// Overlapping headlands continue out of the channel into long cliff runs.
// Lower shelves break the sheer walls at the mouth of the sound.
island(-248, -109, 71, 61)
island(-176, -215, 58, 59)
island(-262, -249, 85, 73)
island(-110, -35, 17, 12)
island(-96, -51, 8, 6)
island(-84, -65, 5.8, 3.8)
island(-47, -132, 6.8, 3.4)
island(98, -40, 23, 26)
island(67, -54, 8, 7.4)
island(151, -183, 53, 61)
island(208, -240, 80, 82)
island(173, -317, 62, 56)
island(31, -298, 24, 31)
island(-197, -330, 60, 66)
island(-94, -371, 31, 61)
island(-71, -356, 16, 28)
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
const sound = islands
export let beacon = islands[0],
  rangeLight = islands[6]
export function selectChart(coast: Island[] = sound) {
  islands = coast
  beacon = islands[0]
  rangeLight = islands[6]
}
// Intersect a radial probe with the straight line between two promontories.
// Each sector stays planar even when the render mesh gains more vertices.
export const coastSides = 12
const sector = (2 * Math.PI) / coastSides
export function coastRotation(p: Island) {
  return -p.seed * 0.013
}
function cape(seed: number, a: number) {
  return 1 + 0.13 * Math.sin(a * 3 + seed) + 0.082 * Math.sin(a * 5 - seed) + 0.028 * Math.cos(a * 6)
}
export function shore(p: Island, a: number) {
  const bearing = a - coastRotation(p)
  const start = Math.floor(bearing / sector) * sector
  const t = bearing - start
  const left = cape(p.seed, start)
  const right = cape(p.seed, start + sector)
  return (p.radius * Math.sin(sector)) / (Math.sin(sector - t) / left + Math.sin(t) / right)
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
