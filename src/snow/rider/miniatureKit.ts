import * as T from 'three/webgpu'
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js'
import { random } from '../../shared/math.ts'

// Grow very short wisps on the bind mesh. They inherit the same dye and
// skin weights as the coat, even when an elbow twists through the light.
function* fleece(source: T.BufferGeometry, count: number) {
  const g = source.clone()
  const rand = random(9674)
  // MeshSurfaceSampler.setRandomGenerator is missing from @types/three.
  const sampler = new MeshSurfaceSampler(new T.Mesh(g, [])) as MeshSurfaceSampler & {
    setRandomGenerator(fn: () => number): void
  }
  sampler.setRandomGenerator(rand)
  sampler.build()
  const point = new T.Vector3(),
    normal = new T.Vector3(),
    color = new T.Color()
  const strand = new T.Vector3(),
    across = new T.Vector3()
  const start = g.attributes.position.count
  const vertices = start + 3 * count
  const positions = new Float32Array(vertices * 3)
  const normals = new Float32Array(vertices * 3)
  const colors = new T.BufferAttribute(new Uint16Array(vertices * 4), 4, true)
  // One triangle per fibre, wound both ways. The regular fabric stays
  // single-sided, including in the shadow pass.
  const original = g.index!
  const indices = new Uint16Array(original.count + count * 6)
  positions.set(g.attributes.position.array)
  normals.set(g.attributes.normal.array)
  colors.array.set(g.attributes.color.array)
  indices.set(original.array)
  for (let i = 0; i < count; i++) {
    if (i && i % 512 === 0) yield
    sampler.sample(point, normal, color)
    strand
      .set(rand() - 0.5, rand() - 0.53, rand() - 0.5)
      .add(normal)
      .normalize()
    across.crossVectors(strand, normal).setLength(0.0011 + rand() * 0.0019)
    const length = 0.004 + rand() ** 2 * 0.012
    const k = start + i * 3
    point.addScaledVector(across, -1).toArray(positions, 3 * k)
    point.addScaledVector(across, 2).toArray(positions, 3 * k + 3)
    point
      .sub(across)
      .addScaledVector(strand, length)
      .toArray(positions, 3 * k + 6)
    for (let j = 0; j < 3; j++) {
      if (j === 2) color.multiplyScalar(1.39)
      colors.setXYZW(k + j, Math.min(1, color.r), Math.min(1, color.g), Math.min(1, color.b), 1)
      const direction = j === 2 ? strand : normal
      direction.toArray(normals, 3 * (k + j))
    }
    indices.set([k, k + 1, k + 2, k + 2, k + 1, k], original.count + i * 6)
  }
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  g.setAttribute('normal', new T.BufferAttribute(normals, 3))
  g.setAttribute('color', colors)
  g.setIndex(new T.BufferAttribute(indices, 1))
  g.boundingBox = g.boundingSphere = null
  return g
}

const garments = new Map([
  ['Jacket', 6200],
  ['Anorak', 6200],
  ['SkiArm', 1620],
  ['BoardArm', 1620],
])
const prepared = new WeakMap<T.BufferGeometry, T.BufferGeometry>()

// Prepare the nap in small chunks before the synchronous rig builder runs.
export async function prepareFleece(kit: T.Object3D, pause: () => Promise<void>) {
  for (const [name, count] of garments) {
    const mesh = kit.getObjectByName(name)
    if (!(mesh instanceof T.Mesh) || prepared.has(mesh.geometry)) continue
    const steps = fleece(mesh.geometry, count)
    let step = steps.next()
    while (!step.done) {
      await pause()
      step = steps.next()
    }
    prepared.set(mesh.geometry, step.value)
    await pause()
  }
}

export function miniatureKit(name: string, source: T.BufferGeometry) {
  const count = garments.get(name)
  if (!count) return source
  const ready = prepared.get(source)
  if (ready) {
    prepared.delete(source)
    return ready
  }
  const steps = fleece(source, count)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}
