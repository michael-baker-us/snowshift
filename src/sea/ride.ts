import { approach, clamp } from '../shared/math.ts'
import type { Cutter } from './navigation.ts'

// Integrate a short, rounded start into an unbounded downhill plane.
// Subtracting the height under the boat keeps the camera near world Y=0.
// Every ridge has a world coordinate that the cutter can cross.
export const slope = 1.08,
  easing = 0.85,
  lip = 88
export const folds = [
  { x: 0.004, z: 0.018, rate: -0.15, amplitude: 13.8, phase: 1.38 },
  { x: -0.012, z: 0.032, rate: 0.24, amplitude: 5.7, phase: -1.75 },
  { x: 0.031, z: 0.019, rate: 0.43, amplitude: 2.35, phase: 0.61 },
  { x: -0.047, z: 0.038, rate: -0.67, amplitude: 1.26, phase: 2.4 },
  { x: 0.009, z: 0.062, rate: 0.87, amplitude: 0.67, phase: 0.4 },
]
export type Frame = Pick<Cutter, 'x' | 'z' | 'time'>
export function relief(x: number, z: number, t: number) {
  const q = clamp(1 + z / lip, 0, 1)
  let h = -easing * (0.5 * lip * q * q + Math.max(0, z))
  for (const f of folds) h += f.amplitude * Math.sin(f.x * x + f.z * z + f.rate * t + f.phase)
  return h
}
export function faceHeight(x: number, z: number, b: Frame) {
  return (z - b.z) * slope + relief(x, z, b.time) - relief(b.x, b.z, b.time)
}
export function grade(b: Frame) {
  let g = slope - easing * clamp(1 + b.z / lip, 0, 1)
  for (const f of folds)
    g += f.amplitude * f.z * Math.cos(f.x * b.x + f.z * b.z + f.rate * b.time + f.phase)
  return g
}

// Project gravity onto the face and integrate its horizontal component.
// Rudder pressure and keel drag trade downhill momentum for lateral travel.
export function descend(b: Cutter, dt: number) {
  const slope = grade(b)
  const gravity = (9.81 * slope) / (1 + slope * slope)
  const speed = Math.hypot(b.vx, b.vz)
  const steer = b.rudder * clamp(0.93 - Math.max(0, speed - 26) * 0.006, 0.68, 0.93)
  const response = 4.25 * b.hull.turn
  b.yawRate = approach(b.yawRate, (steer - b.heading) * response, 13.5, dt)
  b.heading += b.yawRate * dt
  const s = Math.sin(b.heading),
    c = Math.cos(b.heading)
  const drag = (0.00455 + 0.0019 * Math.abs(s)) * speed
  const drive = 6.45 * b.hull.thrust * b.rpm
  const skid = b.vx * c + b.vz * s
  const turn = skid * (3.72 + 0.84 * (b.hull.turn - 1))
  b.vx += (drive * s - b.vx * drag - turn * c) * dt
  b.vz += (-gravity - drive * c - b.vz * drag - turn * s) * dt
  b.x += b.vx * dt
  b.z += b.vz * dt
  b.descent += Math.max(0, -b.vz) * slope * dt
}
