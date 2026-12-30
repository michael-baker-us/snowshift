import { smooth } from '../../shared/math.ts'
import { inPark } from '../terrain/park.ts'
import { baseLift } from '../physics/grind.ts'
import type { Sled } from '../physics/sled.ts'
import { rotateTrick } from './trickRotation.ts'
import * as T from 'three/webgpu'
import { blanket, penetration, powderDepth } from '../terrain/heightfield.ts'
import type { RiderRig } from './rig.ts'

const boardPackScale = new T.Vector3(1.03, 0.86, 1.03)

// Place the whole rig on the snow or vehicle before solving individual joints.
// Return the snow height for the fall and recovery contact calculation.
export function placeRider(
  rig: RiderRig,
  s: Sled,
  motion: number,
  gx: number,
  gd: number,
  landing: number,
  vehicle?: T.Object3D,
) {
  const { root, pack, packFit, outfits, deck, uniforms, style } = rig
  const { shovel, coating, lateral, helmetTint } = uniforms
  const { motor, board } = s
  const yaw = (s.ground ? s.gearYaw : s.contactYaw) + (1 - motion) * (board ? 0.74 : -0.61)
  const pitch = s.ground ? Math.atan(gd * Math.cos(yaw) - gx * Math.sin(yaw)) : s.pitch
  const roll = s.ground
    ? Math.atan((gx * Math.cos(yaw) + gd * Math.sin(yaw)) * Math.cos(pitch))
    : s.roll + s.edge * 0.084
  const pressed = penetration(
    s.powder,
    1 + s.compression * 0.69,
    Math.max(s.runners[0].churn, s.runners[1].churn),
    s.ice,
  )
  shovel.value =
    s.skiing && s.ground && !s.grind
      ? 0.012 + s.brake * 0.047 + Math.abs(s.edge) * 0.019 + s.powder * 0.035
      : 0
  const bed =
    s.ground && !s.grind
      ? blanket(s.roof ? 0.065 : powderDepth(s.x, s.d)) - Math.min(pressed * 0.74, s.travel)
      : baseLift
  root.position.set(s.x, s.y + bed + 0.003, -s.d)
  root.rotation.set(pitch, yaw, roll, 'YXZ')
  // Turn about the local support normal. Rotating about world up
  // would drive one end of a sideways ski through the metal.
  if (s.rail.angle) root.rotateY(s.rail.angle)
  // Over a crest the pivot continues about the takeoff normal.
  if (!s.ground && s.revert.active) root.rotateY(s.revert.angle)
  if (!motor) rotateTrick(root, s)
  if (motor && vehicle) {
    root.position.copy(vehicle.position)
    root.quaternion.copy(vehicle.quaternion)
  }
  const spray = (s.powder * 0.34 + s.skid * 0.18 + landing * 0.34) * (1 - s.ice)
  coating.value.set(
    Math.min(1, s.coating[0] + spray + 0.25 * s.runners[0].churn),
    Math.min(1, s.coating[1] + spray + 0.25 * s.runners[1].churn),
  )
  lateral.value.set(s.x, -s.d, Math.cos(yaw), -Math.sin(yaw))
  for (let i = 0; i < outfits.length; i++) {
    const visible = i === Number(board)
    outfits[i].torso.visible = visible
    for (const limb of outfits[i].sides) limb.leg.visible = limb.arm.visible = visible
  }
  // A compact backcountry pack sits below the anorak hood. Keep
  // park riders unencumbered and restore the ski fit on kit changes.
  pack.visible = !board || !inPark
  pack.scale.copy(packFit)
  if (board) pack.scale.multiply(boardPackScale)
  helmetTint.value = board || motor || style !== 'original' ? 1 : 0
  deck.visible = board
  return bed
}

const groundNormal = new T.Vector3()
const axis = new T.Vector3()
const spin = new T.Quaternion()
const pivot = new T.Vector3()

// Height of the lowest edge, including a lifted tail or a rolled deck.
function edgeDepth(gear: T.Object3D, normal: T.Vector3, width: number, length: number) {
  axis.copy(normal).applyQuaternion(spin.copy(gear.quaternion).invert())
  return width * Math.abs(axis.x) + length * Math.abs(axis.z) - gear.position.dot(normal)
}

export function supportFall(rig: RiderRig, s: Sled, gx: number, gd: number, bed: number) {
  if (!s.fallen || s.motor) return 0
  const {
    root,
    helmet,
    anchors: { localUp, hips, chest },
  } = rig
  const roll = s.tumble.roll * s.tumble.down
  if (roll) {
    // Roll over one shoulder. Hold the pelvis on its trajectory as the
    // feet swing past it, instead of orbiting around the bindings.
    const side = s.tumble.side * (s.air.switchStance ? -1 : 1)
    axis.set(s.board ? 0.33 : 0.52, 0, side).normalize()
    root.position.add(pivot.copy(hips).applyQuaternion(root.quaternion))
    root.rotateOnAxis(axis, roll)
    root.position.sub(pivot.copy(hips).applyQuaternion(root.quaternion))
  }
  // Resolve support in the slope's frame after the flip, roll and
  // stance change. Transfer weight from the edge to the hip or helmet.
  groundNormal.set(-gx, 1, gd).normalize()
  localUp.copy(groundNormal).applyQuaternion(spin.copy(root.quaternion).invert())
  const clearance = axis
    .set(root.position.x - s.x, root.position.y - s.y, root.position.z + s.d)
    .dot(groundNormal)
  const gear = s.board
    ? edgeDepth(rig.deck, localUp, 0.15, 0.76)
    : Math.max(
        edgeDepth(rig.sides[0].ski, localUp, 0.059, 0.82),
        edgeDepth(rig.sides[1].ski, localUp, 0.059, 0.82),
      )
  let support = Math.max(gear, 0.15 - hips.dot(localUp), 0.17 - helmet.position.dot(localUp))
  if (roll) {
    // Transfer support across the two shoulders and bent knees while
    // the skis or deck are clear of the snow.
    axis.copy(localUp).applyQuaternion(spin.copy(chest).invert())
    support = Math.max(support, 0.13 - hips.dot(localUp) - 0.39 * axis.y + 0.2 * Math.abs(axis.x))
    for (const { leg } of rig.outfits[Number(s.board)].sides) {
      support = Math.max(support, 0.1 - leg.skeleton.bones[0].position.dot(localUp))
    }
  }
  const lift = (support + bed * groundNormal.y - clearance) * smooth(s.fall * 2)
  root.position.addScaledVector(groundNormal, lift)
  return clearance + lift
}
