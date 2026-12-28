import { clamp, random } from '../shared/math.ts'
import type { Cutter } from './navigation.ts'

// Seed each cell independently. Turning across the wave can reveal new
// columns, but cannot change the positions of existing obstacles.
const spacing = 98,
  span = 71,
  first = 108
export const hazardCapacity = 45
export const pathLength = 310
export interface Hazard {
  row: number
  x: number
  z: number
  wreck: boolean
  heading: number
  side: number
  phase: number
  struck: number
  scale: number
}

function obstacle(row: number, column: number): Hazard {
  const rand = random(Math.imul(row + 31, 733411) ^ Math.imul(column + 11, 293953))
  const offset = row === 0 ? 0 : row === 1 ? 9 : Math.sin(row * 2.314) * span * 0.48
  const wreck = row < 2 ? (column + row) % 2 !== 0 : rand() < 0.44
  return {
    row,
    x: column * span + offset + (row < 2 ? 0 : (rand() - 0.5) * 18),
    z: -first - row * spacing + (row === 0 && column === 0 ? 0 : (rand() - 0.5) * 26),
    wreck,
    heading: (rand() > 0.5 ? 1 : -1) * (0.68 + rand() * 1.08),
    side: rand() > 0.5 ? 1 : -1,
    phase: rand() * 6.28,
    scale: wreck ? 0.83 + 0.28 * rand() : 1,
    struck: -1,
  }
}

// The hull and wreck use overlapping waterline sections. Scale the
// longitudinal footprints by the angle at which they meet the slope.
export function overlap(b: Cutter, h: Hazard) {
  const s = Math.sin(b.heading),
    c = Math.cos(b.heading)
  const sx = Math.sin(h.heading),
    sz = -Math.cos(h.heading)
  const half = h.wreck ? (13.5 * h.scale) / Math.hypot(1, sz * Math.tan(b.pitch)) : 0
  const radius = 2.7 * b.hull.beam + (h.wreck ? 5 * h.scale : 2.45)
  for (let i = -2; i <= 2; i++) {
    const f = i * 3.8 * b.hull.length * Math.cos(b.pitch)
    const dx = b.x + f * s - h.x,
      dz = b.z - f * c - h.z
    const nearest = clamp(dx * sx + dz * sz, -half, half)
    if ((dx - nearest * sx) ** 2 + (dz - nearest * sz) ** 2 < radius ** 2) return true
  }
  return false
}

export function blink(h: Hazard, t: number) {
  return Math.max(0, Math.cos(t * 4 + h.phase)) ** 4
}

export class DebrisField {
  hazards: Hazard[] = []
  hits = 0
  cleared = 0
  streak = 0
  lastHit = ''
  private row = 0
  private missed = -1
  private column = Infinity
  private band = -1

  reset() {
    this.hazards = []
    this.hits = this.streak = this.cleared = this.row = 0
    this.band = this.missed = -1
    this.column = Infinity
    this.lastHit = ''
  }

  update(b: Cutter) {
    const col = Math.round(b.x / span)
    const band = Math.max(0, Math.floor((-b.z - first + 40) / spacing))
    if (band !== this.band || col !== this.column) {
      const previous = this.hazards
      this.hazards = []
      for (let row = band; row <= band + 4; row++) {
        for (let i = col - 4; i <= col + 4; i++) {
          const h = obstacle(row, i)
          this.hazards.push(previous.find((p) => p.row === row && p.x === h.x) ?? h)
        }
      }
      this.band = band
      this.column = col
    }
    for (const h of this.hazards) {
      if (h.struck >= 0 || Math.abs(b.z - h.z) > 32 || Math.abs(b.x - h.x) > 34 || !overlap(b, h))
        continue
      h.struck = b.time
      h.side = Math.sign(h.x - b.x) || h.side
      this.hits++
      this.missed = h.row
      this.streak = 0
      this.lastHit = h.wreck ? 'Wreck' : 'Buoy'
      b.hit = 1.1
      b.vz *= h.wreck ? 0.44 : 0.71
      b.vx = b.vx * 0.46 - h.side * (h.wreck ? 10 : 5)
      b.rollRate -= h.side * (h.wreck ? 1.33 : 0.76)
      b.pitchRate += h.wreck ? 0.78 : 0.45
      b.slam = 1
    }
    if (-b.z > first + 43 + this.row * spacing) {
      if (this.missed !== this.row) {
        this.cleared++
        this.streak++
      }
      this.row++
    }
  }

  // Give advance warning only if the boat's current track is obstructed.
  threat(b: Cutter) {
    let nearest: Hazard | undefined
    for (const h of this.hazards) {
      const d = b.z - h.z
      if (h.struck >= 0 || d < 0 || d > Math.max(110, -b.vz * 3.1) || (nearest && h.z < nearest.z))
        continue
      const x = b.x + (b.vx * d) / Math.max(6, -b.vz)
      if (Math.abs(h.x - x) < (h.wreck ? 22 : 8)) nearest = h
    }
    return nearest
  }
}
