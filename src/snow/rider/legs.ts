import type { Sled } from '../physics/sled.ts'
import type { RiderRig } from './rig.ts'
import type { RiderStance } from './stance.ts'
import * as T from 'three/webgpu'
import { mix, smooth } from '../../shared/math.ts'
import { limb } from './limbs.ts'

const hip = new T.Vector3()
const ankle = new T.Vector3()
const knee = new T.Vector3()
const equipment = new T.Quaternion()
const angles = new T.Euler()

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
  const { lift, carve } = stance.response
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
  const fall = stance.fall
  const loose = fall.weight * (1 - fall.load)
  if (board && loose) {
    // A board rolls about its cutting edge. Both boot transforms below
    // use this same rigid deck, including the toe-side kneeling pose.
    const cant =
      fall.side *
      fall.buckle *
      ((fall.side > 0 ? 1.02 : 1.51) + 0.16 * fall.kick - 0.24 * fall.press - 0.08 * fall.gather)
    const tip = -0.21 * Math.max(0, fall.swing)
    const yaw = fall.side * (0.13 * fall.curl + 0.19 * fall.tuck)
    deck.quaternion.slerp(equipment.setFromEuler(angles.set(tip, yaw, cant, 'YXZ')), loose)
    deck.position.y = mix(deck.position.y, 0.15 * Math.abs(Math.sin(cant)), loose)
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
        side * (s.stagger - 0.093 * stance.load - 0.056 * carve.pressure + 0.045 * carve.change) +
          side * 0.081 * air.tuck -
          0.115 * taken +
          motion * stride.skateBack(side),
      )
      ski.rotation.set(
        0.12 * fold - 0.32 * taken + 0.55 * foot,
        side * s.wedge + 0.2 * stance.tweak + motion * stride.skateYaw(side),
        cant - stance.edge * 0.49 + side * 0.56 * taken - side * 0.73 * foot,
        'YXZ',
      )
      if (s.rail.weight) {
        const spread = Math.abs(Math.sin(s.rail.angle))
        ski.position.x += side * 0.071 * spread * s.rail.weight
        // Draw the boots together as the skis pass through parallel,
        // so the narrow rail doesn't run through the gap between them.
        if (s.rail.deck && !s.rail.deck.box)
          ski.position.x = mix(side * 0.096, ski.position.x, smooth(spread / 0.8))
        ski.position.z = mix(ski.position.z, side * 0.038 * spread, s.rail.weight)
        if (s.grind) ski.position.y = 0
      }
      if (loose) {
        // Keep the loaded edge down while the outside tail kicks up,
        // drifts across the slope, then comes parallel for the push.
        const high = side === fall.side
        const swing = high ? fall.kick * (0.48 + 0.52 * s.tumble.energy) : 0
        const tip = 0.22 * swing - (high ? 0.38 : 0.17) * Math.max(0, fall.swing)
        const yaw = mix(
          side * (high ? 0.21 * fall.buckle + 0.32 * swing : 0.075 * fall.buckle),
          fall.side * (high ? 0.49 : 0.29),
          fall.tuck,
        )
        const bank = fall.side * (fall.buckle * (high ? 0.82 : 0.54) + 0.34 * swing)
        ski.quaternion.slerp(equipment.setFromEuler(angles.set(tip, yaw, bank, 'YXZ')), loose)
        const fold = fall.buckle * (1 - 0.63 * fall.press)
        ski.position.x -= loose * fall.side * fold * (high ? 0.21 : 0.045)
        ski.position.y = mix(
          ski.position.y,
          0.059 * Math.abs(Math.sin(bank)) + (high ? 0.096 * fold + 0.32 * swing : 0),
          loose,
        )
        ski.position.z += loose * ((high ? -0.16 : 0.16) * fold - 0.16 * swing)
        ski.position.y += loose * fall.curl * (high ? 0.18 : 0.06)
        ski.position.z += loose * fall.swing * (high ? -0.11 : 0.13)
      }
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
  const { carve, idle } = stance.response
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
      // Feed the front knee towards the nose on entry, then let the
      // rear knee fold under the hip as pressure moves back.
      knee
        .set(
          1,
          0.82 * stance.hold,
          side *
            (0.56 +
              stance.heelSide * 0.14 -
              stance.toeSide * 0.11 -
              0.27 * stance.heels -
              0.17 * stance.toes +
              0.16 * carve.bend) -
            stance.lead * (0.09 * stance.moving * (1 - stance.hold) + 0.29 * carve.drive) +
            0.18 * idle.shift,
        )
        .applyQuaternion(deck.quaternion)
    } else {
      // Keep the outside knee over its boot while the inside leg
      // shortens. Let the slope open or close the angle between them.
      const spread = (miniature ? -0.024 : 0.035) - 0.2 * wedge + 0.13 * Math.abs(carve.pressure)
      knee.set(
        side * spread +
          0.12 * idle.shift +
          stance.edge * 0.22 +
          stance.load * 0.16 +
          0.13 * carve.pressure -
          0.17 * carve.bank -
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
