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
    // Drop the shoulder about the edge. A missed flip retains its
    // orientation as the body rolls, instead of unwinding upright first.
    const fall = s.tumble
    const roll = fall.roll * fall.down
    const pitch = -(0.095 + 0.25 * fall.fold) * s.fall
    const width = s.skiing ? 0.28 : 0.15
    const gear = width * Math.sin(roll) + Math.abs(Math.cos(roll) * Math.sin(pitch)) * 0.82
    const shoulder = 0.24 * Math.sin(roll) - 1.1 * Math.cos(roll)
    object.translateY(Math.max(gear, shoulder))
    object.rotateY(fall.twist * fall.down)
    object.translateX(fall.side * Math.sin(roll) * 0.53)
    object.rotateZ(fall.side * roll)
    object.rotateX(pitch)
  }
  object.translateY(pivot + catchHeight)
  object.rotateY(air.spin + air.shift)
  object.rotateX(air.flip + air.tip)
  object.translateY(-pivot)
  if (air.switchStance && !s.motor) object.rotateY(Math.PI)
  if (s.fallen && s.motor) {
    const fall = s.tumble
    const roll = fall.roll * fall.down
    const pitch = -0.08 * s.fall
    object.translateY(0.57 * Math.sin(roll) + Math.abs(Math.cos(roll) * Math.sin(pitch)) * 0.82)
    object.rotateY(fall.twist * fall.down * 0.38)
    object.translateX(fall.side * Math.sin(roll) * 0.23)
    object.rotateZ(fall.side * roll)
    object.rotateX(pitch)
  }
}
