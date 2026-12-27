import * as T from 'three/webgpu'
import {
  attribute,
  mix,
  normalWorld,
  positionGeometry,
  positionWorld,
  cameraPosition,
  normalize,
  smoothstep,
  texture,
  uniform,
  vec3,
} from 'three/tsl'
import { blanket, clamp, grade, penetration, powderDepth, approach } from './pass.js'

const down = new T.Vector3(0, -1, 0)
const up = new T.Vector3(0, 1, 0)
const axis = new T.Vector3()
const bend = new T.Vector3()
const joint = new T.Vector3()
const spin = new T.Quaternion()

// Weight along the bind-pose length. The centre bone bisects the bend so
// the volume of a padded sleeve survives a deeply flexed elbow.
function garment(geometry, material, pivot, span, side = 1, leg = false) {
  if (side < 0) {
    geometry = geometry.clone().scale(-1, 1, 1)
    const indices = geometry.index.array
    for (let i = 0; i < indices.length; i += 3) {
      const first = indices[i]
      indices[i] = indices[i + 2]
      indices[i + 2] = first
    }
  }
  const pos = geometry.attributes.position
  const indices = new Uint16Array(pos.count * 4)
  const weights = new Float32Array(pos.count * 4)
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - pivot) / span
    const blend = T.MathUtils.smoothstep(Math.abs(t), 0, 1)
    indices[i * 4] = t > 0 ? 0 : 2
    indices[i * 4 + 1] = 1
    weights[i * 4] = blend
    weights[i * 4 + 1] = 1 - blend
    if (leg) {
      const seat = T.MathUtils.smoothstep(pos.getY(i), -0.23, -0.038)
      weights[i * 4] -= seat
      indices[i * 4 + 2] = 3
      weights[i * 4 + 2] = seat
    }
  }
  geometry.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
  const mesh = new T.SkinnedMesh(geometry, material)
  const bones = [new T.Bone(), new T.Bone(), new T.Bone()]
  if (leg) bones.push(new T.Bone())
  for (const bone of bones) {
    bone.position.y = bone === bones[3] ? 0 : pivot
    mesh.add(bone)
  }
  mesh.bind(new T.Skeleton(bones))
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  return mesh
}

function align(mesh, pivot, top, bottom) {
  const [a, mid, b] = mesh.skeleton.bones
  a.position.copy(pivot)
  mid.position.copy(pivot)
  b.position.copy(pivot)
  a.quaternion.copy(top)
  b.quaternion.copy(bottom)
  mid.quaternion.slerpQuaternions(top, bottom, 0.5)
}

const upper = new T.Quaternion(),
  lower = new T.Quaternion()
// Solve the elbow or knee in the plane of the anchors and the pole vector.
// Rotate the fabric about the limb so cargo pockets stay on the outer thigh.
function limb(mesh, a, b, l1, l2, x, z, yaw) {
  axis.subVectors(b, a)
  const d = Math.max(axis.length(), 0.001)
  axis.divideScalar(d)
  bend.set(x, 0, z)
  bend.addScaledVector(axis, -bend.dot(axis)).normalize()
  const projection = (d * d + l1 * l1 - l2 * l2) / (2 * d)
  const radius = Math.sqrt(Math.max(0, l1 * l1 - projection * projection))
  joint.copy(a).addScaledVector(axis, projection).addScaledVector(bend, radius)
  spin.setFromAxisAngle(up, yaw)
  upper.setFromUnitVectors(down, axis.subVectors(joint, a).normalize()).multiply(spin)
  lower.setFromUnitVectors(down, axis.subVectors(b, joint).normalize()).multiply(spin)
  align(mesh, joint, upper, lower)
}

export function createRider(scene, kit, powder, environment) {
  const root = new T.Group()
  scene.add(root)
  const dust = uniform(0)
  const p = positionGeometry
  const flecks = texture(powder, p.xy.add(p.z.mul(0.68)).mul(2.8)).g
  const fabric = new T.MeshStandardNodeMaterial({ roughness: 0.84 })
  const base = attribute('color', 'vec3')
  const frost = smoothstep(0.69, 0.91, flecks)
    .mul(smoothstep(0.03, 0.76, normalWorld.y))
    .mul(dust)
  fabric.colorNode = mix(base.mul(flecks.mul(0.39).add(0.76)), vec3(0.76, 0.85, 1), frost)
  // Grazing skylight on nylon helps read the far arm against a dark jacket.
  const rim = normalize(cameraPosition.sub(positionWorld)).dot(normalWorld).clamp().oneMinus().pow(3)
  fabric.emissiveNode = rim.mul(vec3(0.037, 0.057, 0.081)).add(base.mul(0.042))
  const hard = new T.MeshStandardNodeMaterial({
    roughness: 0.36,
    metalness: 0.12,
    envMap: environment,
    envMapIntensity: 0.46,
  })
  hard.colorNode = base
  const mirror = new T.MeshStandardNodeMaterial({
    roughness: 0.115,
    metalness: 0.86,
    envMap: environment,
    envMapIntensity: 2.2,
  })
  mirror.colorNode = mix(vec3(1, 0.23, 0.038), vec3(0.13, 0.57, 0.94), rim)
  const geometry = (name) => kit.getObjectByName(name).geometry
  function part(name, material = hard) {
    const mesh = new T.Mesh(geometry(name), material)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  const pack = part('Pack', fabric)
  const helmet = part('Helmet')
  const helmetTint = uniform(0)
  const enamel = hard.clone()
  enamel.colorNode = mix(
    base,
    base.mul(vec3(0.065, 0.095, 0.13)),
    helmetTint.mul(smoothstep(0.3, 0.52, base.b)),
  )
  helmet.material = enamel
  const lens = part('Lens', mirror)
  const deck = part('Board')
  const outfits = ['Ski', 'Board'].map((type, i) => {
    const torso = garment(geometry(i ? 'Anorak' : 'Jacket'), fabric, 0.035, 0.126)
    root.add(torso)
    const sides = [-1, 1].map((side) => {
      const leg = garment(geometry(type + 'Leg'), fabric, -0.45, 0.154, side, true)
      const arm = garment(geometry(type + 'Arm'), fabric, -0.3, 0.126, side)
      leg.name = type + 'Leg'
      arm.name = type + 'Arm'
      root.add(leg, arm)
      return { arm, leg }
    })
    return { torso, sides }
  })
  const sides = [-1, 1].map((side) => ({
    side,
    skiBoot: part('Boot'),
    boardBoot: part('BoardBoot'),
    glove: part('Glove', fabric),
    ski: part('Ski'),
    pole: part('Pole'),
  }))
  const hip = new T.Vector3(),
    ankle = new T.Vector3(),
    shoulder = new T.Vector3()
  const hips = new T.Vector3(),
    chest = new T.Quaternion()
  const pelvis = new T.Quaternion(),
    angles = new T.Euler()
  let airborne = 0,
    load = 0,
    follow = 0,
    landing = 0
  return function pose(s, time, motion, dt) {
    root.visible = s.board || s.skiing
    if (!root.visible) return
    const board = s.board
    const pace = clamp(s.v / 17, 0, 1)
    const edge = s.edge * 0.58 + s.steer * 0.42
    // Different response times for the feet, hips and shoulders. Let the
    // poles and trailing arm finish a swing after an edge change.
    if (!motion) airborne = load = follow = landing = 0
    load = approach(load, edge, 10, dt)
    follow = approach(follow, load, 5, dt)
    landing = approach(landing, s.compression, s.compression > landing ? 28 : 6, dt)
    airborne = approach(airborne, s.ground ? 0 : 1, 8, dt)
    const tuck = s.tuck
    const swing = load - follow
    const flex = clamp(
      0.32 * pace +
        0.4 * Math.abs(load) +
        0.37 * s.brake +
        0.78 * landing +
        0.4 * airborne +
        0.55 * tuck,
      0,
      1,
    )
    const breathe = 0.006 * Math.sin(time * 2.3) + pace * 0.007 * Math.sin(s.travel * 1.6)
    const yaw = s.contactYaw + (1 - motion) * (board ? 0.74 : -0.61)
    const [gx, gd] = grade(s.x, s.d)
    const pitch = s.ground ? Math.atan(gd * Math.cos(yaw) - gx * Math.sin(yaw)) : s.pitch
    const roll = s.ground
      ? Math.atan((gx * Math.cos(yaw) + gd * Math.sin(yaw)) * Math.cos(pitch))
      : s.roll + s.edge * 0.084
    const pressed = penetration(
      s.powder,
      1 + s.compression * 0.69,
      Math.max(s.runners[0].churn, s.runners[1].churn),
    )
    const bed = s.ground ? blanket(powderDepth(s.x, s.d)) - Math.min(pressed * 0.74, s.travel) : 0.062
    root.position.set(s.x, s.y + bed + 0.005, -s.d)
    root.rotation.set(pitch, yaw, roll, 'YXZ')
    dust.value = Math.min(1, Math.max(...s.coating) + s.powder * 0.3 + s.skid * 0.19)
    for (let i = 0; i < outfits.length; i++) {
      const visible = i === Number(board)
      outfits[i].torso.visible = visible
      for (const limb of outfits[i].sides) limb.leg.visible = limb.arm.visible = visible
    }
    const outfit = outfits[Number(board)]
    pack.visible = !board
    helmetTint.value = board ? 1 : 0
    deck.visible = board
    deck.rotation.z = -0.51 * edge * (1 - s.brake) + s.brake * 0.46
    deck.position.y = 0.128 * Math.abs(Math.sin(deck.rotation.z))

    const twist = board ? -0.71 - 0.15 * follow - 0.22 * s.brake : 0.27 * load
    const lean = board ? 0.36 + 0.18 * flex + 0.34 * tuck : 0.33 + 0.51 * flex + 0.27 * tuck
    const incline = board ? -0.44 * load + 0.12 * s.brake : -0.245 * load
    hips.set(
      (board ? -0.087 - 0.114 * s.brake : 0) + load * (board ? 0.385 : 0.415) - 0.024 * s.brush,
      (board ? 0.912 : 0.935) - flex * 0.285 + breathe,
      board ? -0.02 + 0.091 * s.brake : 0.124 + 0.12 * flex,
    )
    // Lean along the chest's local forward axis, then bank across the piste.
    chest.setFromEuler(angles.set(-lean, twist, incline, 'ZYX'))
    pack.position.copy(hips)
    pack.quaternion.copy(chest)
    pelvis.setFromEuler(
      angles.set(-0.035 - 0.12 * tuck, board ? -1.43 : 0.06 * load, -0.09 * load, 'ZYX'),
    )
    axis.set(0, 0.035, 0).applyQuaternion(chest).add(hips)
    align(outfit.torso, axis, chest, pelvis)
    helmet.position.set(0, 0.535, -0.067).applyQuaternion(chest).add(hips)
    helmet.rotation.set(
      0.036 - 0.1 * flex + 0.14 * tuck,
      -0.32 * s.steer - (board ? 0.19 + 0.76 * s.brake : 0),
      -0.09 * follow,
      'YXZ',
    )
    lens.position.copy(helmet.position)
    lens.quaternion.copy(helmet.quaternion)
    for (let i = 0; i < 2; i++) {
      const { side, skiBoot, boardBoot, glove, ski, pole } = sides[i]
      const boot = board ? boardBoot : skiBoot
      skiBoot.visible = !board
      boardBoot.visible = board
      const { leg, arm } = outfit.sides[i]
      const inside = load * side
      ski.visible = pole.visible = !board
      if (board) {
        boot.position.set(0, deck.position.y, side * 0.298)
        boot.rotation.set(0, -Math.PI / 2 - side * 0.27, deck.rotation.z, 'ZXY')
      } else {
        ski.position.set(s.spacing * side, 0.024 * Math.abs(edge), -0.093 * inside)
        ski.rotation.set(0, side * s.wedge, -edge * 0.49, 'YXZ')
        boot.position.copy(ski.position)
        boot.rotation.copy(ski.rotation)
      }
      hip
        .set(side * 0.097, 0, 0)
        .applyQuaternion(pelvis)
        .add(hips)
      ankle.set(0, 0.148, 0.018).applyQuaternion(boot.quaternion).add(boot.position)
      limb(
        leg,
        hip,
        ankle,
        0.45,
        0.43,
        board ? 1 : side * 0.035 + edge * 0.51,
        board ? side * 0.56 : -1,
        board ? -1.45 - side * 0.16 : 0.08 * load,
      )
      const seat = leg.skeleton.bones[3]
      seat.position.copy(hip)
      seat.quaternion.copy(pelvis)
      shoulder
        .set(side * 0.204, 0.413, 0)
        .applyQuaternion(chest)
        .add(hips)
      const reach = 0.343 + 0.102 * Math.abs(load) + 0.065 * airborne
      const wave = 0.027 * Math.sin(s.travel * 0.52 + side) + 0.012 * Math.sin(3 * time)
      if (board) {
        glove.position.set(
          0.149 - side * 0.166 + 0.13 * swing - 0.082 * load,
          -0.343 - side * 0.037 - 0.113 * inside + 0.061 * pace + wave,
          side * reach + 0.08 * swing,
        )
      } else {
        glove.position.set(
          side * (0.138 + 0.14 * Math.abs(load) + 0.105 * airborne),
          -0.36 - 0.062 * inside + 0.074 * pace + wave,
          -0.31 + 0.088 * inside + 0.18 * side * swing - 0.06 * pace,
        )
      }
      // Bring the skier's hands together in front of the chin. A boarder
      // folds over the lead knee with the trailing hand alongside the hip.
      if (board) {
        axis.set(0.13, -0.36, -0.17)
        if (side > 0) axis.set(0.03, -0.405, 0.225)
      } else {
        axis.set(-side * 0.087, -0.108, -0.34)
      }
      glove.position.lerp(axis, tuck)
      // Keep the target within reach even during a hard reversal.
      glove.position.clampLength(0, 0.562).add(shoulder)
      limb(
        arm,
        shoulder,
        glove.position,
        0.3,
        0.27,
        board ? -0.8 : side * (0.32 - 0.28 * tuck),
        board ? side * 0.62 : 1,
        twist,
      )
      glove.scale.x = -side
      glove.rotation.set(-0.38, twist, side * 0.29)
      if (board) {
        // Relax the fingers along the forearm instead of holding a pole grip.
        glove.quaternion.slerp(arm.skeleton.bones[2].quaternion, 0.78)
      } else {
        pole.position.copy(glove.position)
        const trail = Math.acos(clamp(pole.position.y / (1.15 * Math.cos(0.12)), 0.22, 0.996))
        const angle = trail + 0.121 * pace + 0.05 * inside + 0.09 * side * swing
        pole.rotation.set(
          -angle - tuck * (1.43 - angle),
          side * (0.15 + 0.052 * tuck) - 0.23 * follow,
          side * 0.12,
          'YXZ',
        )
      }
    }
  }
}
