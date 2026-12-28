import { dye } from '../game/paint.ts'
import { modelMesh } from '../shared/models.ts'
import type { Air } from './atmosphere/weather.ts'
import type { Sled } from './physics.ts'
import { floodLight } from './scenery/stands.ts'
import { rotateTrick } from './aerial.ts'
import { grip } from './snowmobile.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  mix,
  normalWorld,
  normalView,
  positionGeometry,
  positionWorld,
  cameraPosition,
  normalize,
  smoothstep,
  texture,
  uniform,
  vec3,
} from 'three/tsl'
import { blanket, grade, penetration, powderDepth } from './terrain.ts'
import { clamp, approach } from '../shared/math.ts'

const down = new T.Vector3(0, -1, 0)
const up = new T.Vector3(0, 1, 0)
const axis = new T.Vector3()
const bend = new T.Vector3()
const joint = new T.Vector3()
const spin = new T.Quaternion()

// Weight along the bind-pose length. The centre bone bisects the bend so
// the volume of a padded sleeve survives a deeply flexed elbow.
function garment(
  geometry: T.BufferGeometry,
  material: T.Material,
  pivot: number,
  span: number,
  side = 1,
  leg = false,
) {
  if (side < 0) {
    geometry = geometry.clone().scale(-1, 1, 1)
    const indices = geometry.index!.array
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

function align(mesh: T.SkinnedMesh, pivot: T.Vector3, top: T.Quaternion, bottom: T.Quaternion) {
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
function limb(
  mesh: T.SkinnedMesh,
  a: T.Vector3,
  b: T.Vector3,
  l1: number,
  l2: number,
  x: number,
  z: number,
  yaw: number,
) {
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

export function createRider(
  scene: T.Object3D,
  kit: T.Object3D,
  powder: T.Texture,
  environment: T.Texture,
  detail = powder,
  air?: Air,
) {
  const root = new T.Group()
  scene.add(root)
  const dust = uniform(0)
  const p = positionGeometry
  const flecks = texture(powder, p.xy.add(p.z.mul(0.68)).mul(2.8)).g
  const weave = texture(detail, p.xy.add(p.z.mul(0.57)).mul(2.55))
  const fibre = weave.gb.sub(0.5)
  const fabric = new T.MeshStandardNodeMaterial({ roughness: 0.84 })
  const base = dye(attribute('color', 'vec3'))
  const frost = smoothstep(0.69, 0.91, flecks)
    .mul(smoothstep(0.03, 0.76, normalWorld.y))
    .mul(dust)
  fabric.colorNode = mix(
    base.mul(flecks.mul(0.39).add(0.72).add(weave.r.mul(0.135))),
    vec3(0.78, 0.87, 1),
    frost,
  )
  fabric.roughnessNode = weave.r.mul(0.29).add(0.651)
  fabric.normalNode = normalize(normalView.add(vec3(fibre.x, fibre.y, 0).mul(0.147)))
  // Grazing skylight on nylon helps read the far arm against a dark jacket.
  const rim = normalize(cameraPosition.sub(positionWorld)).dot(normalWorld).clamp().oneMinus().pow(3)
  fabric.emissiveNode = rim.mul(vec3(0.037, 0.057, 0.081)).add(base.mul(0.042))
  const hard = new T.MeshStandardNodeMaterial({
    roughness: 0.36,
    metalness: 0.12,
    envMap: environment,
    envMapIntensity: 0.46,
  })
  const crust = smoothstep(0.78, 0.945, flecks)
    .mul(smoothstep(0.28, 0.88, normalWorld.y))
    .mul(dust.mul(0.89).add(0.12))
    .clamp()
  hard.colorNode = mix(base, vec3(0.71, 0.83, 0.97), crust)
  hard.roughnessNode = weave.r.mul(0.186).add(0.254).add(crust.mul(0.46))
  const equipment = hard.clone()
  const packed = smoothstep(0.73, 0.94, flecks)
    .mul(smoothstep(0.12, 0.78, normalWorld.y))
    .mul(dust.add(0.17))
    .clamp()
  equipment.colorNode = mix(base, vec3(0.81, 0.9, 0.99), packed)
  equipment.roughnessNode = weave.r.mul(0.13).add(0.172).add(packed.mul(0.63))
  const mirror = new T.MeshStandardNodeMaterial({
    roughness: 0.115,
    metalness: 0.86,
    envMap: environment,
    envMapIntensity: 2.2,
  })
  mirror.colorNode = mix(vec3(1, 0.23, 0.038), vec3(0.13, 0.57, 0.94), rim)
  const geometry = (name: string) => modelMesh(kit, name).geometry
  function part(name: string, material = hard) {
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
  const spill = floodLight(air)
  for (const m of [fabric, hard, equipment, enamel]) {
    m.emissiveNode = (m.colorNode as T.Node<'vec3'>)
      .mul(spill)
      .add((m.emissiveNode as T.Node<'vec3'> | null) ?? vec3(0))
  }
  helmet.material = enamel
  const lens = part('Lens', mirror)
  const deck = part('Board', equipment)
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
    ski: part('Ski', equipment),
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
  return function pose(s: Sled, time: number, motion: number, dt: number, vehicle?: T.Object3D) {
    const motor = s.motor
    const board = s.board
    const pace = clamp(s.v / 17, 0, 1)
    const air = s.air
    const edge = (s.edge * 0.58 + s.steer * 0.42) * (1 - 0.78 * airborne)
    const coil = s.coil ?? 0
    const counter = air.windup * 0.35 + air.lead * 0.28 - air.shift * 0.85
    const spread = air.extension + air.recovery + 0.55 * s.fall
    // Different response times for the feet, hips and shoulders. Let the
    // poles and trailing arm finish a swing after an edge change.
    if (!motion) airborne = load = follow = landing = 0
    load = approach(load, edge, 10, dt)
    follow = approach(follow, load, 5, dt)
    landing = approach(landing, s.compression, s.compression > landing ? 28 : 6, dt)
    airborne = approach(airborne, s.ground ? 0 : 1, 8, dt)
    // Separate leg compression from the aerodynamic tuck. A rider
    // held forward still extends at release and reaches for the landing.
    const tuck = s.tuck * (1 - airborne) * (1 - 0.73 * landing) + air.tuck * 0.83
    const swing = load - follow
    const stance = 0.32 * pace + 0.39 * Math.abs(load) + 0.37 * s.brake + 0.48 * s.tuck
    const flex = clamp(
      stance * (1 - airborne) +
        airborne * (0.23 + 0.78 * air.tuck - 0.13 * air.extension) +
        0.78 * landing +
        0.56 * coil +
        0.85 * s.fall,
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
    root.rotation.set(
      pitch,
      yaw + (s.grind && s.board ? 0.94 : 0),
      roll + (s.grind ? s.balance * 0.21 : 0),
      'YXZ',
    )
    if (!motor) rotateTrick(root, s)
    if (motor && vehicle) {
      root.position.copy(vehicle.position)
      root.quaternion.copy(vehicle.quaternion)
    }
    dust.value = Math.min(1, Math.max(...s.coating) + s.powder * 0.46 + s.skid * 0.31 + landing * 0.34)
    for (let i = 0; i < outfits.length; i++) {
      const visible = i === Number(board)
      outfits[i].torso.visible = visible
      for (const limb of outfits[i].sides) limb.leg.visible = limb.arm.visible = visible
    }
    const outfit = outfits[Number(board)]
    pack.visible = !board
    helmetTint.value = board || motor ? 1 : 0
    deck.visible = board
    deck.rotation.z = -0.51 * edge * (1 - s.brake) + s.brake * 0.46
    deck.position.y = 0.128 * Math.abs(Math.sin(deck.rotation.z))

    const twist = motor
      ? -0.1 * load + counter * 0.24
      : (board ? -0.71 - 0.15 * follow - 0.22 * s.brake : 0.27 * load) + counter
    const lean = motor
      ? 0.36 + 0.13 * pace + 0.13 * s.throttle + 0.085 * landing + 0.115 * coil - 0.11 * air.look
      : board
        ? 0.36 + 0.18 * flex + 0.34 * tuck - 0.17 * air.look
        : 0.33 + 0.51 * flex + 0.27 * tuck - 0.18 * air.look
    const incline = motor ? -0.24 * load : board ? -0.44 * load + 0.12 * s.brake : -0.245 * load
    hips.set(
      (board ? -0.087 - 0.114 * s.brake : 0) + load * (board ? 0.385 : 0.415) - 0.024 * s.brush,
      (board ? 0.912 : 0.935) - flex * 0.285 + breathe,
      board ? -0.02 + 0.091 * s.brake : 0.124 + 0.12 * flex,
    )
    hips.z -= 0.066 * air.look
    if (s.grab) {
      hips.y -= s.grab * 0.25
      hips.z += s.grab * 0.09
    }
    hips.x += 0.085 * air.recovery * Math.sign(air.spin)
    if (motor)
      hips.set(
        0.064 * load,
        0.878 +
          0.058 * Math.abs(load) +
          0.034 * s.throttle -
          0.035 * landing +
          breathe +
          0.078 * airborne -
          0.07 * coil,
        0.25,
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
      0.036 - 0.1 * flex + 0.14 * tuck + 0.37 * air.look,
      -0.32 * s.steer -
        (board ? 0.19 + 0.76 * s.brake : 0) +
        counter +
        air.lead * 0.38 +
        (air.switchStance ? 1.16 : 0),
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
      ski.visible = pole.visible = !board && !motor
      if (motor) {
        boot.position.set(side * 0.327, 0.308, 0.052)
        boot.rotation.set(0, -side * 0.066, 0)
      } else if (board) {
        boot.position.set(0, deck.position.y, side * 0.298)
        boot.rotation.set(0, -Math.PI / 2 - side * 0.27, deck.rotation.z, 'ZXY')
      } else {
        ski.position.set(
          (s.spacing - 0.082 * air.tuck) * side,
          0.024 * Math.abs(edge),
          -0.093 * inside + side * 0.081 * air.tuck,
        )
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
        motor ? side * 0.35 : board ? 1 : side * 0.035 + edge * 0.51,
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
      if (motor) {
        grip(glove.position, side, s.steering)
        limb(arm, shoulder, glove.position, 0.3, 0.27, side * 0.69, 1, twist)
        glove.scale.x = -side
        glove.rotation.set(-1.21, s.steering - side * 0.26, 0.06 * side, 'YXZ')
        continue
      }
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
      // Lead with the shoulders, draw the hands towards the knees and
      // spread them to arrest the rotation as the landing comes into view.
      glove.position.y += 0.13 * spread - 0.13 * air.tuck
      if (board) glove.position.z += side * 0.18 * spread - 0.13 * counter
      else {
        glove.position.x += side * 0.21 * spread
        glove.position.z += side * 0.17 * counter
      }
      if (side > 0 && s.grab > 0) glove.position.lerp(axis.set(0.12, -0.55, 0.12), s.grab)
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
