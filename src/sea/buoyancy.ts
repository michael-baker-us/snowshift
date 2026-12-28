import { clamp, unit } from '../shared/math.ts'
import { faceHeight } from './ride.ts'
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
  // Under YXZ rotation the lateral slope includes the bow's pitch.
  // Resolve both angles against a horizontal reference for the probes.
  const trim = b.riding ? Math.tan(b.pitch) : b.pitch
  const heel = b.riding ? Math.tan(b.roll) / Math.cos(b.pitch) : b.roll
  let surface = 0,
    heave = 0,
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
  const dt = 0.01
  const nextFrame = { x: b.x + b.vx * dt, z: b.z + b.vz * dt, time: b.time + dt }
  for (const [station, half] of sections) {
    const f = station * b.hull.length
    const beam = half * b.hull.beam
    for (const side of [-1, 1]) {
      const r = side * beam * 0.71
      const x = b.x + r * cos + f * sin,
        z = b.z + r * sin - f * cos
      const water = waterAt(x, z, b.time, b.swell)
      if (b.riding) {
        const y = faceHeight(x, z, b)
        // Match the motion of the front when sampling the surface velocity.
        const next = faceHeight(x + b.vx * dt, z + b.vz * dt, nextFrame)
        water.y += y
        water.filtered += y
        water.vy += (next - y) / dt
      }
      const plane = b.y + trim * f + heel * r
      // Partially exposed sections lose buoyancy. Once submerged, a
      // section can't displace more water than the volume up to its deck.
      const h = plane + clamp(water.filtered - plane, -1.95, 1.84)
      surface += beam * water.filtered
      heave += beam * h
      pitch += beam * h * f
      // On the steep face, recover the free-surface cross slope even when
      // a hard turn briefly buries one side of the hull.
      roll += beam * (b.riding ? water.filtered : h) * r
      weight += beam
      centre += beam * f
      longitudinal += beam * f * f
      transverse += beam * r * r
      vx += beam * water.vx
      vy += beam * water.vy
      vz += beam * water.vz
      if (station > 7) {
        const wet = unit((water.y - plane + 0.55) / 0.88)
        const closing = water.vy - b.vy - f * b.pitchRate - r * b.rollRate
        entry += wet * unit((closing - 0.45) / 2.65) * 0.5
      }
    }
  }
  // Remove the offset of the centre of flotation before taking moments.
  const slope = (pitch - (centre * heave) / weight) / (longitudinal - (centre * centre) / weight)
  return {
    surface: Math.max(
      (surface - centre * slope) / weight,
      waterAt(b.x, b.z, b.time, b.swell).filtered - 0.45,
    ),
    heave: (heave - centre * slope) / weight,
    pitch: Math.atan(slope),
    roll: Math.atan((roll / transverse) * (b.riding ? Math.cos(b.pitch) : 1)),
    vx: vx / weight,
    vy: vy / weight,
    vz: vz / weight,
    entry,
  }
}
