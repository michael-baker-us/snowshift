import { random, smooth } from '../../shared/math.ts'
import type { Sled } from '../physics/sled.ts'

export const glideSpeed = 3.8

// A push combines the sound of a base brushing across the surface
// and a softer crunch as the rider transfers weight. The same continuous
// motion drives the bindings, so a frame that misses a plant loses no sound.
export function shuffleMix(s: Sled, speed: number) {
  const { effort, swing, rise, boardContact } = s.stride
  if (
    !effort ||
    speed >= glideSpeed ||
    s.motor ||
    !s.ground ||
    s.fallen ||
    s.grind ||
    s.revert.active
  )
    return null

  const weight = (1 - smooth(speed / glideSpeed)) * (1 - smooth(s.brake * 5))
  // Ski tips draw back as the opposite pole sinks in. A board pivots
  // fastest when flat, then bears down on the nose or tail as it rocks.
  const brush = s.board ? effort - 0.84 * rise : 0.14 * effort + 0.74 * rise
  // Snow breaks in small clusters as the new support takes the load.
  const press = s.board ? rise : effort - rise
  return {
    brush: brush * weight,
    press: ((press * press) / effort) * weight * (1 - 0.82 * s.ice),
    pan: (s.board ? 0.27 * boardContact : -0.32 * swing) * weight,
  }
}

// A short, reusable bed of overlapping snow grains. Round off each grain
// and wrap its tail across the seam. No new audio nodes per push.
export function snowGrains() {
  const rate = 24000
  const samples = new Float32Array(Math.round(rate * 2.3))
  const rand = random(3407)
  for (let start = 0; start < samples.length; start += 68 + Math.floor(280 * rand())) {
    const length = Math.floor(rate * (0.01 + 0.038 * rand()))
    const strength = 0.18 + 0.61 * rand()
    const damping = 0.09 + 0.24 * rand()
    let grain = 0,
      bass = 0
    for (let i = 0; i < length; i++) {
      grain += damping * (2 * rand() - 1 - grain)
      bass += 0.034 * (grain - bass)
      const u = i / (length - 1)
      samples[(start + i) % samples.length] += (grain - bass) * strength * 16 * u * u * (1 - u) ** 2
    }
  }
  return { samples, rate }
}
