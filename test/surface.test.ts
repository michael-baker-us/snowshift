import { pisteColumns } from '../src/snow/course.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DynamicDrawUsage, InterleavedBufferAttribute } from 'three/webgpu'
import { surface } from '../src/snow/surface.ts'
import { piste } from '../src/snow/snow.ts'
import { length } from '../src/snow/course.ts'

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
