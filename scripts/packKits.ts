import { Vector3 } from 'three'
import { NodeIO, Primitive } from '@gltf-transform/core'
import { EXTMeshoptCompression } from '@gltf-transform/extensions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { readFile, writeFile } from 'node:fs/promises'
import { compactKit, summitDetail } from './compactKit.ts'
import { mobileAlpine, snowKits } from '../src/snow/rendering/kits.ts'

// Keep the original bind space and pivots. Rounding the low float bits
// improves the delta stream before meshopt and HTTP compression. Do not
// touch the UV flags, skin weights, or garment colours.
function prepare(part: Primitive) {
  const normals = part.getAttribute('NORMAL')?.getArray()
  if (normals instanceof Float32Array) {
    for (let i = 0; i < normals.length; i++) normals[i] = Math.round(normals[i] * 8192) / 8192
  }
  const positions = part.getAttribute('POSITION')?.getArray()
  const indices = part.getIndices()?.getArray()
  if (
    !(positions instanceof Float32Array) ||
    !indices ||
    part.getMode() !== Primitive.Mode.TRIANGLES
  )
    return

  // At most 3.82 micrometres per axis. Keep full precision on parts with
  // fine bevels where even that change could flip or collapse a triangle.
  const grid = 2 ** 17
  const rounded = positions.map((value) => Math.round(value * grid) / grid)
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  const before = new Vector3(),
    after = new Vector3()
  const face = (p: Float32Array, i: number, result: Vector3) => {
    a.fromArray(p, 3 * indices[i])
    b.fromArray(p, 3 * indices[i + 1])
    c.fromArray(p, 3 * indices[i + 2])
    return result.crossVectors(b.sub(a), c.sub(a))
  }
  for (let i = 0; i < indices.length; i += 3) {
    face(positions, i, before)
    face(rounded, i, after)
    if (before.lengthSq() > 0 && before.dot(after) <= 0) return
  }
  positions.set(rounded)
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
})
for (const [name, path] of Object.entries(snowKits)) {
  const data = await readFile(path)
  const doc = await io.readBinary(data)
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const part of mesh.listPrimitives()) prepare(part)
  }
  if (name === 'summit') await summitDetail(doc)
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
  const packed = await io.writeBinary(doc)
  const decoded = await io.readBinary(packed)
  const meshes = decoded.getRoot().listMeshes()
  for (const [i, source] of doc.getRoot().listMeshes().entries()) {
    const parts = meshes[i].listPrimitives()
    for (const [j, part] of source.listPrimitives().entries()) {
      for (const key of part.listSemantics()) {
        const a = part.getAttribute(key)!.getArray()!
        const b = parts[j].getAttribute(key)!.getArray()!
        if (a.length !== b.length || a.some((v: number, k: number) => v !== b[k]))
          throw Error(name + ' changed ' + key)
      }
    }
  }
  if (data.equals(packed)) continue
  await writeFile(path, packed)
  console.log(name, data.length, '→', packed.length, 'bytes')
}

const alpine = await io.readBinary(await readFile(snowKits.alpine))
await compactKit(alpine)
const mobile = await io.writeBinary(alpine)
await writeFile(mobileAlpine, mobile)
console.log('mobile alpine', mobile.length, 'bytes')
