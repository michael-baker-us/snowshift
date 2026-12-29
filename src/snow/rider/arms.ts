import type { Sled } from '../physics/sled.ts'
import type { RiderRig } from './rig.ts'
import type { RiderStance } from './stance.ts'
import * as T from 'three/webgpu'
import { clamp, smooth, mix as blend } from '../../shared/math.ts'
import { grip } from './snowmobile.ts'
import { limb } from './limbs.ts'

const down = new T.Vector3(0, -1, 0)
const up = new T.Vector3(0, 1, 0)
const axis = new T.Vector3()
const spin = new T.Quaternion()

const shoulder = new T.Vector3()
const poleTip = new T.Vector3()

export function poseArms(
  rig: RiderRig,
  s: Sled,
  stance: Readonly<RiderStance>,
  time: number,
  heldGear: T.Mesh,
  clearance: number,
) {
  const { miniature, style, outfits, sides } = rig
  const { hips, chest, gripPoint, localUp } = rig.anchors
  const { motor, board, air, stride, grabSide: hand } = s
  const { response } = stance
  const { guard, balance, crosswind, stop: braking, idle } = response
  const crouch = s.tumble.crouch
  const miniatureSkier = miniature && s.skiing
  const shaft = miniature ? 1.12 : 1.15
  const outfit = outfits[Number(board)]
  for (let i = 0; i < 2; i++) {
    const { side, glove, pole } = sides[i]
    const { arm } = outfit.sides[i]
    const inside = stance.load * side
    shoulder
      .set(side * (miniatureSkier ? 0.153 : 0.204), miniatureSkier ? 0.448 : 0.413, 0)
      .applyQuaternion(chest)
      .add(hips)
    if (motor) {
      grip(glove.position, side, s.steering)
      limb(arm, shoulder, glove.position, 0.3, 0.27, side * 0.69, 1, stance.twist)
      glove.scale.x = -side
      glove.rotation.set(-1.21, s.steering - side * 0.26, 0.06 * side, 'YXZ')
      continue
    }
    const reach = 0.343 + 0.102 * Math.abs(stance.load) + 0.065 * stance.airborne
    const swing = response.carve.arms[i]
    if (board) {
      glove.position.set(
        0.149 - side * stance.lead * 0.166 + 0.13 * stance.swing - 0.082 * stance.load,
        -0.343 - side * stance.lead * 0.037 - 0.113 * inside + 0.061 * stance.pace,
        side * reach + 0.08 * stance.swing,
      )
    } else {
      glove.position.set(
        side * (0.138 + 0.14 * Math.abs(stance.load) + 0.105 * stance.airborne),
        -0.36 - 0.062 * inside + 0.074 * stance.pace,
        -0.31 + 0.088 * inside + 0.18 * side * stance.swing - 0.06 * stance.pace,
      )
    }
    // Bring the skier's hands together in front of the chin. A boarder
    // folds over the lead knee with the trailing hand alongside the hip.
    if (board) {
      const front = (1 - side * stance.lead) * 0.5
      axis.set(0.03 + 0.1 * front, -0.405 + 0.045 * front, side * (0.225 - 0.055 * front))
    } else if (miniature) {
      axis.set(-side * 0.077, -0.096, -0.504)
    } else {
      axis.set(-side * 0.087, -0.108, -0.34)
    }
    glove.position.lerp(axis, stance.tuck)
    // Widen the stance on a skid and shield the near arm.
    glove.position.y -= 0.21 * side * stance.unwind
    glove.position.z += side * 0.18 * s.slash
    const shield = Math.max(0, guard * side)
    const reachOut = 0.11 * Math.abs(balance) + 0.07 * Math.abs(crosswind)
    glove.position.y += 0.254 * shield + reachOut + 0.062 * side * balance
    if (board) {
      glove.position.z += side * (reachOut - 0.165 * shield)
      glove.position.x -= stance.correction
      glove.position.x += side * (0.28 * stance.step - 0.11 * stance.transfer)
      glove.position.y += side * (0.21 * stance.transfer + 0.12 * stance.step) + 0.055 * stance.rise
      glove.position.z += 0.13 * stance.step + side * 0.096 * stance.push
    } else {
      glove.position.x += side * (reachOut - 0.13 * shield)
      glove.position.z -= 0.109 * shield
    }
    // Lead with the shoulders, draw the hands towards the knees and
    // spread them to arrest the rotation as the landing comes into view.
    glove.position.y +=
      0.12 * stance.pivoting + 0.13 * stance.spread - 0.13 * air.tuck + 0.085 * stance.release
    glove.position.z -= 0.12 * crouch
    if (board) {
      // Heels sit into the highbacks, arms balancing over the toes.
      // On toes keep the chest tall, with the hands along the board.
      const leading = -side * stance.lead
      glove.position.lerp(
        axis.set(
          0.22 + 0.07 * stance.moving,
          -0.46 + (0.18 + leading * 0.07) * stance.moving,
          side * (0.15 + 0.19 * stance.moving),
        ),
        stance.heels,
      )
      glove.position.lerp(
        axis.set(
          0.09,
          -0.48 + (0.18 - leading * 0.08) * stance.moving,
          side * (0.18 + 0.26 * stance.moving),
        ),
        stance.toes,
      )
    } else {
      glove.position.x += side * (0.12 * braking + 0.08 * stance.release)
      // Keep the pole hands facing downhill as the feet turn across.
      glove.position.lerp(
        axis.set(
          side * 0.14 + (0.21 + 0.11 * stance.moving) * stance.hockey,
          -0.4 + 0.09 * stance.moving + side * 0.074 * stance.hockey,
          -0.13 + side * 0.21 * stance.hockey,
        ),
        Math.abs(stance.hockey),
      )
    }
    if (board) glove.position.z += side * 0.18 * stance.spread - 0.13 * stance.counter
    else {
      glove.position.x += side * 0.21 * stance.spread
      glove.position.z += side * 0.17 * stance.counter
    }
    if (!board) {
      // Open the leading hand with the shoulder. Leave room between
      // the opposite grip and the hip as the poles swing uphill.
      if (stance.open) {
        glove.position.lerp(
          axis.set(
            side * 0.275 - 0.081 * stance.open,
            -0.34 + 0.047 * side * stance.open,
            side * 0.23 * stance.open,
          ),
          Math.abs(stance.open),
        )
      }
    } else {
      if (side * stance.lead < 0) {
        glove.position.lerp(axis.set(-0.29, -0.46, side * 0.19), stance.heelSide)
        glove.position.lerp(axis.set(0.21, -0.14, side * 0.49), stance.toeSide)
      } else {
        glove.position.y += 0.16 * stance.heelSide - 0.097 * stance.toeSide
        glove.position.z += side * (0.15 * stance.heelSide - 0.12 * stance.toeSide)
      }
    }
    const free = (1 - stance.push) * (1 - stance.airborne) * (1 - s.fall) * (1 - s.rail.weight)
    const swingRoom = free * (board ? 1 : 1 - 0.58 * stance.tuck)
    // Let the loose arm swing a little wider. On skis the hands stay
    // over the grips while the knees dip beneath the shoulders.
    const shrug = side * idle.shoulder
    const loose = Math.max(0, shrug)
    glove.position.x += board ? 0.055 * idle.bend - 0.064 * shrug : side * 0.067 * loose
    glove.position.y += (board ? 0.043 : 0.107) * idle.bend + 0.073 * shrug
    glove.position.z += board ? side * 0.091 * loose : 0.058 * shrug
    glove.position.y += response.flex * 0.85
    swing.followHand(glove.position, shoulder, swingRoom, board ? 0.72 : 0.44)
    if (stance.hold) {
      if (side === hand) axis.copy(gripPoint).sub(shoulder)
      else axis.set(side * 0.455, 0.17, board ? side * 0.27 : -0.21)
      glove.position.lerp(axis, stance.hold)
    }
    // Drive the hand opposite the advancing ski. Match the height
    // of the grip to the pole length while its tip is in the snow.
    const anchor =
      s.skiing && stance.push ? stride.anchor(side, s.travel) * smooth(stance.push / 0.79) : 0
    if (s.skiing && stance.push) {
      glove.position.lerp(axis.set(side * 0.175, -0.235, 0), stance.push)
      glove.position.y -= 0.133 * side * stance.transfer
      glove.position.z += side * (0.19 * stance.transfer - 0.38 * stance.step)
      if (anchor) {
        poleTip.set(side * 0.58, -0.018, stride.poleBack(side, s.travel))
        const dx = poleTip.x - shoulder.x - glove.position.x
        const dz = poleTip.z - shoulder.z - glove.position.z
        const height = Math.sqrt(Math.max(0, shaft * shaft - dz * dz - dx * dx))
        const wrist = poleTip.y + height - shoulder.y + (miniature ? 0.068 : 0)
        glove.position.y = blend(glove.position.y, wrist, anchor)
      }
    }
    if (s.rail.weight) {
      const wave = 0.027 * Math.sin(s.travel * 0.52 + side) + 0.012 * Math.sin(3 * time)
      // Open the hands across the line of travel. The high arm
      // catches a lean before the hips return over the feet.
      axis
        .set(
          (0.48 - 0.14 * Math.abs(s.rail.spin.lead)) * side,
          -0.14 - side * (0.24 * stance.railLean + 0.065) + wave,
          -0.15 + side * 0.11 * stance.stanceSign * Math.sin(s.rail.angle),
        )
        .applyAxisAngle(up, stance.twist)
      glove.position.lerp(axis, s.rail.weight)
    }
    const fall = stance.fall
    const plant = fall.hand(rig, s, i, shoulder, clearance)
    glove.position.clampLength(0, 0.562).add(shoulder)
    const elbow = swing.elbow * swingRoom * (1 - stance.hold) * (1 - plant)
    limb(
      arm,
      shoulder,
      glove.position,
      0.3,
      0.27,
      board
        ? -0.8 + 0.62 * plant
        : side *
            (0.32 +
              elbow +
              (miniature ? 0.201 : 0.35) * stance.tuck +
              3.4 * stance.tuck * stance.push),
      board ? side * (0.62 + elbow + fall.brace * 0.55) : 1 - plant * 0.78,
      stance.twist,
      miniature && !board ? 0.041 * stance.tuck : 0,
    )
    glove.scale.x = -side
    glove.rotation.set(-0.38, stance.twist, side * 0.29)
    // Relax the fingers along the forearm. Once the edge is in
    // reach, roll the wrist to match the base before placing the pole.
    if (board || miniature)
      glove.quaternion.slerp(arm.skeleton.bones[2].quaternion, board ? 0.78 : 0.65 * stance.tuck)
    if (board && plant) {
      // Roll the mitten onto the snow as the wrist takes weight. Keep
      // its forearm twist and let the fingers lead on the toe edge.
      const contact = clearance + glove.position.dot(localUp)
      const pressure = plant * smooth((0.32 - contact) / 0.17)
      axis.set(fall.side < 0 ? 0.86 : -0.42, 0, side * 0.56)
      axis.addScaledVector(localUp, -axis.dot(localUp) - 0.45).normalize()
      const fingers = poleTip.copy(down).applyQuaternion(glove.quaternion)
      spin.setFromUnitVectors(fingers, axis).multiply(glove.quaternion)
      glove.quaternion.slerp(spin, pressure)
    }
    if (stance.hold && side === hand) glove.quaternion.slerp(heldGear.quaternion, stance.hold)
    if (!board) {
      pole.position.copy(glove.position)
      if (miniature) {
        // Anchor the grip at the curled fingers, below the wrist pivot.
        pole.position.add(axis.set(0, -0.077, -0.006).applyQuaternion(glove.quaternion))
      }
      const trail = Math.acos(clamp(pole.position.y / (1.15 * Math.cos(0.12)), 0.22, 0.996))
      const angle = trail + 0.121 * stance.pace + 0.05 * inside + 0.09 * side * stance.swing
      // Lower the baskets as the arms open so the shafts pass below
      // the elbows, even with the knees tucked against the chest.
      const tucked =
        (style === 'original' ? 1.43 : miniature ? 1.373 : 1.36) - 0.17 * response.carve.catchWeight
      const swingBack =
        blend(angle, tucked, stance.tuck) + swing.pole * swingRoom * (1 - 0.75 * stance.tuck)
      pole.rotation.set(
        -swingBack - stance.hold * (1.65 - swingBack),
        side * (0.15 + (style === 'original' ? 0.052 : miniature ? 0.162 : 0.121) * stance.tuck) -
          0.23 * stance.follow +
          side * 0.36 * elbow * (1 - stance.tuck) -
          0.97 * stance.hockey * (1 - stance.switched) +
          side * 2.48 * Math.abs(stance.open),
        side * 0.12,
        'YXZ',
      )
      if (s.rail.weight) {
        axis
          .set(0.29 * side, -0.45, 1)
          .normalize()
          .applyAxisAngle(up, stance.railLook)
        pole.quaternion.slerp(spin.setFromUnitVectors(down, axis), s.rail.weight)
      }
      if (s.fallen) {
        // Let the released shaft trail along the snow, clear of
        // the wrist that supports the rider during the push.
        axis.set(side * (0.32 + 0.42 * fall.kick), -0.36, 1)
        axis.addScaledVector(localUp, -axis.dot(localUp)).normalize()
        pole.quaternion.slerp(spin.setFromUnitVectors(down, axis), fall.brace)
      }
      if (stance.push) {
        // Lift the basket behind the skier on recovery. Keep the
        // shaft rigid and pivot about the mitten, including miniature.
        const recovery = Math.max(0, -side * stance.transfer)
        pole.rotateX(-0.43 * recovery)
        if (anchor) {
          axis.subVectors(poleTip, pole.position).normalize()
          spin.setFromUnitVectors(down, axis)
          pole.quaternion.slerp(spin, anchor)
        }
      }
      if (s.ground || s.fallen || stance.skid > 0.01 || stance.open || stance.pivoting) {
        // Limit the basket's arc even while rolling across the slope.
        const normal = s.fallen ? localUp : up
        const height = s.fallen
          ? clearance + pole.position.dot(normal) - 0.04
          : pole.position.y + 0.02
        const drop = clamp(height / shaft, 0, 1)
        axis.copy(down).applyQuaternion(pole.quaternion)
        const tilt = axis.dot(normal)
        if (-tilt > drop) {
          axis.addScaledVector(normal, -tilt).setLength(Math.sqrt(1 - drop * drop))
          axis.addScaledVector(normal, -drop)
          pole.quaternion.setFromUnitVectors(down, axis)
        }
      }
    }
  }
}
