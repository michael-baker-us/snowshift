import type { Document, Primitive } from '@gltf-transform/core'
import { MeshoptSimplifier as simplify } from 'meshoptimizer'

// Only run offline on the rigid Blender kit. The first UV on the scenery
// encodes material IDs. Keep seams and remap entire vertex records together.
function reduce(part: Primitive, name: string) {
  const indices = part.getIndices()
  const position = part.getAttribute('POSITION')?.getArray()
  const normal = part.getAttribute('NORMAL')?.getArray()
  if (
    !indices ||
    !(position instanceof Float32Array) ||
    !(normal instanceof Float32Array) ||
    indices.getCount() < 600
  )
    return
  const rock = name.startsWith('Rock')
  const machine = ['Snowmobile', 'SteeringSki', 'Handlebar', 'TrackLug', 'Spokes'].includes(name)
  const ratio = machine ? 0.52 : name === 'Flag' ? 0.55 : 0.32
  const error = machine ? 0.0015 : rock ? 0.019 : 0.006
  const weight = machine ? 0.002 : 0.006
  // Preserve the collision envelope, branch tips and ground contacts.
  const lock = new Uint8Array(position.length / 3)
  for (let axis = 0; axis < 3; axis++) {
    let low = axis,
      high = axis
    for (let i = axis + 3; i < position.length; i += 3) {
      if (position[i] < position[low]) low = i
      if (position[i] > position[high]) high = i
    }
    lock[(low - axis) / 3] = lock[(high - axis) / 3] = 1
  }
  const input = Uint32Array.from(indices.getArray()!)
  const tips = lock.slice()
  for (let i = 0; i < input.length; i += 3) {
    const a = input[i],
      b = input[i + 1],
      c = input[i + 2]
    if (tips[a] || tips[b] || tips[c]) lock[a] = lock[b] = lock[c] = 1
  }
  const [result] = simplify.simplifyWithAttributes(
    input,
    position,
    3,
    normal,
    3,
    [weight, weight, weight],
    lock,
    Math.floor((indices.getCount() * ratio) / 3) * 3,
    error,
    name === 'Flag' ? ['Regularize'] : [],
  )
  const [remap, count] = simplify.compactMesh(result)
  if (count >= 65535) throw new Error('Unexpected large compact mesh ' + name)
  // The three rock variants start with one shared topology. Detach it
  // before remapping, or later variants inherit the previous rock's indices.
  const local = indices.listParents().length > 2 ? indices.clone() : indices
  part.setIndices(local.setArray(new Uint16Array(result)))
  for (const stream of part.listAttributes()) {
    if (stream.listParents().length > 2) throw new Error('Shared vertex stream in ' + name)
    const data = stream.getArray()!
    const size = stream.getElementSize()
    const packed = data.slice(0, count * size)
    for (let i = 0; i < remap.length; i++) {
      const dest = remap[i]
      if (dest >= count) continue
      for (let j = 0; j < size; j++) packed[dest * size + j] = data[i * size + j]
    }
    stream.setArray(packed)
  }
}

export async function compactKit(doc: Document) {
  await simplify.ready
  for (const node of doc.getRoot().listNodes()) {
    for (const part of node.getMesh()?.listPrimitives() ?? []) reduce(part, node.getName())
  }
}
