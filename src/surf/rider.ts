import * as T from 'three/webgpu'
import { modelMesh } from '../shared/models.ts'
import { rotateTrick } from '../snow/aerial.ts'
import { surface } from './wave.ts'
import type { Surfer } from './physics.ts'

// The shorts, skin and board graphics keep their own colours. Only the
// bright orange panels take the selected team paint.
export function teamPanel(red: number, green: number, blue: number) {
  return red > 0.24 && red > green * 6 && blue < 0.04
}

// Measured in the shortboard frame, nose down -Z. Keep the feet planted
// while the pelvis travels across the rail and absorbs the landing.
export function surferRig(kit: T.Object3D, color?: string, faceted = false) {
  const root = new T.Group()
  const fabric = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    flatShading: faceted,
  })
  const resin = fabric.clone()
  resin.roughness = 0.26
  const paint = color ? new T.Color(color) : null
  const parts = new Map<string, T.BufferGeometry>()
  function piece(name: string) {
    let geometry = parts.get(name)
    if (!geometry) {
      geometry = modelMesh(kit, name).geometry
      if (paint) {
        const colors = geometry.attributes.color
        for (let i = 0; i < colors.count; i++) {
          const r = colors.getX(i)
          if (teamPanel(r, colors.getY(i), colors.getZ(i)))
            colors.setXYZ(i, r * paint.r, r * paint.g, r * paint.b)
        }
      }
      parts.set(name, geometry)
    }
    const mesh = new T.Mesh(geometry, name === 'Thruster' ? resin : fabric)
    mesh.name = name
    root.add(mesh)
    return mesh
  }
  const probe = new T.Vector3()
  const board = piece('Thruster')
  const jersey = piece('Jersey')
  const head = piece('Head')
  const sides = [-1, 1].map((i) => {
    const foot = piece('Foot')
    foot.position.set(-0.052, 0.103, i < 0 ? -0.278 : 0.436)
    foot.rotation.y = i < 0 ? -1.02 : -1.57
    return {
      i,
      foot,
      thigh: piece('Thigh'),
      calf: piece('Calf'),
      upper: piece('UpperArm'),
      lower: piece('Forearm'),
    }
  })
  const down = new T.Vector3(0, -1, 0),
    axis = new T.Vector3(),
    joint = new T.Vector3(),
    to = new T.Vector3(),
    from = new T.Vector3(),
    bend = new T.Vector3()
  function limb(mesh: T.Mesh, a: T.Vector3, b: T.Vector3, length: number) {
    axis.subVectors(b, a)
    mesh.position.copy(a)
    mesh.scale.y = axis.length() / length
    mesh.quaternion.setFromUnitVectors(down, axis.normalize())
  }
  function draw(s: Surfer) {
    const { air, edge, pump, time } = s
    root.position.set(s.x, s.y + 0.024, -s.d)
    root.rotation.set(s.pitch, s.contactYaw, s.roll, 'YXZ')
    // Follow the face under the nose and tail, even while the board yaws
    // through a sharp turn. A buried nose would also hide the front foot.
    if (s.ground && !s.fallen) {
      let lift = 0
      for (const z of [-0.72, 0.62]) {
        probe.set(0, 0.03, z).applyQuaternion(root.quaternion).add(root.position)
        lift = Math.max(lift, surface(probe.x, -probe.z) - probe.y)
      }
      root.position.y += Math.min(lift, 0.14)
    }
    rotateTrick(root, s)
    const cycle = Math.sin(time * 8.4)
    const crouch = Math.min(
      1,
      0.63 * air.preload +
        0.72 * air.tuck +
        0.54 * s.compression +
        0.26 * Math.abs(edge) +
        pump * (0.3 + 0.14 * cycle),
    )
    const offset = 0.25 * s.roll + edge * 0.14
    jersey.position.set(offset, 0.674 - 0.203 * crouch, 0.165 + 0.058 * edge - 0.055 * pump)
    jersey.rotation.set(
      -0.45 - 0.36 * crouch - s.pitch * 0.56,
      -0.95 + 0.37 * edge - 0.54 * air.lead,
      -s.roll * 0.76 - edge * 0.19 + 0.12,
      'ZXY',
    )
    head.position.set(0, 0.505, -0.015).applyQuaternion(jersey.quaternion).add(jersey.position)
    head.rotation.set(
      -0.16 - 0.16 * crouch,
      -0.22 - 0.41 * edge + air.lead,
      -s.roll - edge * 0.16,
      'ZXY',
    )
    for (const { i, foot, thigh, calf, upper, lower } of sides) {
      from
        .set(i * 0.105, -0.018, 0)
        .applyQuaternion(jersey.quaternion)
        .add(jersey.position)
      to.copy(foot.position)
      axis.subVectors(to, from)
      const length = axis.length()
      axis.normalize()
      bend.set(1, 0, i < 0 ? -0.65 : 0.08)
      bend.addScaledVector(axis, -axis.dot(bend)).normalize()
      const along = length / 2 + (0.444 ** 2 - 0.401 ** 2) / (2 * length)
      joint
        .copy(from)
        .addScaledVector(axis, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0.004, 0.444 ** 2 - along ** 2)))
      limb(thigh, from, joint, 0.444)
      limb(calf, joint, to, 0.401)
      from
        .set(i * 0.192, 0.383, 0)
        .applyQuaternion(jersey.quaternion)
        .add(jersey.position)
      const balance = edge * i * 0.49 + i * s.roll * 0.42 + 0.075 * Math.sin(5 * time + i)
      const spread = 1 - 0.64 * air.tuck
      joint
        .set(i < 0 ? 0.58 : -0.7, -0.21 + balance - 0.27 * crouch, i * spread)
        .normalize()
        .multiplyScalar(0.315)
        .add(from)
      limb(upper, from, joint, 0.315)
      to.set(i < 0 ? 0.35 : 0.14, -0.37 + balance - crouch * 0.67, i * spread - 0.45 * air.tuck)
        .normalize()
        .multiplyScalar(0.27)
        .add(joint)
      limb(lower, joint, to, 0.27)
    }
    board.position.y = -0.014 * s.brake
  }
  return { root, draw }
}
