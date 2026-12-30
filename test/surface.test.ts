import { drawRear, snowColumns } from '../src/snow/surface/pisteGrid.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { center, surfaceIce, powderDepth } from '../src/snow/terrain/heightfield.ts'
import { length, pisteColumns, pisteOffsets } from '../src/snow/terrain/course.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  type BufferAttribute,
  DynamicDrawUsage,
  type InterleavedBuffer,
  InterleavedBufferAttribute,
} from 'three/webgpu'
import { surface } from '../src/snow/surface/surface.ts'
import { piste } from '../src/snow/surface/piste.ts'

test('switching looks shares immutable snow but keeps draw ranges and chalet drifts independent', () => {
  const lodge = { type: 'Lodge' as const, x: center(10), d: 10, y: 0, yaw: 0, scale: 1 }
  const geometry = piste(undefined, 0, 8, [lodge]).geometry
  const source = { geometry, miniature: false }
  const same = piste(undefined, 0, 8, [lodge], false, source).geometry
  assert.notEqual(same, geometry)
  assert.equal(same.attributes.position, geometry.attributes.position)
  assert.equal(same.index, geometry.index)
  same.setDrawRange(12, 3)
  assert.equal(geometry.drawRange.start, 0)
  // Just outside the tile still affects the last rows in Miniature.
  const village = piste(undefined, 0, 8, [lodge], true, source).geometry
  assert.notDeepEqual(village.attributes.position.array, geometry.attributes.position.array)
  // A fast switch must agree with a fresh build in both directions.
  const fresh = piste(undefined, 0, 8, [lodge], true).geometry
  const restored = piste(undefined, 0, 8, [lodge], false, {
    geometry: village, miniature: true, shared: true,
  }).geometry
  for (const name of Object.keys(geometry.attributes)) {
    assert.deepEqual(village.attributes[name].array, fresh.attributes[name].array)
    assert.deepEqual(restored.attributes[name].array, geometry.attributes[name].array)
    assert.notEqual(restored.attributes[name], village.attributes[name])
  }
  assert.deepEqual(village.boundingBox, fresh.boundingBox)
  const clear = piste(undefined, 0, 8, []).geometry
  const shared = piste(undefined, 0, 8, [], true, { geometry: clear, miniature: false })
  assert.equal(shared.geometry.attributes.position, clear.attributes.position)
})

test('phone looks reuse GPU geometry except where the snow surface differs', () => {
  const lodge = { type: 'Lodge' as const, x: center(10), d: 10, y: 0, yaw: 0, scale: 1 }
  const mesh = piste(undefined, 0, 8, [lodge])
  const source = { geometry: mesh.geometry, miniature: false, shared: true }
  const shared = piste(undefined, 0, 8, [lodge], false, source)
  assert.notEqual(shared, mesh)
  assert.equal(shared.geometry, mesh.geometry)
  assert.notEqual(piste(undefined, 0, 8, [lodge], true, source).geometry, mesh.geometry)
})

test('switching phone styles within one strip attaches fresh tiles without rebuilding snow', () => {
  const layer = surface(undefined, false, false, true)
  const tile = () => ({ mesh: piste(undefined, 0, length, []) })
  const uphill = { mesh: piste(undefined, -length, 0, []) }
  const source = new Map([
    [-1, uphill],
    [0, tile()],
  ])
  const next = new Map([
    [-1, uphill],
    [0, tile()],
  ])
  layer.follow(0, source)
  const initial = source.get(0)!.mesh.geometry.drawRange
  assert.ok(initial.start > 0)
  const buffer = layer.mesh.geometry.attributes.position as InterleavedBufferAttribute
  const version = buffer.data.version
  layer.follow(1, next)
  assert.deepEqual(next.get(0)!.mesh.geometry.drawRange, initial)
  layer.detach(next)
  next.set(0, tile())
  layer.follow(2, next)
  assert.deepEqual(next.get(0)!.mesh.geometry.drawRange, initial)
  assert.equal(buffer.data.version, version)
})

test('the moving snow mesh meets the piste across section changes and restart', () => {
  const layer = surface()
  const sections = new Map<number, { mesh: ReturnType<typeof piste> }>()
  for (const i of [-1, 0, 1]) {
    sections.set(i, { mesh: piste(undefined, i * length, (i + 1) * length, []) })
  }
  const fine = layer.mesh.geometry.attributes.position
  assert.ok(fine instanceof InterleavedBufferAttribute)
  // Three's node renderer uploads DynamicDrawUsage buffers even if the
  // version hasn't changed. Moving within a strip must do neither.
  assert.notEqual(fine.data.usage, DynamicDrawUsage)
  for (const d of [0, 3, 63, 66, 69, 72, 0]) {
    const version: number = fine.data.version
    layer.follow(d, sections)
    layer.follow(d + 2.99, sections)
    assert.equal(fine.data.version, version + 1)
    // The strip wraps in physical storage. Find its two logical seams.
    let front = 0,
      back = 0
    for (let k = 1; k < fine.count; k++) {
      if (fine.getZ(k) <= fine.getZ(front)) front = k
      if (fine.getZ(k) > fine.getZ(back)) back = k
    }
    const end: number = -fine.getZ(front)
    const id = Math.floor(end / length)
    const next = sections.get(id)!.mesh.geometry
    const start = next.index!.getX(next.drawRange.start)
    const far = next.attributes.position
    assert.equal(end, d + 6)
    assert.equal(-fine.getZ(back), d - 12)
    assert.equal(far.getZ(start), -end)
    assert.equal(far.getY(start + pisteColumns - 1), fine.getY(front))
    assert.equal(sections.get(id - 1)!.mesh.visible, false)
  }
})

test('distant snow uses fewer triangles and preserves the full-width seams at both ends', () => {
  const layer = surface()
  const sections = new Map<number, { mesh: ReturnType<typeof piste> }>()
  for (let i = -1; i <= 3; i++)
    sections.set(i, { mesh: piste(undefined, i * length, (i + 1) * length, []) })
  const geo = sections.get(3)!.mesh.geometry
  const full = geo.drawRange.count
  const index = geo.index!
  layer.follow(0, sections)
  const { start, count } = geo.drawRange
  assert.equal(count, full / 3)
  for (let i = 0; i < pisteColumns; i++) {
    const head = i === 0 ? 0 : (i - 1) * 6 + 1
    const tail = i === 0 ? 5 : (i - 1) * 6 + 2
    assert.equal(index.getX(start + head), i)
    const quad = start + count - (pisteColumns - 1) * 6
    assert.equal(index.getX(quad + tail), 2 * length * pisteColumns + i)
  }
  layer.follow(2 * length, sections, 181)
  assert.equal(geo.drawRange.start, 0)
  assert.equal(geo.drawRange.count, full)
  const pos = layer.mesh.geometry.attributes.position
  assert.ok(pos.count < 55000)
})

test('exposed blue ice matches contact coordinates and stays off deep snow and the park', () => {
  selectLevel('cinder')
  try {
    const geo = piste(undefined, 62, 74, []).geometry
    const { position, ice } = geo.attributes
    let exposed = 0
    for (let i = 0; i < position.count; i += 7) {
      const x = position.getX(i),
        d = -position.getZ(i)
      const depth = powderDepth(x, d)
      assert.ok(Math.abs(ice.getX(i) - surfaceIce(x, d, depth)) < 0.0001)
      if (depth > 0.33) assert.equal(ice.getX(i), 0)
      if (ice.getX(i) > 0.9) exposed++
    }
    assert.ok(exposed > 10)
    geo.dispose()
    selectLevel('park')
    assert.equal(surfaceIce(0, 68, 0), 0)
  } finally {
    selectLevel('pass')
  }
})

// Three consumes the queued ranges on a draw, including any accumulated offscreen.
function upload(attribute: BufferAttribute | InterleavedBuffer, gpu: typeof attribute.array) {
  if (!attribute.updateRanges.length) gpu.set(attribute.array)
  for (const { start, count } of attribute.updateRanges)
    gpu.set(attribute.array.subarray(start, start + count), start)
  attribute.clearUpdateRanges()
  assert.deepEqual(gpu, attribute.array)
}

test('rolling strips upload only new rows and reproduce a fresh surface across wraps', () => {
  const sections = new Map(
    [-1, 0, 1].map((i) => [i, { mesh: piste(undefined, i * length, (i + 1) * length, []) }]),
  )
  for (const [refine, limited] of [
    [false, false],
    [true, false],
    [true, true],
    [false, true],
  ]) {
    const layer = surface(undefined, refine, limited)
    const { attributes, index } = layer.mesh.geometry
    const position = attributes.position as InterleavedBufferAttribute
    const buffer = position.data
    const gpu = new Float32Array(buffer.array.length)
    const topology = index!.array.slice()
    // Recreate GPU subrange updates, including wrap, regrid and reset.
    for (const d of [
      0, 3, 6, 9, 12, 15, 18, 21, 24, 30, 42, 48, 54, 57, 60, 63, 66, 69, 72, 75, 78, 3, 0,
    ]) {
      const back = layer.back
      layer.follow(d, sections)
      if (layer.back - back === 3) {
        const written = buffer.updateRanges.reduce((sum, r) => sum + r.count, 0)
        assert.ok(written > 0 && written < gpu.length / 6)
      }
      upload(buffer, gpu)
      upload(index!, topology)
      if (![21, 69, 75, 0].includes(d)) continue
      const fresh = surface(undefined, refine, limited)
      fresh.follow(d, sections)
      const expected = (fresh.mesh.geometry.attributes.position as InterleavedBufferAttribute).data
      let first = 0
      while (first < position.count && position.getZ(first) !== 12 - d) first++
      assert.ok(first < position.count)
      const offset = first * buffer.stride
      assert.deepEqual(gpu.subarray(offset), expected.array.subarray(0, gpu.length - offset))
      assert.deepEqual(gpu.subarray(0, offset), expected.array.subarray(gpu.length - offset))
      // No face may bridge the eighteen metre gap between the two seams.
      let max = 0
      for (let k = 0; k < topology.length; k += 3)
        max = Math.max(max, Math.abs(position.getZ(topology[k]) - position.getZ(topology[k + 2])))
      assert.ok(max > 0 && max <= 0.25)
    }
  }
})

test('a preloaded style keeps every snow row and only one gap after several undrawn advances', () => {
  const sections = new Map(
    [-1, 0, 1].map((i) => [i, { mesh: piste(undefined, i * length, (i + 1) * length, []) }]),
  )
  for (const refine of [false, true]) {
    const layer = surface(undefined, refine)
    layer.follow(0, sections)
    const geometry = layer.mesh.geometry
    const buffer = (geometry.attributes.position as InterleavedBufferAttribute).data
    const index = geometry.index!
    const vertices = buffer.array.slice()
    const triangles = index.array.slice()
    function draw() {
      upload(index, triangles)
      upload(buffer, vertices)
    }
    draw()
    // Switch after a short pause in drawing, then after a full turn of the ring.
    layer.follow(3, sections)
    layer.follow(6, sections)
    draw()
    for (let d = 9; d <= 30; d += 3) layer.follow(d, sections)
    draw()
    for (let d = 33; d <= 60; d += 3) {
      layer.follow(d, sections)
      draw()
    }
    // A lateral regrid needs a full upload even if another strip rolls first.
    for (let d = 63; d <= 84; d += 3) layer.follow(d, sections, center(d) + 12)
    draw()
  }
})

test('streamed normals agree with Three on the same full-resolution triangles', () => {
  const geo = piste(undefined, 14, 45, []).geometry
  const expected = geo.attributes.normal.array
  geo.setIndex(Array.from(geo.index!.array.slice(0, geo.drawRange.count)))
  geo.deleteAttribute('normal')
  geo.computeVertexNormals()
  const actual = geo.attributes.normal.array
  let delta = 0
  for (let i = 0; i < actual.length; i++) delta = Math.max(delta, Math.abs(expected[i] - actual[i]))
  assert.ok(delta < 0.000001)
})

test('uphill camera reveals the retained piste up to the track seam and chase culls it', () => {
  const geo = piste(undefined, -length, 0, []).geometry
  const row = (pisteColumns - 1) * 6
  assert.equal(drawRear(geo, -length, -12, -9), false)
  assert.equal(drawRear(geo, -length, -12, -16.1), true)
  assert.equal(geo.drawRange.start, (length * 2 - 33) * row)
  assert.equal(geo.drawRange.count, 9 * row)
  assert.equal(drawRear(geo, -length, 3, -100), true)
  assert.equal(geo.drawRange.start, 0)
  assert.equal(geo.drawRange.count, 2 * length * row)
})

test('a traverse keeps the rider in the fine band without rebuilding at each two metre mark', () => {
  const sections = new Map(
    [-1, 0].map((i) => [i, { mesh: piste(undefined, i * length, (i + 1) * length, []) }]),
  )
  const layer = surface(undefined, true)
  const pos = layer.mesh.geometry.attributes.position as InterleavedBufferAttribute
  const x = center(0)
  const rebuilds = [0, 2.7, 3, 1.6, 2.9, 4.7, 6.4].map((offset) =>
    layer.follow(0, sections, x + offset),
  )
  assert.deepEqual(rebuilds, [true, true, false, false, false, false, false])
  assert.equal(pos.data.version, 2)
  assert.equal(layer.follow(0, sections, x + 6.7), true)
  assert.equal(pos.data.version, 3)
  assert.equal(layer.follow(3, sections, center(3) + 6.7), false)
})

test('park snow keeps jump samples and seams without rebuilding when changing lanes', () => {
  const layer = surface()
  try {
    selectLevel('park')
    layer.reset()
    const offsets = snowColumns()
    const columns = offsets.length
    assert.ok(columns < 0.55 * pisteColumns)
    assert.equal(offsets.at(0), pisteOffsets.at(0))
    assert.equal(offsets.at(-1), pisteOffsets.at(-1))
    for (const x of pisteOffsets) if (Math.abs(x) <= 45) assert.ok(offsets.includes(x))
    const parts = new Map<number, { mesh: ReturnType<typeof piste> }>()
    for (const i of [-1, 0, 1]) {
      const mesh = piste(undefined, i * length, (i + 1) * length, [])
      assert.equal(mesh.geometry.attributes.position.count, (2 * length + 1) * columns)
      parts.set(i, { mesh })
    }
    const fine = layer.mesh.geometry.attributes.position
    assert.ok(fine instanceof InterleavedBufferAttribute)
    for (const d of [12, 66, 72, 81, 0]) {
      layer.follow(d, parts, -12.7)
      const version: number = fine.data.version
      layer.follow(d, parts, 12.7)
      assert.equal(fine.data.version, version)
      const end = d + 6
      const tile = parts.get(Math.floor(end / length))!.mesh.geometry
      const index = tile.index!.getX(tile.drawRange.start)
      assert.equal(index, (end % length) * 2 * columns)
      assert.equal(tile.attributes.position.getZ(index), -end)
      assert.ok(Number.isFinite(fine.getY(0)))
    }
    const back = parts.get(-1)!.mesh.geometry
    assert.ok(drawRear(back, -length, -12, -18))
    assert.equal(back.drawRange.count, 12 * (columns - 1) * 6)
  } finally {
    selectLevel('pass')
    layer.reset()
  }
  assert.equal(snowColumns().length, pisteColumns)
  const sections = new Map<number, { mesh: ReturnType<typeof piste> }>()
  for (const i of [-1, 0])
    sections.set(i, { mesh: piste(undefined, i * length, (i + 1) * length, []) })
  assert.ok(layer.follow(0, sections))
  assert.ok(layer.follow(0, sections, center(0) + 8))
})
