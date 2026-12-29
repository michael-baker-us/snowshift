import type { Sled } from '../physics/sled.ts'
import type { RiderRig } from './rig.ts'
import type { RiderStance } from './stance.ts'
import * as T from 'three/webgpu'
import { clamp, mix } from '../../shared/math.ts'
import { align } from './limbs.ts'
import { grip } from './snowmobile.ts'

const angles = new T.Euler()
const anglesToBank = new T.Quaternion()
const axis = new T.Vector3()
const shoulder = new T.Vector3()

export function poseBody(rig: RiderRig, s: Sled, stance: Readonly<RiderStance>, time: number) {
  const { miniature, pack, style, outfits, helmet, lens, guardShell, sides } = rig
  const { hips, pelvis, chest, gripPoint } = rig.anchors
  const { motor, board, air, grabSide: hand, wedgePressure: wedge } = s
  const { response } = stance
  const { lift, absorb, look, guard, crosswind, carve, idle } = response
  const coil = s.coil ?? 0
  const brace = Math.abs(guard)
  const miniatureSkier = miniature && s.skiing
  const breathe =
    0.006 * Math.sin(time * 2.3) + (motor ? stance.pace * 0.004 * Math.sin(s.travel * 0.71) : 0)
  const outfit = outfits[Number(board)]
  const lean = motor
    ? 0.36 +
      0.13 * stance.pace +
      0.13 * s.throttle +
      0.085 * stance.landing +
      0.115 * coil -
      0.11 * air.look
    : board
      ? 0.36 +
        0.18 * stance.flex +
        0.16 * stance.toeSide -
        0.074 * stance.heelSide -
        0.13 * stance.toes -
        0.07 * stance.heels +
        0.34 * stance.tuck -
        0.17 * air.look
      : 0.33 +
        0.51 * stance.flex -
        0.23 * Math.abs(stance.open) -
        0.27 * Math.abs(stance.hockey) -
        0.12 * wedge +
        (miniature ? 0.311 : 0.27) * stance.tuck -
        0.18 * air.look
  const incline = motor
    ? -0.24 * stance.load
    : board
      ? -0.44 * stance.load + 0.13 * stance.heels - 0.16 * stance.toes
      : -0.19 * stance.load + 0.055 * stance.swing + 0.085 * stance.hockey
  hips.set(
    (board
      ? -0.087 - (0.23 + 0.075 * stance.moving) * stance.heels + 0.25 * stance.toes
      : -stance.hockey * (0.1 + 0.14 * stance.moving)) +
      stance.load * (board ? 0.351 : 0.366),
    (board ? 0.912 : 0.935) - stance.flex * 0.285 + breathe,
    board
      ? -stance.lead * (0.02 + 0.045 * stance.moving + 0.21 * stance.unweight)
      : 0.124 + 0.12 * stance.flex - 0.13 * Math.abs(stance.hockey) - 0.13 * Math.abs(stance.open),
  )
  hips.z +=
    (board ? stance.lead : 1) *
    (0.082 * s.slash - 0.066 * air.look + 0.065 * (stance.heelSide - stance.toeSide))
  hips.y -= response.flex
  hips.z -= stance.lead * (board ? 0.115 : 0.072) * carve.drive
  hips.x += 0.03 * carve.change - 0.037 * carve.bank
  hips.y += (0.59 - hips.y) * stance.hold
  hips.z += ((board ? 0.019 : 0.13) - hips.z) * stance.hold
  hips.x += 0.085 * response.recovery * Math.sign(air.spin)
  if (motor)
    hips.set(
      0.146 * stance.load,
      0.878 +
        0.091 * Math.abs(stance.load) +
        0.081 * Math.max(0, absorb) +
        0.034 * s.throttle -
        0.035 * stance.landing +
        breathe +
        0.078 * stance.airborne -
        0.07 * coil,
      0.25,
    )
  // Keep the centre of mass over the contact patch while the shoulders
  // counter-rotate. On a sled the feet and grips stay on the machine.
  hips.x -= stance.correction * (motor ? 0.19 : 0.31)
  hips.z += 0.062 * absorb
  // Move over the loaded ski before recovering the other foot. The
  // boarder moves fore and aft instead, leading the deck with the hips.
  if (board) {
    // Roll a little from toe to heel while settling over a binding.
    hips.x -= 0.093 * stance.rise + 0.048 * idle.shift + 0.027 * idle.bend
    hips.z += 0.155 * stance.transfer + 0.064 * stance.step + 0.091 * idle.shift
    hips.y += 0.038 * stance.rise
  } else {
    hips.x += 0.085 * idle.shift
    hips.x -= 0.129 * stance.transfer + 0.038 * stance.step
    hips.z -= 0.088 * stance.push + 0.055 * stance.rise
  }
  if (s.rail.weight) {
    // Pressure moves across the *trail*, even after the bindings turn
    // ninety degrees. Flex the leading knee and keep the bases level.
    const side = stance.stanceSign * Math.sin(s.rail.angle)
    const across = stance.stanceSign * Math.cos(s.rail.angle)
    const shift = 0.19 * stance.railLean
    hips.x += shift * across + s.rail.weight * side * 0.063
    hips.z = mix(hips.z, board ? -0.029 * stance.lead : 0.098, s.rail.weight) + shift * side
  }
  // Lean along the chest's local forward axis, then bank across the piste.
  chest.setFromEuler(
    angles.set(
      -lean -
        0.21 * stance.hold -
        0.12 * brace -
        (motor ? 0.13 * absorb : 0) -
        (board ? 0.15 * stance.step : 0.19 * stance.rise),
      stance.twist - 0.092 * look + 0.16 * guard,
      incline +
        0.095 * idle.shoulder +
        stance.correction -
        hand * stance.hold * 0.32 +
        (board ? 0.22 : 0.12) * stance.transfer,
      'ZYX',
    ),
  )
  pelvis.setFromEuler(
    angles.set(
      -0.035 - 0.12 * stance.tuck - (board ? 0.22 * stance.lead * carve.drive : 0),
      board
        ? -Math.PI / 2 + 0.14 * stance.lead + stance.tweak * 0.86 + 0.13 * stance.transfer
        : 0.06 * stance.load +
            stance.tweak * 0.27 -
            0.21 * stance.step -
            0.34 * stance.hockey * (1 - stance.switched) -
            0.52 * stance.open,
      -0.09 * stance.load +
        lift * 1.45 +
        0.064 * stance.transfer +
        (board ? 0 : 0.17 * carve.pressure),
      'ZYX',
    ),
  )
  if (s.rail.weight) {
    chest.multiply(anglesToBank.setFromAxisAngle(axis.set(0, 0, 1), -stance.railLean * 0.19))
    if (!board)
      pelvis.multiply(
        anglesToBank.setFromAxisAngle(axis.set(0, 1, 0), 0.21 * stance.railLook * s.rail.weight),
      )
  }
  if (stance.fall.weight) stance.fall.body(rig, s)
  if (motor) {
    // A hard turn moves the outside grip away. Shift the pelvis and
    // shoulders together before solving either arm, keeping both hands
    // planted without stretching a sleeve past its bone length.
    for (let i = 0; i < 2; i++) {
      const side = sides[i].side
      shoulder
        .set(side * 0.204, 0.413, 0)
        .applyQuaternion(chest)
        .add(hips)
      grip(axis, side, s.steering).sub(shoulder)
      const reach = axis.length()
      if (reach > 0.56) hips.addScaledVector(axis, 1 - 0.56 / reach)
    }
  }
  if (miniatureSkier) {
    hips.y -= 0.032 * stance.tuck
    hips.z -= 0.082 * stance.tuck
  }
  if (stance.hold) {
    shoulder
      .set(hand * (miniatureSkier ? 0.153 : 0.204), miniatureSkier ? 0.448 : 0.413, 0)
      .applyQuaternion(chest)
      .add(hips)
    axis.copy(gripPoint).sub(shoulder)
    const reach = axis.length()
    if (reach > 0.55) hips.addScaledVector(axis, stance.hold * (1 - 0.55 / reach))
  }
  pack.position.copy(hips)
  if (style !== 'original')
    pack.position.add(
      axis.set(0, miniature ? -0.099 : 0.021, miniature ? -0.015 : 0.022).applyQuaternion(chest),
    )
  if (board)
    pack.position.add(axis.set(0, 0.009 + response.flex * 0.11, 0.017).applyQuaternion(chest))
  pack.quaternion.copy(chest)
  pack.rotateZ(stance.swing * 0.053 + response.crosswind * 0.023)
  axis.set(0, 0.035, 0).applyQuaternion(chest).add(hips)
  align(outfit.torso, axis, chest, pelvis)
  helmet.position
    .set(0, style === 'original' || board || motor ? 0.535 : miniature ? 0.527 : 0.567, -0.067)
    .applyQuaternion(chest)
    .add(hips)
  // The helmet is a sibling of the chest, not a child. Aim it in
  // the full local binding frame and limit the twist at the neck.
  const gaze = board
    ? -Math.PI / 2 + stance.lead * (1.43 - 1.12 * stance.heels + 0.08 * stance.toes)
    : -2.61 * stance.open - 1.3 * stance.hockey * (1 - stance.switched)
  const headYaw =
    gaze +
    0.42 * stance.unwind -
    0.34 * idle.glance -
    0.21 * look +
    0.28 * guard -
    0.16 * s.steer -
    0.085 * stance.load +
    stance.counter +
    air.lead * 0.38 +
    (board ? -0.12 * stance.transfer : 0.061 * stance.step)
  helmet.rotation.set(
    0.036 -
      0.072 * idle.bend -
      0.19 * brace -
      0.095 * Math.abs(crosswind) -
      0.1 * stance.flex +
      (miniature ? -0.024 : 0.14) * stance.tuck +
      0.37 * air.look,
    clamp(mix(headYaw, stance.railLook, s.rail.weight), stance.twist - 1.44, stance.twist + 1.44),
    -0.09 * stance.follow + stance.correction * 0.51,
    'YXZ',
  )
  if (stance.fall.weight) stance.fall.head(helmet, s)
  guardShell.visible = motor
  guardShell.position.copy(helmet.position)
  guardShell.quaternion.copy(helmet.quaternion)
  lens.position.copy(helmet.position)
  lens.quaternion.copy(helmet.quaternion)
}
