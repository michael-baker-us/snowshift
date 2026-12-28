import { clamp, unit } from '../shared/math.ts'
import { waterAt } from './swell.ts'
import type { Cutter } from './navigation.ts'

// Longitudinal station and half beam from the Kestrel sections in
// art/cutter.py. Integrate pressure over both halves of each waterplane strip.
const sections = [
  [-8.5, 2.55],
  [-5.1, 2.96],
  [-1.7, 3.08],
  [1.7, 3.05],
  [5.1, 2.8],
  [8.5, 1.85],
]

export function support(b: Cutter) {
  const sin = Math.sin(b.heading),
    cos = Math.cos(b.heading)
  let heave = 0,
    pitch = 0,
    roll = 0,
    weight = 0,
    longitudinal = 0,
    transverse = 0,
    centre = 0
  let vx = 0,
    vy = 0,
    vz = 0,
    entry = 0
  for (const [f, beam] of sections) {
    for (const side of [-1, 1]) {
      const r = side * beam * 0.71
      const water = waterAt(b.x + r * cos + f * sin, b.z + r * sin - f * cos, b.time, b.swell)
      const plane = b.y + b.pitch * f + b.roll * r
      // Partially exposed sections lose buoyancy. Once submerged, a
      // section can't displace more water than the volume up to its deck.
      const h = plane + clamp(water.filtered - plane, -1.95, 1.84)
      heave += beam * h
      pitch += beam * h * f
      roll += beam * h * r
      weight += beam
      centre += beam * f
      longitudinal += beam * f * f
      transverse += beam * r * r
      vx += beam * water.vx
      vy += beam * water.vy
      vz += beam * water.vz
      if (f > 7) {
        const wet = unit((water.y - plane + 0.55) / 0.88)
        const closing = water.vy - b.vy - f * b.pitchRate - r * b.rollRate
        entry += wet * unit((closing - 0.45) / 2.65) * 0.5
      }
    }
  }
  // Remove the offset of the centre of flotation before taking moments.
  const slope = (pitch - (centre * heave) / weight) / (longitudinal - (centre * centre) / weight)
  return {
    heave: (heave - centre * slope) / weight,
    pitch: Math.atan(slope),
    roll: Math.atan(roll / transverse),
    vx: vx / weight,
    vy: vy / weight,
    vz: vz / weight,
    entry,
  }
}
