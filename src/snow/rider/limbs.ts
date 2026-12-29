import * as T from 'three/webgpu'

const down = new T.Vector3(0, -1, 0)
const up = new T.Vector3(0, 1, 0)
const axis = new T.Vector3()
const bend = new T.Vector3()
const joint = new T.Vector3()
const spin = new T.Quaternion()

// Weight along the bind-pose length. The centre bone bisects the bend so
// the volume of a padded sleeve survives a deeply flexed elbow.
export function garment(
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

export function align(
  mesh: T.SkinnedMesh,
  pivot: T.Vector3,
  top: T.Quaternion,
  bottom: T.Quaternion,
) {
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
export function limb(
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
