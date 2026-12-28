import { clamp } from '../../shared/math.ts'
import type { Sled } from '../physics.ts'

export interface GateHinge {
  angle: number
  speed: number
  hit: boolean
}

// Integrate a damped spring analytically so rebound is independent of
// frame rate. Test the swept distance to catch short, high-speed contacts.
export function gateLean(
  gate: GateHinge,
  rider: Pick<Sled, 'motor' | 'v'>,
  gap: number,
  separation: number,
  clearance: number,
  dt: number,
) {
  if (gap > 2) {
    gate.hit = false
    gate.angle = gate.speed = 0
  }
  if (clearance > 2.45) separation = Infinity
  const near = separation < (rider.motor ? 1.42 : 0.97)
  if (!gate.hit && near && gap < 0.55 && gap > -0.6 - rider.v * dt && rider.v > 0) {
    gate.hit = true
    gate.speed = -Math.min(19, 3 + rider.v * 0.95)
  }
  const rush =
    clamp(1 - separation / 3, 0, 1) * clamp(1 - Math.abs(gap) / 3, 0, 1) * clamp(rider.v / 13, 0, 1)
  const decay = Math.exp(-5 * dt),
    a = gate.angle,
    b = (gate.speed + 5 * a) / 12
  const c = Math.cos(12 * dt),
    r = Math.sin(12 * dt)
  gate.angle = decay * (a * c + b * r)
  gate.speed = 12 * decay * (b * c - a * r) - 5 * gate.angle
  if (Math.abs(gate.angle) + Math.abs(gate.speed) < 0.001) gate.angle = gate.speed = 0
  return rush
}
