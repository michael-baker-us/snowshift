import type { Sled } from '../physics/sled.ts'
import type { RiderRig } from './rig.ts'
import type { RiderStance } from './stance.ts'
import * as T from 'three/webgpu'
import { limb } from './limbs.ts'

const hip = new T.Vector3()
const ankle = new T.Vector3()
const knee = new T.Vector3()

export function poseEquipment(
  rig: RiderRig,
  s: Sled,
  stance: Readonly<RiderStance>,
  motion: number,
) {
  const {
    deck,
    sides,
    anchors: { gripPoint },
  } = rig
  const { motor, board, air, stride, grabSide: hand, wedgePressure: wedge } = s
  const { lift } = stance.response
  // Move the equipment first. Both bindings, the grabbing wrist and
  // the knee bend all use the same local frame, even riding switch.
  const fold = air.tuck * stance.airborne
  const rollEdge =
    -0.51 * stance.edge + stance.steel * (0.32 + 0.21 * stance.moving + 0.065 * stance.heels)
  deck.rotation.set(
    0.12 * stance.hold + 0.088 * fold,
    stance.tweak,
    rollEdge * (1 - stance.hold) + hand * 0.83 * stance.hold,
    'YXZ',
  )
  deck.position.set(
    hand * 0.11 * stance.hold,
    0.128 * Math.abs(Math.sin(rollEdge)) + 0.155 * stance.hold + 0.086 * fold,
    0.32 * stance.hold,
  )
  if (board && stance.push) {
    // Rock over a contact just inside the upturned nose or tail.
    // Both boots follow the rigid bindings even when riding switch.
    deck.rotation.x += 0.218 * stride.rock * motion
    deck.rotation.y += stride.boardYaw * motion
    deck.position.y += 0.123 * stance.rise
    deck.position.x -= 0.084 * stance.rise
    deck.position.z -= 0.056 * stance.step
  }
  if (!board && !motor) {
    for (const { side, ski } of sides) {
      const taken = side === hand ? stance.hold : 0
      const foot = motion * stride.lift(side)
      const cant = stance.steel * (0.32 + 0.24 * stance.moving) + side * 0.16 * wedge
      ski.position.set(
        (s.spacing - 0.082 * air.tuck + 0.061 * stance.hold + motion * stride.spread(side)) * side,
        0.024 * Math.abs(stance.edge) +
          0.055 * Math.abs(Math.sin(cant)) +
          side * lift * stance.stanceSign +
          0.078 * fold +
          0.088 * stance.hold +
          0.14 * taken +
          foot,
        side * (s.stagger - 0.093 * stance.load) +
          side * (0.081 * air.tuck + 0.18 * stance.sprawl) -
          0.115 * taken +
          motion * stride.skateBack(side),
      )
      ski.rotation.set(
        0.12 * fold - 0.32 * taken + 0.55 * foot,
        side * (s.wedge + 0.19 * s.fall) + 0.2 * stance.tweak + motion * stride.skateYaw(side),
        cant - stance.edge * 0.49 + side * 0.56 * taken - side * 0.73 * foot,
        'YXZ',
      )
    }
  }
  const heldGear = board ? deck : sides[hand > 0 ? 1 : 0].ski
  if (stance.hold) {
    // Wrist just above the steel edge, between the bindings on a
    // board or outside and behind the heel piece for a ski safety.
    if (board) gripPoint.set(hand * 0.149, 0.061, hand * 0.05)
    else gripPoint.set(hand * 0.069, 0.075, 0.2)
    gripPoint.multiply(heldGear.scale).applyQuaternion(heldGear.quaternion).add(heldGear.position)
  }
  return heldGear
}

export function poseLegs(rig: RiderRig, s: Sled, stance: Readonly<RiderStance>) {
  const {
    deck,
    sides,
    outfits,
    miniature,
    anchors: { hips, pelvis },
  } = rig
  const { motor, board, wedgePressure: wedge } = s
  const miniatureSkier = miniature && s.skiing
  const outfit = outfits[Number(board)]
  for (let i = 0; i < 2; i++) {
    const { side, skiBoot, boardBoot, ski, pole } = sides[i]
    const boot = board ? boardBoot : skiBoot
    skiBoot.visible = !board
    boardBoot.visible = board
    const { leg } = outfit.sides[i]
    ski.visible = pole.visible = !board && !motor
    if (motor) {
      boot.position.set(side * 0.327, 0.308, 0.052)
      boot.rotation.set(0, -side * 0.066, 0)
    } else if (board) {
      boot.position
        .set(0, 0, side * 0.298)
        .applyQuaternion(deck.quaternion)
        .add(deck.position)
      boot.rotation.set(0, -Math.PI / 2 - side * 0.27, 0)
      boot.quaternion.premultiply(deck.quaternion)
    } else {
      boot.position.copy(ski.position)
      boot.rotation.copy(ski.rotation)
    }
    hip
      .set(side * (miniatureSkier ? 0.089 : 0.097), 0, 0)
      .applyQuaternion(pelvis)
      .add(hips)
    ankle.set(0, 0.148, 0.018).applyQuaternion(boot.quaternion).add(boot.position)
    if (motor) knee.set(side * 0.35, 0, -1)
    else if (board) {
      knee
        .set(
          1,
          0.82 * stance.hold,
          side *
            (0.56 +
              stance.heelSide * 0.14 -
              stance.toeSide * 0.11 -
              0.27 * stance.heels -
              0.17 * stance.toes) -
            0.09 * stance.lead * stance.moving * (1 - stance.hold),
        )
        .applyQuaternion(deck.quaternion)
    } else {
      knee.set(
        side * ((miniature ? -0.024 : 0.035) - 0.2 * wedge) +
          stance.edge * 0.41 +
          stance.load * 0.1 -
          0.47 * stance.steel,
        0,
        -1,
      )
      if (stance.hold) knee.applyQuaternion(ski.quaternion)
    }
    limb(
      leg,
      hip,
      ankle,
      0.45,
      0.43,
      knee.x,
      knee.z,
      board ? -1.45 - side * 0.16 + stance.tweak : 0.08 * stance.load + 0.2 * stance.tweak,
      knee.y,
    )
    const seat = leg.skeleton.bones[3]
    seat.position.copy(hip)
    seat.quaternion.copy(pelvis)
  }
}
