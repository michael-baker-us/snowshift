import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, MeshBasicMaterial } from 'three/webgpu'
import { roadWindow } from '../src/rally/road.ts'
import { bridge, finish, ground, section, terrain } from '../src/rally/stage.ts'

test('rally streams the visible road through the bridge, seeks and restarts', () => {
  const road = roadWindow(new MeshBasicMaterial())
  function draw(s: number) {
    road.update(s)
    const meshes = road.root.children as Mesh[]
    assert.ok(meshes.length <= 10)
    const visible = meshes.filter((m) => m.visible).map((m) => m.geometry.getAttribute('uv').getY(0))
    const expected = terrain.filter((t) => t.start - s >= -235 && t.start - s < 610)
    assert.deepEqual(
      visible.sort((a, b) => a - b),
      expected.map((t) => t.start),
    )
    return meshes
  }
  const initial = draw(0)
  assert.equal(initial.length, 7)
  let released = false
  initial[0].geometry.addEventListener('dispose', () => {
    released = true
  })
  for (let i = 1; i <= 60; i++) draw(i)
  const overBridge = draw(bridge.start)
  assert.ok(released)
  for (const { geometry } of overBridge) {
    const coords = geometry.getAttribute('uv')
    const xyz = geometry.getAttribute('position')
    const idx = geometry.getIndex()!
    assert.ok(idx.array.every((i) => i < xyz.count))
    assert.ok(xyz.array.every(Number.isFinite))
    const start = coords.getY(0)
    for (let i = 0; i < xyz.count; i += 113) {
      const r = coords.getX(i),
        s = coords.getY(i)
      assert.ok(s >= start && s <= start + section)
      if (r === 0 && geometry.getAttribute('bed').getX(i) < 0)
        assert.equal(xyz.getY(i), Math.fround(ground(s, r)))
    }
  }
  draw(finish)
  draw(0)
})
