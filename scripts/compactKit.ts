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

// The near and distant stands share the Blender vertex streams. Only ship
// extra indices. Keep UV seams (lamps, fans and metal) and limit geometric
// error to seven centimetres, roughly one pixel at the switch distance.
export async function summitDetail(doc: Document) {
  await simplify.ready
  const root = doc.getRoot()
  for (const name of ['Gallery', 'Floodlight']) {
    const part = root
      .listNodes()
      .find((node) => node.getName() === name)!
      .getMesh()!
      .listPrimitives()[0]
    const original = part.getIndices()!
    const position = part.getAttribute('POSITION')!.getArray()
    const normals = part.getAttribute('NORMAL')!.getArray()
    const uv = part.getAttribute('TEXCOORD_0')!.getArray()
    if (!(
      position instanceof Float32Array &&
      normals instanceof Float32Array &&
      uv instanceof Float32Array
    ))
      throw new Error('Invalid vertex format for ' + name)
    const attributes = new Float32Array((position.length / 3) * 5)
    for (let i = 0; i < position.length / 3; i++) {
      attributes.set(normals.subarray(3 * i, 3 * i + 3), i * 5)
      attributes.set(uv.subarray(2 * i, 2 * i + 2), i * 5 + 3)
    }
    const [indices] = simplify.simplifyWithAttributes(
      Uint32Array.from(original.getArray()!),
      position,
      3,
      attributes,
      5,
      [0.001, 0.001, 0.001, 0.1, 0.01],
      null,
      3000,
      0.07 / simplify.getScale(position, 3),
    )
    const label = name + 'Far'
    let far = root.listNodes().find((node) => node.getName() === label)
    if (!far) {
      const mesh = doc.createMesh(label).addPrimitive(part.clone().setIndices(original.clone()))
      far = doc.createNode(label).setMesh(mesh)
      root.listScenes()[0].addChild(far)
    }
    far.getMesh()!.listPrimitives()[0].getIndices()!.setArray(Uint16Array.from(indices))
  }
}
