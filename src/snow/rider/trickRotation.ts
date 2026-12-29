import type * as T from 'three/webgpu'
import type { AirBody } from '../physics/aerial.ts'
import { smooth } from '../../shared/math.ts'

// Rotate about the combined centre of mass. A shifty counter-rotates
// the legs and shoulders without sending the whole body around.
export function rotateTrick(object: T.Object3D, s: AirBody) {
  const air = s.air
  if (
    !air ||
    (!s.fallen &&
      !air.switchStance &&
      Math.abs(air.spin) + Math.abs(air.flip) + Math.abs(air.shift) + Math.abs(air.tip) < 0.0001)
  )
    return
  const pivot = s.motor ? 0.64 : 0.82 - 0.17 * air.tuck
  // The uphill edge catches first on a nose or tail landing.
  const catchHeight = s.motor
    ? s.ground
      ? Math.abs(Math.sin(air.flip)) * 1.1
      : 0
    : Math.min(0.7 * Math.abs(Math.sin(air.flip)), Math.max(0, Math.cos(air.flip)) * 0.5) *
      (s.ground ? 1 : smooth(1 - air.remaining / 0.115))
  if (s.fallen && !s.motor) {
    // Slide the feet out from under the rider. Roll each ski or the
    // bound deck separately so the shoulder can stay on the snow.
    const fall = s.tumble
    object.rotateY(fall.twist * fall.down)
    object.translateX(fall.side * s.fall * (0.12 + 0.12 * fall.energy))
  }
  object.translateY(pivot + catchHeight)
  object.rotateY(air.spin + air.shift)
  object.rotateX(air.flip + air.tip)
  object.translateY(-pivot)
  if (air.switchStance && !s.motor) object.rotateY(Math.PI)
  if (s.fallen && s.motor) {
    const fall = s.tumble
    // The suspension gives on impact and rocks back under the driver.
    const elapsed = Math.max(0, fall.age - fall.dropTime)
    const rebound = Math.sin(18 * elapsed) ** 2 * Math.exp(-7 * elapsed)
    const roll = s.fall * (1.02 - (0.13 + 0.15 * fall.energy) * rebound)
    // The outboard ski is wider than the rear track. Pitch the nose
    // up as the machine banks so both contact points carry its weight.
    const tilt = Math.sin(roll)
    object.translateY(0.445 * tilt)
    object.rotateY(fall.twist * fall.down * 0.38)
    object.translateX(fall.side * tilt * 0.23)
    object.rotateX(0.174 * tilt)
    object.rotateZ(fall.side * roll)
  }
}
