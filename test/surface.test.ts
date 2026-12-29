import { selectLevel } from '../src/snow/terrain/park.ts'
import { surfaceIce, powderDepth } from '../src/snow/terrain/heightfield.ts'
import { length, pisteColumns } from '../src/snow/terrain/course.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DynamicDrawUsage, InterleavedBufferAttribute } from 'three/webgpu'
import { surface } from '../src/snow/surface/surface.ts'
import { piste } from '../src/snow/surface/piste.ts'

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
    const end: number = -fine.getZ(fine.count - 1)
    const id = Math.floor(end / length)
    const next = sections.get(id)!.mesh.geometry
    const start = next.index!.getX(next.drawRange.start)
    const far = next.attributes.position
    assert.equal(end, d + 6)
    assert.equal(-fine.getZ(0), d - 12)
    assert.equal(far.getZ(start), -end)
    assert.equal(far.getY(start + pisteColumns - 1), fine.getY(fine.count - 1))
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
