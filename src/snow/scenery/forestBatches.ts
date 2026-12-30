import * as T from 'three/webgpu'
import type { ArtStyle } from '../../shared/art.ts'
import { modelMesh } from '../rendering/models.ts'
import type { forestMaterials } from './forestMaterials.ts'
import type { Canopy } from './margins.ts'
import { crown } from './crowns.ts'
import { cableGeometry } from './lift.ts'
import { terminalKit } from './liftTerminal.ts'
import { inPark, mountain } from '../terrain/park.ts'
import { shadowBatch } from './shadowBatch.ts'

const capacity = 960
const dummy = new T.Object3D()

// Every attribute has one entry per instance, including batches built
// from the Blender kit and those with procedural geometry.
function attribute(geometry: T.BufferGeometry, name: string, size: number, count = capacity) {
  geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(count * size), size))
}

export function forestBatches(
  scene: T.Object3D,
  assets: T.Object3D,
  style: ArtStyle,
  materials: ReturnType<typeof forestMaterials>,
) {
  const miniature = style === 'miniature'
  const { pine, foliage, trunk, stone, winterWood, prop, coach, village } = materials
  const heaps: Record<string, T.InstancedMesh> = {}
  const model = (name: string) => modelMesh(assets, name).geometry
  function add(name: string, material: T.Material, geometry = model(name), count = capacity) {
    attribute(geometry, 'rangeWeight', 1, count)
    const mesh = new T.InstancedMesh(geometry, material, count)
    mesh.frustumCulled = false
    mesh.castShadow = name !== 'Glazing'
    mesh.receiveShadow = true
    mesh.count = 0
    scene.add(mesh)
    heaps[name] = mesh
  }

  for (const near of [true, false]) {
    for (let column = 0; column < 3; column++) {
      const geometry = crown(column, near, style)
      attribute(geometry, 'crownForm', 4)
      attribute(geometry, 'weatherMotion', 4)
      add((near ? 'Pine' : 'Far') + column, pine ?? foliage, geometry)
    }
  }
  for (const name of ['Trunk', 'Birch', 'Snag', 'Scrub']) {
    const geometry = model(name)
    attribute(geometry, 'weatherMotion', 4)
    add(name, name === 'Birch' || name === 'Snag' ? winterWood : trunk, geometry)
  }
  for (let i = 0; i < 3; i++) add('Rock' + i, stone)

  const flag = model('Flag')
  attribute(flag, 'hoist', 1)
  attribute(flag, 'weatherMotion', 4)
  add('Flag', materials.cloth, flag)

  if (miniature) {
    add('Lodge', village ?? prop, model('DioramaLodge'))
    add('Lift', village ?? coach, model('DioramaLift'))
  } else {
    add('Lodge', prop)
    add('Lift', coach)
    add('Glazing', materials.glazing)
    add('Basket', coach)
  }
  add('Fence', prop)
  const cable = cableGeometry(style === 'pixel', style !== 'original')
  attribute(cable, 'cableGrade', 3)
  add('Cable', materials.wire, cable)
  add('Tower', prop)
  // Only the pass has crossings. The park can share a scene with it.
  if (mountain === 'pass' || inPark) {
    const { housing, trestle } = terminalKit()
    // Two visible crossings, with room for a third during streaming.
    add('Terminal', prop, housing, 6)
    add('Trestle', prop, trestle, 64)
  }

  const batches = Object.values(heaps)
  // Suspension cables have per-instance endpoints in the vertex shader.
  const orderShadows = batches
    .filter((mesh) => mesh.castShadow && mesh !== heaps.Cable)
    .map(shadowBatch)
  function put(
    type: string,
    x: number,
    y: number,
    d: number,
    ry: number,
    sx: number,
    sy = sx,
    sz = sx,
    rz = 0,
    rx = 0,
    weight = 1,
  ) {
    if (weight <= 0) return
    const mesh = heaps[type]
    if (mesh.count >= mesh.instanceMatrix.count) return
    mesh.geometry.attributes.rangeWeight.setX(mesh.count, weight)
    dummy.position.set(x, y, -d)
    dummy.rotation.set(rx, ry, rz, 'YXZ')
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count++, dummy.matrix)
  }
  function canopy(
    p: Canopy,
    near: boolean,
    bend: number,
    flex: number,
    charge: number,
    detailWeight: number,
    weight: number,
  ) {
    const { form, scale, x, y, d } = p
    const name = (near ? 'Pine' : 'Far') + form.column
    const batch = heaps[name]
    const attrs = batch.geometry.attributes
    attrs.weatherMotion.setXYZW(batch.count, bend, flex, charge, detailWeight)
    attrs.crownForm.setXYZW(
      batch.count,
      (form.skirt - 0.075) * 11 * scale,
      form.taper * scale,
      form.phase,
      form.frost,
    )
    // Compress the height range from above so a mature spruce cannot
    // hide the next turn. Leave the stems on their collision coordinates.
    const size = pine ? 0.8 * Math.pow(scale, 0.69) : scale
    const growth = miniature ? 1.065 : 1
    put(
      name,
      x,
      y,
      d,
      form.yaw,
      size * form.width * (miniature ? 0.967 : 1),
      size * growth,
      size * form.width,
      form.lean,
      0,
      weight,
    )
  }

  return { heaps, batches, orderShadows, put, canopy }
}
