import { inPark } from './park.ts'
import { RiderMotion } from './riderMotion.ts'
import { miniatureKit } from './miniatureKit.ts'
import type { ArtStyle } from '../shared/art.ts'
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
  normalFlat,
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
import { clamp, approach, smooth, mix as blend } from '../shared/math.ts'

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
  seatBlend?: readonly [number, number],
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
    if (seatBlend) {
      const seat = T.MathUtils.smoothstep(pos.getY(i), seatBlend[0], seatBlend[1])
      weights[i * 4] -= seat
      indices[i * 4 + 2] = 3
      weights[i * 4 + 2] = seat
    }
  }
  geometry.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
  const mesh = new T.SkinnedMesh(geometry, material)
  const bones = [new T.Bone(), new T.Bone(), new T.Bone()]
  if (seatBlend) bones.push(new T.Bone())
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
  vertical = 0,
) {
  axis.subVectors(b, a)
  const d = Math.max(axis.length(), 0.001)
  axis.divideScalar(d)
  bend.set(x, vertical, z)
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
  style: ArtStyle = 'original',
  role: 'player' | 'rival' = 'player',
) {
  const root = new T.Group()
  scene.add(root)
  // Powder shed by a tree stays on the shoulder that brushed it.
  // Project onto the rider's lateral axis even as the arms and head turn.
  const coating = uniform(new T.Vector2())
  const lateral = uniform(new T.Vector4())
  const sideMask = smoothstep(-0.115, 0.115, positionWorld.xz.sub(lateral.xy).dot(lateral.zw))
  const dust = mix(coating.x, coating.y, sideMask)
  const miniature = style === 'miniature'
  const poly = style === 'poly'
  const p = positionGeometry
  const flecks = texture(powder, p.xy.add(p.z.mul(0.68)).mul(2.8)).g
  const weave = texture(detail, p.xy.add(p.z.mul(0.57)).mul(2.55))
  const fibre = weave.gb.sub(0.5)
  const fabric = new T.MeshStandardNodeMaterial({ roughness: 0.84 })
  const base = dye(attribute('color', 'vec3'))
  const frost = smoothstep(0.594, 0.886, flecks)
    .mul(smoothstep(-0.21, 0.75, normalWorld.y))
    .mul(dust)
  fabric.colorNode = mix(
    base.mul(flecks.mul(0.39).add(0.72).add(weave.r.mul(0.135))),
    vec3(0.78, 0.87, 1),
    frost,
  )
  fabric.roughnessNode = weave.r.mul(0.29).add(0.651)
  fabric.normalNode = normalize(normalView.add(vec3(fibre.x, fibre.y, 0).mul(0.147)))
  // Grazing skylight on nylon helps read the far arm against a dark jacket.
  const rim = normalize(cameraPosition.sub(positionWorld))
    .dot(normalWorld)
    .clamp()
    .oneMinus()
    .pow(3)
  fabric.emissiveNode = rim.mul(vec3(0.037, 0.057, 0.081)).add(base.mul(0.042))
  // Anchor the reflective stripe to the unskinned jacket. Its folds follow
  // the waist bones and it stays clear of the pack and sleeve materials.
  if (style !== 'original') {
    const edge = rim.mul(vec3(0.35, 0.16, 0.069)).mul(air?.sun ?? 1)
    fabric.emissiveNode = edge.add(base.mul(0.123))
    if (miniature) {
      const nap = texture(detail, p.xy.add(p.z.mul(0.58)).mul(0.683))
      const plush = nap.a.mul(0.649).add(nap.g.mul(0.492)).add(0.473)
      const sun = air?.sun ?? 1
      const side = air ? air.direction.x.mul(10).clamp(-1, 1) : -1
      const warm = normalWorld.x.mul(side).mul(0.5).add(0.5)
      const grazing = warm
        .pow(10)
        .mul(0.299)
        .add(rim.mul(warm.pow(3.9)).mul(0.982))
        .mul(sun)
        .mul(smoothstep(-0.925, -0.277, normalWorld.y))
      fabric.colorNode = fabric.colorNode.mul(plush).mul(vec3(1.026, 0.829, 0.707))
      fabric.emissiveNode = base
        .mul(0.084)
        .mul(plush)
        .add(vec3(0.007, 0.006, 0.009).mul(sun))
        .add(
          grazing
            .mul(vec3(1, 0.53, 0.318))
            .mul(smoothstep(0.019, 0.35, base.r).mul(0.33).add(0.67))
            .mul(plush),
        )
    }
  }
  if (poly) {
    // Compute face normals only in the fragment shader. Skinning and
    // shadow bias still need the mesh normals in the vertex shader.
    fabric.normalNode = normalFlat
    fabric.roughnessNode = null
    fabric.colorNode = mix(base, vec3(0.75, 0.94, 1), smoothstep(0.39, 0.52, frost))
    const sunlight = air?.sun ?? 1
    fabric.emissiveNode = base.mul(0.19).add(
      vec3(0.12, 0.085, 0.065)
        .mul(smoothstep(0.47, 0.83, rim))
        .mul(sunlight),
    )
  }
  const raceStripe = style === 'painterly' || style === 'original' || poly
  const jacket = raceStripe ? fabric.clone() : fabric
  if (raceStripe) {
    const chevron = p.y.add(p.x.abs().mul(0.34))
    const band = poly
      ? smoothstep(0.018, 0.022, chevron.sub(0.028).abs()).mul(
          smoothstep(0.006, 0.009, chevron.add(0.014).abs()),
        )
      : style === 'original'
        ? smoothstep(0.011, 0.018, p.y.sub(0.083).add(p.x.abs().mul(0.28)).abs())
        : smoothstep(0.016, 0.023, p.y.abs())
    jacket.colorNode = mix(vec3(0.96, 0.88, 0.7), fabric.colorNode, band)
    jacket.emissiveNode = rim
      .mul(vec3(0.39, 0.16, 0.055))
      .add(base.mul(0.13))
      .add(band.oneMinus().mul(0.22))
  }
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
  hard.colorNode = mix(base, vec3(0.71, 0.83, 0.97), miniature ? crust.mul(0.56) : crust)
  if (miniature) {
    const edge = rim.mul(air?.sun ?? 1).mul(vec3(0.172, 0.094, 0.044))
    hard.colorNode = hard.colorNode.mul(weave.a.mul(0.55).add(0.42))
    hard.emissiveNode = edge
  }
  hard.roughnessNode = weave.r.mul(0.186).add(0.254).add(crust.mul(0.46))
  if (poly) {
    hard.normalNode = normalFlat
    hard.roughnessNode = null
  }
  const shovel = uniform(0)
  const equipment = hard.clone()
  if (role === 'player') {
    // A loaded ski flexes upwards in front of the toe piece as the
    // blade pushes a bow of loose powder ahead of the binding.
    const flex = smoothstep(0.164, 0.786, p.z.negate())
    equipment.positionNode = p.add(vec3(0, flex.mul(shovel), 0))
  }
  const packed = smoothstep(0.73, 0.94, flecks)
    .mul(smoothstep(0.12, 0.78, normalWorld.y))
    .mul(dust.add(0.17))
    .clamp()
  equipment.colorNode = mix(base, vec3(0.81, 0.9, 0.99), packed)
  equipment.roughnessNode = weave.r.mul(0.13).add(0.172).add(packed.mul(0.63))
  if (style !== 'original') {
    const tip = smoothstep(0.21, 0.26, p.z).mul(smoothstep(0.632, 0.679, p.z).oneMinus())
    equipment.colorNode = mix(equipment.colorNode, vec3(0.98, 0.91, 0.86), tip.mul(0.16))
    const skiLight = mix(
      base.mul(miniature ? 0.047 : 0.21),
      miniature ? vec3(0.164, 0.093, 0.067) : vec3(0.25, 0.23, 0.21),
      smoothstep(0.29, 0.67, base.b).max(tip),
    )
    equipment.emissiveNode = skiLight
    if (miniature) {
      const grit = texture(detail, p.xz.mul(0.62))
      const drift = smoothstep(0.31, 0.79, texture(powder, p.xz.mul(1.64)).r)
      const wood = smoothstep(0.75, 0.768, p.z)
      const cap = smoothstep(0.04, 0.68, p.z).mul(smoothstep(0.83, 0.963, p.z).oneMinus())
      equipment.colorNode = mix(equipment.colorNode, vec3(1, 0.819, 0.65), cap.mul(0.94))
      const width = smoothstep(0.041, 0.067, p.x.abs())
      const heel = smoothstep(0.15, 0.54, p.z)
      equipment.colorNode = equipment.colorNode
        .mul(vec3(0.92, 0.721, 0.63))
        .mul(grit.a.mul(1.24).add(0.432))
        .mul(width.mul(-0.721).add(1))
        .mul(heel.mul(0.67).add(0.33))
      equipment.colorNode = mix(equipment.colorNode, vec3(0.236, 0.071, 0.027), wood)
      const crystals = smoothstep(0.719, 0.899, grit.g.mul(0.57).add(drift.mul(0.43)))
        .mul(normalWorld.y.clamp())
        .mul(wood.oneMinus())
        .mul(dust.add(0.34).clamp())
        .mul(air?.sun ?? 1)
      equipment.emissiveNode = mix(
        skiLight
          .mul(grit.r.mul(0.81).add(0.55))
          .mul(heel.mul(0.86).add(0.14))
          .mul(drift.mul(0.87).add(0.53)),
        vec3(0.1, 0.031, 0.012),
        wood,
      ).add(crystals.mul(vec3(0.845, 0.91, 1.05)))
    }
  }
  // Racing chevrons on the running surface. Keep the steel edges,
  // curved tips and painted topsheets clear of the base print.
  const print = smoothstep(0.002, 0.012, p.y)
    .oneMinus()
    .mul(smoothstep(0.55, 0.61, p.z.abs()).oneMinus())
  const chevron = p.z.sub(p.x.abs().mul(0.89)).add(0.17)
  const stripe = smoothstep(0.048, 0.059, chevron.abs())
    .oneMinus()
    .max(smoothstep(0.019, 0.03, chevron.add(0.15).abs()).oneMinus())
  const color = mix(
    vec3(0.016, 0.07, 0.125),
    vec3(0.01, 0.61, 0.59),
    smoothstep(0.07, 0.08, chevron),
  )
  const graphic = mix(color, vec3(1, 0.7, 0.19), stripe)
  equipment.colorNode = mix(equipment.colorNode, graphic, print)
  equipment.emissiveNode = mix(
    (equipment.emissiveNode as T.Node<'vec3'> | null) ?? vec3(0),
    graphic.mul(0.19),
    print,
  )
  const mirror = new T.MeshStandardNodeMaterial({
    roughness: 0.115,
    metalness: 0.86,
    envMap: environment,
    envMapIntensity: miniature ? 0.92 : 1.21,
  })
  mirror.colorNode = miniature
    ? mix(vec3(0.39, 0.074, 0.018), vec3(0.057, 0.17, 0.36), rim)
    : mix(
        mix(vec3(0.75, 0.055, 0.009), vec3(1, 0.29, 0.029), smoothstep(0.072, 0.145, p.y)),
        vec3(0.076, 0.186, 0.46),
        smoothstep(0.128, 0.181, p.y).max(rim),
      )
  const geometry = (name: string) => {
    const source = modelMesh(kit, name).geometry
    return miniature && role === 'player' ? miniatureKit(name, source) : source
  }
  function part(name: string, material = hard) {
    const mesh = new T.Mesh(geometry(name), material)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  const pack = part('Pack', fabric)
  if (miniature) pack.scale.set(0.942, 1.015, 0.922)
  else if (style !== 'original') pack.scale.set(0.96, 0.79, 0.85)
  const packFit = pack.scale.clone()
  const helmet = part('Helmet')
  if (style !== 'original' && !miniature) helmet.scale.setScalar(1.08)
  const helmetTint = uniform(0)
  const enamel = hard.clone()
  enamel.colorNode = mix(
    base,
    base.mul(vec3(0.065, 0.095, 0.13)),
    helmetTint.mul(smoothstep(0.3, 0.52, base.b)),
  )
  if (poly) {
    const stripe = smoothstep(0.011, 0.014, p.x.abs().sub(0.034).abs()).oneMinus()
    const paint = mix(vec3(0.023, 0.052, 0.124), vec3(1, 0.562, 0.076), stripe)
    enamel.colorNode = mix(enamel.colorNode, paint, smoothstep(0.046, 0.057, p.y))
    enamel.emissiveNode = paint.mul(0.17).mul(smoothstep(0.046, 0.057, p.y))
  }
  if (style === 'original') {
    // Twin racing stripes in helmet space, clear of the strap and goggles.
    const stripe = smoothstep(0.007, 0.01, p.x.abs().sub(0.032).abs())
      .oneMinus()
      .mul(smoothstep(0.117, 0.131, p.y))
    enamel.colorNode = mix(enamel.colorNode, vec3(0.96, 0.18, 0.032), stripe)
    enamel.emissiveNode = rim.mul(vec3(0.085, 0.12, 0.161))
  }
  enamel.colorNode = mix(enamel.colorNode, vec3(0.81, 0.91, 1), frost)
  if (miniature) {
    enamel.emissiveNode = rim
      .mul(vec3(0.329, 0.224, 0.118))
      .mul(air?.sun ?? 1)
      .mul(weave.r.mul(0.76).add(0.69))
    enamel.roughness = 0.23
  }
  const spill = floodLight(air)
  for (const m of [fabric, hard, equipment, enamel]) {
    m.emissiveNode = (m.colorNode as T.Node<'vec3'>)
      .mul(spill)
      .add((m.emissiveNode as T.Node<'vec3'> | null) ?? vec3(0))
  }
  helmet.material = enamel
  const lens = part('Lens', mirror)
  lens.scale.copy(helmet.scale)
  const guardShell = part('MotorGuard', hard)
  guardShell.scale.copy(helmet.scale)
  const deck = part('Board', equipment)
  const outfits = ['Ski', 'Board'].map((type, i) => {
    // A higher waist blend lets the coat drape over the seat. Each
    // trouser half follows the pelvis above its last independent fold.
    const fitted = miniature && type === 'Ski'
    const seatBlend: [number, number] = fitted ? [-0.289, -0.18] : [-0.23, -0.038]
    const torso = garment(
      geometry(i ? 'Anorak' : 'Jacket'),
      i && style !== 'original' && !poly ? fabric : jacket,
      0.035,
      fitted ? 0.192 : 0.126,
    )
    torso.name = i ? 'Anorak' : 'Jacket'
    root.add(torso)
    const pants = geometry(type + 'Leg')
    const sleeve = geometry(type + 'Arm')
    const sides = [-1, 1].map((side) => {
      const leg = garment(pants, fabric, -0.45, 0.154, side, seatBlend)
      const arm = garment(sleeve, fabric, -0.3, 0.126, side)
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
    pole: part('Pole', miniature ? enamel : hard),
  }))
  for (const { skiBoot, ski } of sides) {
    if (miniature) skiBoot.scale.set(0.793, 0.921, 0.889)
    if (style !== 'original') ski.scale.set(miniature ? 0.97 : 1.05, 1, miniature ? 1 : 1.035)
  }
  const groundNormal = new T.Vector3()
  const localUp = new T.Vector3()
  const poleTip = new T.Vector3()
  const shaft = miniature ? 1.12 : 1.15
  const hip = new T.Vector3(),
    ankle = new T.Vector3(),
    shoulder = new T.Vector3(),
    gripPoint = new T.Vector3(),
    knee = new T.Vector3()
  const hips = new T.Vector3(),
    chest = new T.Quaternion()
  const pelvis = new T.Quaternion(),
    angles = new T.Euler()
  let response = new RiderMotion()
  let previous: Sled | undefined
  let airborne = 0,
    load = 0,
    follow = 0,
    extension = 0,
    landing = 0
  return function pose(s: Sled, time: number, motion: number, dt: number, vehicle?: T.Object3D) {
    const motor = s.motor
    const board = s.board
    const miniatureSkier = miniature && s.skiing
    const pace = clamp(s.v / 17, 0, 1)
    const air = s.air
    // Legs tip the skis first. The pelvis rolls through the turn and
    // the pole hands trail behind it as the new outside foot loads.
    // After a 180 the rig faces the other way. Keep the loaded edge on
    // the same side of the trail as the snow contact and spray.
    const stanceSign = air.switchStance ? -1 : 1
    const pivoting = s.revert.release
    const skid = Math.abs(s.slide)
    const steel = stanceSign * s.brakeEdge
    const edge =
      (1 - 2 * s.switchWeight) *
      (s.edge * 0.48 + s.steer * 0.52) *
      (1 - 0.78 * airborne) *
      (1 - smooth(skid / 0.65)) *
      (1 - pivoting)
    const coil = s.coil ?? 0
    const counter = air.windup * 0.35 + air.lead * 0.28 - air.shift * 0.85

    // Different response times for the feet, hips and shoulders. Let the
    // poles and trailing arm finish a swing after an edge change.
    if (previous !== s || !motion) {
      airborne = load = follow = landing = extension = 0
      if (previous) response = new RiderMotion()
    }
    previous = motion ? s : undefined
    const [gx, gd] = grade(s.x, s.d, s.ground && !motor)
    if (motion && role === 'player') response.update(s, gx, gd, dt)
    const { absorb, lift, guard, balance, crosswind, look } = response
    // The binding frame stays fixed on the rider. Transfer the leading
    // knee and shoulder across it as the other end comes downhill.
    const switched = response.switchLook
    const lead = 1 - 2 * switched
    const open = s.skiing ? switched * air.switchShoulder * (1 - s.fall) : 0
    const stride = s.stride
    const push = motion * stride.effort
    const transfer = motion * stride.swing
    const step = motion * stride.reach
    const rise = motion * stride.rise
    const brace = Math.abs(guard)
    const correction = stanceSign * (0.12 * crosswind + 0.16 * guard + 0.095 * balance)
    extension = approach(extension, air.extension, air.extension > extension ? 24 : 10, dt)
    const crouch = s.tumble.crouch
    const flinch = (motor ? s.tumble.strike : s.tumble.fold) * s.fall
    const spread = extension + response.recovery + 0.51 * flinch
    load = approach(load, edge, motor ? 15 : board ? 8.7 : 10.2, dt)
    follow = approach(follow, load, motor ? 6.5 : 5.7, dt)
    landing = approach(landing, s.compression, s.compression > landing ? (motor ? 28 : 11) : 6, dt)
    airborne = approach(airborne, s.ground ? 0 : air.jumping ? 1 : 0.21, 8, dt)
    // Separate leg compression from the aerodynamic tuck. A rider
    // held forward still extends at release and reaches for the landing.
    const downhill =
      s.tuck *
      (1 - push) *
      (1 - crouch) *
      (1 - s.fall) *
      (1 - pivoting) *
      (1 - 0.57 * Math.abs(open))
    const braking = response.stop
    const pivot = stanceSign * response.slide
    const bite = stanceSign * response.brakeEdge
    const hockey = s.skiing ? pivot : 0
    const wedge = s.wedgePressure
    const heels = board ? Math.max(0, bite) : 0
    const toes = board ? Math.max(0, -bite) : 0
    const moving = smooth(Math.hypot(s.v, s.vx) / 6)
    // Briefly unweight to free the tails, absorb the edge set with
    // the knees, then relax into a balanced stance at rest.
    const unweight = Math.max(0, skid - Math.abs(pivot))
    const settle = Math.abs(bite) * moving
    // Extend slightly as the old edge unloads, then bend the
    // outside leg again as pressure builds across the new edge.
    const release = !motor && s.ground ? Math.abs(load - edge) * (1 - Math.abs(edge)) : 0
    const tuck = downhill * (1 - airborne) * (1 - 0.73 * landing) + air.tuck * 0.83
    const swing = load - follow
    // Toe turns reach down the fall line. On heels, sit back over the
    // highbacks and lower the leading glove towards the snow.
    const carve = board ? pace * (1 - airborne) * (1 - s.fall) : 0
    const toeSide = carve * smooth((load - 0.22) / 0.74)
    const heelSide = carve * smooth((-load - 0.22) / 0.74)
    const settlePivot = smooth((s.revert.phase - 0.5) / 0.29) * smooth((1 - s.revert.phase) / 0.21)
    const stance =
      0.29 * settlePivot -
      0.16 * pivoting +
      0.13 * Math.abs(open) +
      0.32 * pace +
      0.19 * absorb +
      0.14 * brace +
      0.06 * Math.abs(crosswind) +
      0.35 * Math.abs(load) +
      0.13 * heelSide +
      0.36 * s.slash +
      0.24 * braking +
      0.18 * wedge +
      0.14 * heels +
      0.31 * settle -
      0.5 * unweight -
      0.29 * release +
      (style === 'original' || board ? 0.48 : 0.58) * downhill +
      (board ? 0.54 : 0.43) * push -
      (board ? 0.41 : 0.31) * rise
    const flex = clamp(
      stance * (1 - airborne) +
        airborne * (0.23 + 0.78 * air.tuck - 0.13 * extension) +
        0.78 * landing +
        0.56 * coil +
        (motor ? 0.23 : 0.42) * s.fall +
        0.88 * crouch +
        0.84 * flinch,
      0,
      1,
    )
    const breathe = 0.006 * Math.sin(time * 2.3) + pace * 0.004 * Math.sin(s.travel * 0.71)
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
      s.skiing && s.ground
        ? 0.012 + s.brake * 0.047 + Math.abs(s.edge) * 0.019 + s.powder * 0.035
        : 0
    const bed = s.ground
      ? blanket(powderDepth(s.x, s.d)) - Math.min(pressed * 0.74, s.travel)
      : 0.062
    root.position.set(s.x, s.y + bed + 0.005, -s.d)
    root.rotation.set(
      pitch,
      yaw + (s.grind && s.board ? 0.94 : 0),
      roll + (s.grind ? s.balance * 0.21 : 0),
      'YXZ',
    )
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
    const outfit = outfits[Number(board)]
    // A compact backcountry pack sits below the anorak hood. Keep
    // park riders unencumbered and restore the ski fit on kit changes.
    pack.visible = !board || !inPark
    pack.scale.copy(packFit)
    if (board) pack.scale.multiply(axis.set(1.03, 0.86, 1.03))
    helmetTint.value = board || motor || style !== 'original' ? 1 : 0
    deck.visible = board
    // Move the equipment first. Both bindings, the grabbing wrist and
    // the knee bend all use the same local frame, even riding switch.
    const hand = s.grabSide
    const hold = smooth(s.grab)
    const fold = air.tuck * airborne
    const rollEdge = -0.51 * edge + steel * (0.32 + 0.21 * moving + 0.065 * heels)
    const tweak = -hand * 0.96 * hold
    deck.rotation.set(
      0.12 * hold + 0.088 * fold,
      tweak,
      rollEdge * (1 - hold) + hand * 0.83 * hold,
      'YXZ',
    )
    deck.position.set(
      hand * 0.11 * hold,
      0.128 * Math.abs(Math.sin(rollEdge)) + 0.155 * hold + 0.086 * fold,
      0.32 * hold,
    )
    if (board && push) {
      // Rock over a contact just inside the upturned nose or tail.
      // Both boots follow the rigid bindings even when riding switch.
      deck.rotation.x += 0.218 * stride.rock * motion
      deck.rotation.y += stride.boardYaw * motion
      deck.position.y += 0.123 * rise
      deck.position.x -= 0.084 * rise
      deck.position.z -= 0.056 * step
    }
    const sprawl = s.fall * s.tumble.side * (air.switchStance ? -1 : 1)
    const unwind = s.slash * load - 0.91 * sprawl
    if (!board && !motor) {
      for (const { side, ski } of sides) {
        const taken = side === hand ? hold : 0
        const foot = motion * stride.lift(side)
        const cant = steel * (0.32 + 0.24 * moving) + side * 0.16 * wedge
        ski.position.set(
          (s.spacing - 0.082 * air.tuck + 0.061 * hold + motion * stride.spread(side)) * side,
          0.024 * Math.abs(edge) +
            0.055 * Math.abs(Math.sin(cant)) +
            side * lift * stanceSign +
            0.078 * fold +
            0.088 * hold +
            0.14 * taken +
            foot,
          side * (s.stagger - 0.093 * load) +
            side * (0.081 * air.tuck + 0.18 * sprawl) -
            0.115 * taken +
            motion * stride.skateBack(side),
        )
        ski.rotation.set(
          0.12 * fold - 0.32 * taken + 0.55 * foot,
          side * (s.wedge + 0.19 * s.fall) + 0.2 * tweak + motion * stride.skateYaw(side),
          cant - edge * 0.49 + side * 0.56 * taken - side * 0.73 * foot,
          'YXZ',
        )
      }
    }
    const heldGear = board ? deck : sides[hand > 0 ? 1 : 0].ski
    if (hold) {
      // Wrist just above the steel edge, between the bindings on a
      // board or outside and behind the heel piece for a ski safety.
      if (board) gripPoint.set(hand * 0.149, 0.061, hand * 0.05)
      else gripPoint.set(hand * 0.069, 0.075, 0.2)
      gripPoint.multiply(heldGear.scale).applyQuaternion(heldGear.quaternion).add(heldGear.position)
    }
    const twist = motor
      ? -0.1 * load + counter * 0.24
      : (board
          ? -Math.PI / 2 +
            lead *
              (0.86 - 0.15 * follow - 0.62 * heels - 0.48 * toes - 0.17 * heelSide + 0.12 * toeSide)
          : 0.18 * load + 0.13 * follow - 0.96 * hockey * (1 - switched) - 1.27 * open) +
        counter +
        0.51 * unwind +
        tweak * (board ? 0.59 : 0.2) +
        (board ? -0.34 * transfer + 0.18 * step : 0.31 * step - 0.11 * transfer)
    const lean = motor
      ? 0.36 + 0.13 * pace + 0.13 * s.throttle + 0.085 * landing + 0.115 * coil - 0.11 * air.look
      : board
        ? 0.36 +
          0.18 * flex +
          0.16 * toeSide -
          0.074 * heelSide -
          0.13 * toes -
          0.07 * heels +
          0.34 * tuck -
          0.17 * air.look
        : 0.33 +
          0.51 * flex -
          0.23 * Math.abs(open) -
          0.27 * Math.abs(hockey) -
          0.12 * wedge +
          (miniature ? 0.311 : 0.27) * tuck -
          0.18 * air.look
    const incline = motor
      ? -0.24 * load
      : board
        ? -0.44 * load + 0.13 * heels - 0.16 * toes
        : -0.19 * load + 0.055 * swing + 0.085 * hockey
    hips.set(
      (board
        ? -0.087 - (0.23 + 0.075 * moving) * heels + 0.25 * toes
        : -hockey * (0.1 + 0.14 * moving)) +
        load * (board ? 0.351 : 0.366),
      (board ? 0.912 : 0.935) - flex * 0.285 + breathe,
      board
        ? -lead * (0.02 + 0.045 * moving + 0.21 * unweight)
        : 0.124 + 0.12 * flex - 0.13 * Math.abs(hockey) - 0.13 * Math.abs(open),
    )
    hips.z +=
      (board ? lead : 1) * (0.082 * s.slash - 0.066 * air.look + 0.065 * (heelSide - toeSide))
    hips.y -= response.flex
    hips.z -= 0.12 * crouch
    hips.y -= 0.05 * crouch
    hips.y += (0.59 - hips.y) * hold
    hips.z += ((board ? 0.019 : 0.13) - hips.z) * hold
    // Settle the loaded hip onto the shoulder side, independent of
    // the boarder's normal stance offset.
    hips.x *= 1 - s.fall
    hips.x += -(board ? 0.066 : 0.14) * sprawl + 0.085 * response.recovery * Math.sign(air.spin)
    if (motor)
      hips.set(
        0.146 * load,
        0.878 +
          0.091 * Math.abs(load) +
          0.081 * Math.max(0, absorb) +
          0.034 * s.throttle -
          0.035 * landing +
          breathe +
          0.078 * airborne -
          0.07 * coil,
        0.25,
      )
    // Keep the centre of mass over the contact patch while the shoulders
    // counter-rotate. On a sled the feet and grips stay on the machine.
    hips.x -= correction * (motor ? 0.19 : 0.31)
    hips.z += 0.062 * absorb
    // Move over the loaded ski before recovering the other foot. The
    // boarder moves fore and aft instead, leading the deck with the hips.
    if (board) {
      hips.x -= 0.093 * rise
      hips.z += 0.155 * transfer + 0.064 * step
      hips.y += 0.038 * rise
    } else {
      hips.x -= 0.129 * transfer + 0.038 * step
      hips.z -= 0.088 * push + 0.055 * rise
    }
    // Lean along the chest's local forward axis, then bank across the piste.
    chest.setFromEuler(
      angles.set(
        -lean -
          0.21 * hold -
          0.12 * brace -
          0.18 * crouch -
          (motor ? 0.13 * absorb : 0) -
          (board ? 0.15 * step : 0.19 * rise),
        twist - 0.092 * look + 0.16 * guard,
        incline +
          correction -
          hand * hold * 0.32 +
          (board ? 0.22 : 0.12) * transfer -
          sprawl * (0.13 + 0.36 * crouch),
        'ZYX',
      ),
    )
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
      hips.y -= 0.032 * tuck
      hips.z -= 0.082 * tuck
    }
    if (hold) {
      shoulder
        .set(hand * (miniatureSkier ? 0.153 : 0.204), miniatureSkier ? 0.448 : 0.413, 0)
        .applyQuaternion(chest)
        .add(hips)
      axis.copy(gripPoint).sub(shoulder)
      const reach = axis.length()
      if (reach > 0.55) hips.addScaledVector(axis, hold * (1 - 0.55 / reach))
    }
    pack.position.copy(hips)
    if (style !== 'original')
      pack.position.add(
        axis.set(0, miniature ? -0.099 : 0.021, miniature ? -0.015 : 0.022).applyQuaternion(chest),
      )
    if (board)
      pack.position.add(axis.set(0, 0.009 + response.flex * 0.11, 0.017).applyQuaternion(chest))
    pack.quaternion.copy(chest)
    pack.rotateZ(swing * 0.053 + response.crosswind * 0.023)
    pelvis.setFromEuler(
      angles.set(
        -0.035 - 0.12 * tuck,
        board
          ? -Math.PI / 2 + 0.14 * lead + tweak * 0.86 + 0.13 * transfer
          : 0.06 * load + tweak * 0.27 - 0.21 * step - 0.34 * hockey * (1 - switched) - 0.52 * open,
        -0.09 * load + lift * 1.45 + 0.064 * transfer,
        'ZYX',
      ),
    )
    axis.set(0, 0.035, 0).applyQuaternion(chest).add(hips)
    align(outfit.torso, axis, chest, pelvis)
    helmet.position
      .set(0, style === 'original' || board || motor ? 0.535 : miniature ? 0.527 : 0.567, -0.067)
      .applyQuaternion(chest)
      .add(hips)
    // The helmet is a sibling of the chest, not a child. Aim it in
    // the full local binding frame and limit the twist at the neck.
    const gaze = board
      ? -Math.PI / 2 + lead * (1.43 - 1.12 * heels + 0.08 * toes)
      : -2.61 * open - 1.3 * hockey * (1 - switched)
    const headYaw =
      gaze +
      0.42 * unwind -
      0.21 * look +
      0.28 * guard -
      0.16 * s.steer -
      0.085 * load +
      counter +
      air.lead * 0.38 +
      (board ? -0.12 * transfer : 0.061 * step)
    helmet.rotation.set(
      0.036 -
        0.19 * brace -
        0.095 * Math.abs(crosswind) -
        0.1 * flex +
        (miniature ? -0.024 : 0.14) * tuck +
        0.37 * air.look,
      clamp(headYaw, twist - 1.44, twist + 1.44),
      -0.09 * follow + correction * 0.51,
      'YXZ',
    )
    guardShell.visible = motor
    guardShell.position.copy(helmet.position)
    guardShell.quaternion.copy(helmet.quaternion)
    lens.position.copy(helmet.position)
    lens.quaternion.copy(helmet.quaternion)
    let clearance = 0
    if (s.fallen && !motor) {
      // Resolve support in the slope's frame after the flip, roll and
      // stance change. Transfer weight from the edge to the hip or helmet.
      groundNormal.set(-gx, 1, gd).normalize()
      localUp.copy(groundNormal).applyQuaternion(spin.copy(root.quaternion).invert())
      clearance = axis
        .set(root.position.x - s.x, root.position.y - s.y, root.position.z + s.d)
        .dot(groundNormal)
      const support = Math.max(
        (board ? 0.15 : 0.28) * Math.abs(localUp.x) + 0.8 * Math.abs(localUp.z),
        0.15 - hips.dot(localUp),
        0.17 - helmet.position.dot(localUp),
      )
      const lift = (support + bed * groundNormal.y - clearance) * smooth(s.fall * 2)
      root.position.addScaledVector(groundNormal, lift)
      clearance += lift
    }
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
            0.82 * hold,
            side * (0.56 + heelSide * 0.14 - toeSide * 0.11 - 0.27 * heels - 0.17 * toes) -
              0.09 * lead * moving * (1 - hold),
          )
          .applyQuaternion(deck.quaternion)
      } else {
        knee.set(
          side * ((miniature ? -0.024 : 0.035) - 0.2 * wedge) +
            edge * 0.41 +
            load * 0.1 -
            0.47 * steel,
          0,
          -1,
        )
        if (hold) knee.applyQuaternion(ski.quaternion)
      }
      limb(
        leg,
        hip,
        ankle,
        0.45,
        0.43,
        knee.x,
        knee.z,
        board ? -1.45 - side * 0.16 + tweak : 0.08 * load + 0.2 * tweak,
        knee.y,
      )
      const seat = leg.skeleton.bones[3]
      seat.position.copy(hip)
      seat.quaternion.copy(pelvis)
      shoulder
        .set(side * (miniatureSkier ? 0.153 : 0.204), miniatureSkier ? 0.448 : 0.413, 0)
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
          0.149 - side * lead * 0.166 + 0.13 * swing - 0.082 * load,
          -0.343 - side * lead * 0.037 - 0.113 * inside + 0.061 * pace + wave,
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
        const front = (1 - side * lead) * 0.5
        axis.set(0.03 + 0.1 * front, -0.405 + 0.045 * front, side * (0.225 - 0.055 * front))
      } else if (miniature) {
        axis.set(-side * 0.077, -0.096, -0.504)
      } else {
        axis.set(-side * 0.087, -0.108, -0.34)
      }
      glove.position.lerp(axis, tuck)
      // Widen the stance on a skid and shield the near arm.
      glove.position.y -= 0.21 * side * unwind
      glove.position.z += side * 0.18 * s.slash
      const shield = Math.max(0, guard * side)
      const reachOut = 0.11 * Math.abs(balance) + 0.07 * Math.abs(crosswind)
      glove.position.y += 0.254 * shield + reachOut + 0.062 * side * balance
      if (board) {
        glove.position.z += side * (reachOut - 0.165 * shield)
        glove.position.x -= correction
        glove.position.x += side * (0.28 * step - 0.11 * transfer)
        glove.position.y += side * (0.21 * transfer + 0.12 * step) + 0.055 * rise
        glove.position.z += 0.13 * step + side * 0.096 * push
      } else {
        glove.position.x += side * (reachOut - 0.13 * shield)
        glove.position.z -= 0.109 * shield
      }
      // Lead with the shoulders, draw the hands towards the knees and
      // spread them to arrest the rotation as the landing comes into view.
      glove.position.y += 0.12 * pivoting + 0.13 * spread - 0.13 * air.tuck + 0.085 * release
      glove.position.z -= 0.12 * crouch
      if (board) {
        // Heels sit into the highbacks, arms balancing over the toes.
        // On toes keep the chest tall, with the hands along the board.
        const leading = -side * lead
        glove.position.lerp(
          axis.set(
            0.22 + 0.07 * moving,
            -0.46 + (0.18 + leading * 0.07) * moving,
            side * (0.15 + 0.19 * moving),
          ),
          heels,
        )
        glove.position.lerp(
          axis.set(0.09, -0.48 + (0.18 - leading * 0.08) * moving, side * (0.18 + 0.26 * moving)),
          toes,
        )
      } else {
        glove.position.x += side * (0.12 * braking + 0.08 * release)
        // Keep the pole hands facing downhill as the feet turn across.
        glove.position.lerp(
          axis.set(
            side * 0.14 + (0.21 + 0.11 * moving) * hockey,
            -0.4 + 0.09 * moving + side * 0.074 * hockey,
            -0.13 + side * 0.21 * hockey,
          ),
          Math.abs(hockey),
        )
      }
      if (board) glove.position.z += side * 0.18 * spread - 0.13 * counter
      else {
        glove.position.x += side * 0.21 * spread
        glove.position.z += side * 0.17 * counter
      }
      if (!board) {
        // Open the leading hand with the shoulder. Leave room between
        // the opposite grip and the hip as the poles swing uphill.
        if (open) {
          glove.position.lerp(
            axis.set(side * 0.275 - 0.081 * open, -0.34 + 0.047 * side * open, side * 0.23 * open),
            Math.abs(open),
          )
        }
        const polePlant = side * swing * (1 - airborne)
        glove.position.y -= 0.057 * polePlant
        glove.position.z -= 0.105 * polePlant
      }
      // Fold the downhill elbow to break the fall. The free arm swings
      // across the chest, then reaches out while the feet settle.
      if (s.fallen) {
        const low = side * sprawl < 0
        // Catch the low side, then press down into the slope while
        // drawing the knees underneath. The other arm swings forward.
        if (low) {
          axis.set(side * 0.06, -0.19 - 0.16 * crouch, -0.235)
          axis.addScaledVector(localUp, -0.29 - 0.21 * crouch + 0.14 * flinch)
        } else {
          axis.set(side * 0.26, -0.14 - 0.21 * crouch, -0.33 + 0.28 * flinch)
        }
        glove.position.lerp(axis, s.fall)
      }
      if (board) {
        if (side * lead < 0) {
          glove.position.lerp(axis.set(-0.29, -0.46, side * 0.19), heelSide)
          glove.position.lerp(axis.set(0.21, -0.14, side * 0.49), toeSide)
        } else {
          glove.position.y += 0.16 * heelSide - 0.097 * toeSide
          glove.position.z += side * (0.15 * heelSide - 0.12 * toeSide)
        }
      }
      glove.position.y += response.flex * 0.85
      if (hold) {
        if (side === hand) axis.copy(gripPoint).sub(shoulder)
        else axis.set(side * 0.455, 0.17, board ? side * 0.27 : -0.21)
        glove.position.lerp(axis, hold)
      }
      // Drive the hand opposite the advancing ski. Match the height
      // of the grip to the pole length while its tip is in the snow.
      const anchor = s.skiing && push ? stride.anchor(side, s.travel) * smooth(push / 0.79) : 0
      if (s.skiing && push) {
        glove.position.lerp(axis.set(side * 0.175, -0.235, 0), push)
        glove.position.y -= 0.133 * side * transfer
        glove.position.z += side * (0.19 * transfer - 0.38 * step)
        if (anchor) {
          poleTip.set(side * 0.58, -0.018, stride.poleBack(side, s.travel))
          const dx = poleTip.x - shoulder.x - glove.position.x
          const dz = poleTip.z - shoulder.z - glove.position.z
          const height = Math.sqrt(Math.max(0, shaft * shaft - dz * dz - dx * dx))
          const wrist = poleTip.y + height - shoulder.y + (miniature ? 0.068 : 0)
          glove.position.y = blend(glove.position.y, wrist, anchor)
        }
      }
      // Keep the target within reach even during a hard reversal.
      if (s.fallen) {
        // The bracing palm stops at the snow. Solve the elbow against
        // that contact before extending the legs to rise.
        const height = clearance + shoulder.dot(localUp) + glove.position.dot(localUp)
        if (height < 0.125) glove.position.addScaledVector(localUp, 0.125 - height)
      }
      glove.position.clampLength(0, 0.562).add(shoulder)
      limb(
        arm,
        shoulder,
        glove.position,
        0.3,
        0.27,
        board ? -0.8 : side * (0.32 + (miniature ? 0.201 : 0.35) * tuck + 3.4 * tuck * push),
        board ? side * 0.62 : 1,
        twist,
        miniature && !board ? 0.041 * tuck : 0,
      )
      glove.scale.x = -side
      glove.rotation.set(-0.38, twist, side * 0.29)
      // Relax the fingers along the forearm. Once the edge is in
      // reach, roll the wrist to match the base before placing the pole.
      if (board || miniature)
        glove.quaternion.slerp(arm.skeleton.bones[2].quaternion, board ? 0.78 : 0.65 * tuck)
      if (hold && side === hand) glove.quaternion.slerp(heldGear.quaternion, hold)
      if (!board) {
        pole.position.copy(glove.position)
        if (miniature) {
          // Anchor the grip at the curled fingers, below the wrist pivot.
          pole.position.add(axis.set(0, -0.077, -0.006).applyQuaternion(glove.quaternion))
        }
        const trail = Math.acos(clamp(pole.position.y / (1.15 * Math.cos(0.12)), 0.22, 0.996))
        const angle = trail + 0.121 * pace + 0.05 * inside + 0.09 * side * swing
        const swingBack =
          angle + tuck * ((style === 'original' ? 1.43 : miniature ? 1.373 : 1.36) - angle)
        pole.rotation.set(
          -swingBack - hold * (1.65 - swingBack),
          side * (0.15 + (style === 'original' ? 0.052 : miniature ? 0.162 : 0.121) * tuck) -
            0.23 * follow -
            0.97 * hockey * (1 - switched) +
            side * 2.48 * Math.abs(open),
          side * 0.12,
          'YXZ',
        )
        if (s.fallen) {
          // Let the released shaft trail along the snow, clear of
          // the wrist that supports the rider during the push.
          axis.set(side * 0.18, -0.36, 1)
          axis.addScaledVector(localUp, -axis.dot(localUp)).normalize()
          pole.quaternion.slerp(spin.setFromUnitVectors(down, axis), s.fall)
        }
        if (push) {
          // Lift the basket behind the skier on recovery. Keep the
          // shaft rigid and pivot about the mitten, including miniature.
          const recovery = Math.max(0, -side * transfer)
          pole.rotateX(-0.43 * recovery)
          if (anchor) {
            axis.subVectors(poleTip, pole.position).normalize()
            spin.setFromUnitVectors(down, axis)
            pole.quaternion.slerp(spin, anchor)
          }
        }
        if (anchor || s.fallen || skid > 0.01 || open || pivoting) {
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
}
