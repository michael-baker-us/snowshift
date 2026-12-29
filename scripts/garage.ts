// Offline only. Freeze the actual Blender assemblies and the game's rider rig
// so opening the turntable needs one indexed draw, no glTF parser or simulation.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import { MeshoptEncoder } from 'meshoptimizer/encoder'
import * as T from 'three/webgpu'
import { readModel } from './readModel.ts'
import { modelMesh } from '../src/shared/models.ts'
import { riders, type Car, type Boat, type Model } from '../src/game/vehicles.ts'
import { carKits, boatKits, snowKits, surfKit } from '../src/game/vehicleAssets.ts'
import { assembleCar } from '../src/rally/chassis.ts'
import { createRider } from '../src/snow/rider.ts'
import { snowmobile } from '../src/snow/snowmobile.ts'
import { Surfer } from '../src/surf/physics.ts'
import { surferRig, teamPanel } from '../src/surf/rider.ts'
import { Sled } from '../src/snow/physics.ts'
import type { Rider } from '../src/snow/types.ts'

const check = process.argv.includes('--check')
const finishes = new WeakMap<T.BufferGeometry, T.MeshStandardMaterial>()
async function alpine(ride: Rider) {
  const kit = await readModel(snowKits.rider)
  const group = new T.Group()
  const s = new Sled()
  s.setRider(ride)
  const tex = new T.Texture()
  let machine: T.Object3D | undefined
  if (s.motor) {
    const parts = await readModel(snowKits.alpine)
    parts.traverse((m) => {
      if (m instanceof T.Mesh) finishes.set(m.geometry, m.material)
    })
    const sled = snowmobile(parts, tex, tex, tex, tex, tex)
    sled.update(s, 1, 0)
    machine = sled.body
    group.add(machine)
  }
  createRider(group, kit, tex, tex)(s, 0, 1, 0, machine)
  // Remove slope and heading, retaining the local ski and limb transforms.
  for (const part of group.children) {
    part.rotation.set(0, 0, 0)
    part.position.set(0, 0, 0)
  }
  return group
}

function collect(name: Model, root: T.Object3D) {
  const points: T.Vector3[] = [],
    normals: T.Vector3[] = [],
    colors: T.Color[] = [],
    kinds: number[] = [],
    triangles: number[] = []
  root.updateMatrixWorld(true)
  root.traverseVisible((m) => {
    if (!(m instanceof T.Mesh)) return
    const g = m.geometry as T.BufferGeometry
    const car = Object.hasOwn(carKits, name) && m.name === carKits[name as Car].mesh
    const boat = Object.hasOwn(boatKits, name) && m.name === boatKits[name as Boat].mesh
    const apex = car && name === 'apex'
    const material = finishes.get(g) ?? (m.material as T.MeshStandardMaterial)
    const { position, normal, color, uv } = g.attributes
    for (let j = 0; j < (m instanceof T.InstancedMesh ? m.count : 1); j++) {
      const matrix = new T.Matrix4()
      if (m instanceof T.InstancedMesh) m.getMatrixAt(j, matrix)
      matrix.premultiply(m.matrixWorld)
      const transform = new T.Matrix3().getNormalMatrix(matrix)
      const offset = points.length
      for (let i = 0; i < position.count; i++) {
        const p = new T.Vector3()
        m.getVertexPosition(i, p)
        points.push(p.applyMatrix4(matrix))
        const n = new T.Vector4(normal.getX(i), normal.getY(i), normal.getZ(i), 0)
        if (m instanceof T.SkinnedMesh) m.applyBoneTransform(i, n)
        normals.push(new T.Vector3(n.x, n.y, n.z).applyNormalMatrix(transform))
        const c = color ? new T.Color().fromBufferAttribute(color, i) : material.color.clone()
        let kind = 0
        if (car || boat) {
          const tag = Math.round(uv.getX(i))
          if (tag === 6 && car) kind = apex ? 6 : 1
          if (tag === 4 || tag === 5) kind = tag
        }
        if (material.name === 'Canopy') kind = 4
        if (material.name === 'Tail') {
          kind = 5
          c.set(0xff2308)
        }
        if (material.name === 'Tangerine') {
          kind = 1
          c.set(0xec4409)
        }
        if (m.name === 'Lens') {
          kind = 4
          c.set(0xff7314)
        }
        if (
          kind === 0 &&
          color &&
          !apex &&
          (name !== 'surfer' || teamPanel(c.r, c.g, c.b)) &&
          m.name !== 'Wheel' &&
          Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > 0.15
        )
          kind = 1
        colors.push(c)
        kinds.push(kind)
      }
      for (let i = 0; i < (g.index?.count ?? position.count); i++)
        triangles.push(offset + (g.index?.getX(i) ?? i))
    }
  })
  const bounds = new T.Box3().setFromPoints(points)
  const size = bounds.getSize(new T.Vector3())
  const center = bounds.getCenter(new T.Vector3())
  center.y = bounds.min.y
  const scale = 1 / Math.max(size.x, size.y, size.z)
  for (const p of points) p.sub(center).multiplyScalar(scale)
  return {
    points,
    normals,
    colors,
    kinds,
    indices: new Uint32Array(triangles),
    size: size.multiplyScalar(scale),
  }
}

// Bake soft self-shadowing by projecting the mesh onto a depth buffer from
// evenly distributed directions. No shadow map generation on the phone.
function occlusion({ points, normals, indices }: ReturnType<typeof collect>) {
  const dim = 512,
    samples = 48
  const depth = new Float32Array(dim * dim)
  const screen = points.map(() => new T.Vector3())
  const light = new T.Vector3(),
    right = new T.Vector3(),
    up = new T.Vector3()
  const visibility = new Float32Array(points.length)
  for (let i = 0; i < samples; i++) {
    light.setFromSphericalCoords(1, Math.acos(1 - (2 * (i + 0.5)) / samples), i * 2.399963)
    right.set(light.z, 0, -light.x).normalize()
    up.crossVectors(light, right)
    depth.fill(-Infinity)
    points.forEach((p, j) => {
      const q = screen[j].copy(p)
      q.y -= 0.5
      const k = dim * 0.62
      q.set(dim / 2 + q.dot(right) * k, dim / 2 + q.dot(up) * k, q.dot(light) * k)
    })
    for (let t = 0; t < indices.length; t += 3) {
      const a = screen[indices[t]],
        b = screen[indices[t + 1]],
        c = screen[indices[t + 2]]
      const bx = b.x - a.x,
        by = b.y - a.y,
        cx = c.x - a.x,
        cy = c.y - a.y
      const det = bx * cy - by * cx
      if (Math.abs(det) < 1e-6) continue
      const x1 = Math.max(a.x, b.x, c.x),
        y1 = Math.max(a.y, b.y, c.y)
      for (let y = Math.ceil(Math.min(a.y, b.y, c.y)); y <= y1; y++)
        for (let x = Math.ceil(Math.min(a.x, b.x, c.x)); x <= x1; x++) {
          const u = ((x - a.x) * cy - (y - a.y) * cx) / det,
            v = ((y - a.y) * bx - (x - a.x) * by) / det
          if (u < 0 || v < 0 || u + v > 1) continue
          const k = y * dim + x
          depth[k] = Math.max(depth[k], a.z + (b.z - a.z) * u + (c.z - a.z) * v)
        }
    }
    screen.forEach(({ x, y, z }, j) => {
      if (depth[Math.round(y) * dim + Math.round(x)] < z + 1.25)
        visibility[j] += (Math.max(0, normals[j].dot(light)) * 4) / samples
    })
  }
  return visibility
}
async function bake(name: Model, object: T.Object3D) {
  const mesh = collect(name, object)
  const { points, normals, colors, kinds, size } = mesh
  // Keep silhouette and colour boundaries. Drop sub-pixel details like
  // bevels on the snowmobile's many identical moving track links.
  const positions = Float32Array.from(points.flatMap((p) => p.toArray()))
  const attributes = Float32Array.from(colors.flatMap((c, i) => [...c.toArray(), kinds[i]]))
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    mesh.indices,
    positions,
    3,
    attributes,
    4,
    [0.1, 0.1, 0.1, 1],
    null,
    Math.min(54000, mesh.indices.length),
    0.0018,
    ['Permissive'],
  )
  mesh.indices = new Uint32Array(indices)
  const ao = occlusion(mesh)
  const [remap, count] = MeshoptEncoder.reorderMesh(indices, true, true)
  const vertices = Buffer.alloc(count * 16)
  for (let i = 0; i < remap.length; i++) {
    if (remap[i] >= count) continue
    const start = 16 * remap[i]
    for (let axis = 0; axis < 3; axis++) {
      vertices.writeInt16LE(Math.round(points[i].getComponent(axis) * 16384), start + axis * 2)
      vertices.writeInt8(Math.round(normals[i].getComponent(axis) * 127), start + 8 + axis)
    }
    vertices[start + 11] = Math.round(Math.min(1, ao[i]) * 63) * 2
    const c = colors[i]
    vertices[start + 12] = Math.round(Math.sqrt(c.r) * 255)
    vertices[start + 13] = Math.round(Math.sqrt(c.g) * 255)
    vertices[start + 14] = Math.round(Math.sqrt(c.b) * 255)
    vertices[start + 15] = kinds[i]
  }
  const v = MeshoptEncoder.encodeVertexBuffer(vertices, count, 16)
  const f = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(indices.buffer), indices.length, 4)
  const header = new Uint32Array([count, indices.length, v.length])
  const dimensions = new Float32Array(size.toArray())
  const data = Buffer.concat([
    new Uint8Array(header.buffer),
    new Uint8Array(dimensions.buffer),
    v,
    f,
  ])
  const path = 'src/assets/garage/' + name + '.bin'
  if (check) {
    const original = await readFile(path)
    if (!data.equals(original))
      throw new Error('Stale Garage preview for ' + name + '. Run npm run bake:garage.')
  } else await writeFile(path, data)
  console.log(name, count, 'vertices', data.length, 'bytes', size.toArray())
}

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready])
if (!check) await mkdir('src/assets/garage', { recursive: true })
for (const id of Object.keys(carKits) as Car[]) {
  const kit = await readModel(carKits[id].file)
  await bake(id, assembleCar(kit, id).root)
}
for (const id of Object.keys(boatKits) as Boat[]) {
  const { file, mesh } = boatKits[id]
  await bake(id, modelMesh(await readModel(file), mesh))
}
for (const ride of Object.keys(riders) as Rider[]) await bake(ride, await alpine(ride))

const surf = surferRig(await readModel(surfKit))
const surfer = new Surfer()
surfer.pitch = surfer.roll = 0
surf.draw(surfer)
await bake('surfer', surf.root)
