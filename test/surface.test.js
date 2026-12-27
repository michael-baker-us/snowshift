import { test } from 'node:test'
import assert from 'node:assert/strict'
import { surface } from '../src/surface.js'
import { piste } from '../src/snow.js'
import { length } from '../src/pass.js'

test('the moving snow mesh meets the piste across section changes and restart', () => {
  const layer = surface()
  const sections = new Map()
  for (const i of [-1, 0, 1]) {
    sections.set(i, { mesh: piste(undefined, i * length, (i + 1) * length, []) })
  }
  const fine = layer.mesh.geometry.attributes.position
  for (const d of [0, 3, 63, 66, 69, 72, 0]) {
    layer.follow(d, sections)
    const end = -fine.getZ(fine.count - 1)
    const id = Math.floor(end / length)
    const next = sections.get(id).mesh.geometry
    const start = next.index.getX(next.drawRange.start)
    const far = next.attributes.position
    assert.equal(end, d + 6)
    assert.equal(-fine.getZ(0), d - 12)
    assert.equal(far.getZ(start), -end)
    assert.equal(far.getY(start + 100), fine.getY(fine.count - 1))
    assert.equal(sections.get(id - 1).mesh.visible, false)
  }
})
