import { test } from 'node:test'
import assert from 'node:assert/strict'
import { InterleavedBuffer, type WebGPURenderer } from 'three/webgpu'
import { uploadSnowSlice } from '../src/snow/rendering/uploads.ts'
import { createTrail } from '../src/snow/scenery/trailStream.ts'
import { SnowWake } from '../src/snow/surface/wake.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'

test('both chalet profiles stay resident until the last visible view releases them', async () => {
  selectLevel('pass')
  const standard = createTrail('original', true)
  const fine = createTrail('miniature', true)
  const other = createTrail('poly', true)
  const prime = (trail: typeof standard) => trail.stream.prime(0, async () => {})
  function borrow(from: typeof standard, to: typeof standard) {
    to.source = {
      miniature: from === fine,
      templates: from.stream.templates,
      tiles: from.stream.live,
      rebuilt: false,
    }
    return prime(to)
  }
  await prime(standard)
  await borrow(standard, fine)
  const pair = [...fine.stream.live].find(
    ([i, tile]) => tile.mesh.geometry !== standard.stream.live.get(i)!.mesh.geometry,
  )
  assert.ok(pair)
  const [id, miniature] = pair
  const normal = standard.stream.live.get(id)!
  const buffers = [normal, miniature].flatMap(({ mesh, rear }) => [mesh.geometry, rear.geometry])
  const releases: number[] = []
  for (const g of buffers) g.addEventListener('dispose', () => releases.push(g.id))
  standard.stream.clear()
  await borrow(fine, other)
  assert.equal(other.stream.live.get(id)!.mesh.geometry, normal.mesh.geometry)
  assert.notEqual(other.stream.live.get(id)!.mesh, normal.mesh)
  fine.stream.clear()
  await borrow(other, fine)
  assert.equal(fine.stream.live.get(id)!.mesh, miniature.mesh)
  assert.equal(fine.stream.live.get(id)!.rear, miniature.rear)
  other.stream.clear()
  assert.deepEqual(releases, [])
  fine.stream.clear()
  assert.deepEqual(releases.sort(), buffers.map((g) => g.id).sort())
})

test('a partially streamed snow buffer preserves the remaining ranges for an immediate switch', () => {
  const buffer = new InterleavedBuffer(new Float32Array(500000), 10)
  buffer.addUpdateRange(100, 400000)
  buffer.addUpdateRange(0, 40)
  buffer.needsUpdate = true
  const writes: number[][] = []
  const renderer = {
    _attributes: {
      has: (key: typeof buffer) => key === buffer,
      update(b: typeof buffer) {
        assert.equal(b.updateRanges.length, 1)
        const { start, count } = b.updateRanges[0]
        writes.push([start, count, b.version])
        b.clearUpdateRanges()
      },
    },
  } as unknown as WebGPURenderer
  uploadSnowSlice({} as WebGPURenderer, buffer)
  assert.equal(buffer.updateRanges.length, 2)
  uploadSnowSlice(renderer, buffer)
  const first = writes[0][1]
  assert.ok(first > 0 && first < 400000)
  assert.deepEqual(buffer.updateRanges, [
    { start: 100 + first, count: 400000 - first },
    { start: 0, count: 40 },
  ])
  assert.ok(buffer.version > writes[0][2])
  for (let i = 0; i < 10; i++) uploadSnowSlice(renderer, buffer)
  assert.equal(buffer.updateRanges.length, 0)
  assert.equal(
    writes.reduce((sum, [, size]) => sum + size, 0),
    400040,
  )
  assert.equal(writes.at(-1)![0], 0)
})

test('changing snow density preserves both cut and bank samples in each direction', () => {
  const normal = SnowWake.forStyle('original')
  const fine = SnowWake.forStyle('miniature', undefined, normal.history)
  for (const [from, to] of [
    [normal, fine],
    [fine, normal],
  ]) {
    for (let i = 0; i < from.data.length; i++) from.data[i] = (i * 7 + 3) % 251
    to.copyTracks(from, true)
    const scale = from.density / to.density
    for (let y = 0; y < to.rows; y++) {
      for (let x = 0; x < to.width; x++) {
        const source = Math.round(y * scale) * from.stride + 2 * Math.round(x * scale)
        const dest = y * to.stride + 2 * x
        assert.equal(to.data[dest], from.data[source])
        assert.equal(to.data[dest + 1], from.data[source + 1])
      }
    }
  }
})

test('a failed optional upload leaves the entire snow grid dirty for the regular draw', () => {
  const buffer = new InterleavedBuffer(new Float32Array(400000), 10)
  buffer.addUpdateRange(300, 90000)
  const renderer = {
    _attributes: {
      has: () => true,
      update: () => {
        throw Error('upload rejected')
      },
    },
  } as unknown as WebGPURenderer
  uploadSnowSlice(renderer, buffer)
  assert.deepEqual(buffer.updateRanges, [{ start: 0, count: buffer.array.length }])
  assert.equal(buffer.version, 1)
})
