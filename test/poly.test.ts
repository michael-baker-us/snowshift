import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LinearMipmapLinearFilter, RepeatWrapping, Vector3 } from 'three/webgpu'
import { ridgeGeometry } from '../src/snow/atmosphere/polyRange.ts'
import { snowFacets } from '../src/snow/surface/polySnow.ts'

test('Poly snow repeats without unfilled texels and keeps the same facets after a restart', () => {
  const tile = snowFacets()
  const { data, width, height } = tile.image
  assert.ok(data instanceof Uint8Array)
  assert.equal(data.length, width * height * 2)
  assert.ok(data.every((v) => v > 0))
  assert.deepEqual(data, snowFacets().image.data)
  assert.equal(tile.wrapS, RepeatWrapping)
  assert.equal(tile.wrapT, RepeatWrapping)
  assert.ok(tile.generateMipmaps)
  assert.equal(tile.minFilter, LinearMipmapLinearFilter)
  // Normals should be constant within a face and vary across the slope.
  let edges = 0
  for (let i = 2; i < data.length; i += 2)
    if (data[i] !== data[i - 2] || data[i + 1] !== data[i - 1]) edges++
  assert.ok(edges > width && edges < width * height * 0.2)
})

test('Poly draws three complete ridgelines back to front inside the sky dome', () => {
  const p = new Vector3()
  for (const course of [null, 'aurora', 'cloudbreak', 'cinder', 'prism', 'crown'] as const) {
    const { position, ridge } = ridgeGeometry(course).attributes
    assert.equal(position.count, ridge.count)
    const coverage = [new Set<number>(), new Set<number>(), new Set<number>()]
    let previous = 0
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i)
      assert.ok(p.length() > 320 && p.length() < 340)
      const layer = ridge.getZ(i)
      assert.ok(layer >= previous)
      previous = layer
      const start = i - (i % 3)
      assert.equal(ridge.getX(i), ridge.getX(start))
      assert.equal(ridge.getY(i), ridge.getY(start))
      assert.equal(layer, ridge.getZ(start))
      coverage[layer].add(Math.floor((Math.atan2(p.x, p.z) * 12) / Math.PI))
    }
    for (const directions of coverage) assert.equal(directions.size, 24)
  }
})
