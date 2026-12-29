// Preserve bind-space coordinates, vertex colours and named pivots. Lossy
// position quantization would move the garment anchors and the steering post.
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression } from '@gltf-transform/extensions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { readFile, writeFile } from 'node:fs/promises'
import { snowKits } from '../src/snow/models.ts'

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
})
for (const [name, path] of Object.entries(snowKits)) {
  const data = await readFile(path)
  const doc = await io.readBinary(data)
  if (
    doc
      .getRoot()
      .listExtensionsUsed()
      .some((ext) => ext.extensionName === 'EXT_meshopt_compression')
  )
    continue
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
  await writeFile(path, packed)
  console.log(name, data.length, '→', packed.length, 'bytes')
}
