import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three/webgpu'
import { uniform } from 'three/tsl'
import { weather } from '../src/snow/atmosphere/weather.ts'
import { crownGeometry } from '../src/snow/crown/formation.ts'
import { glaciers } from '../src/snow/prism/glaciers.ts'
import { createTrail } from '../src/snow/scenery/trailStream.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { length } from '../src/snow/terrain/course.ts'
import { styleOrder, type ArtStyle } from '../src/shared/art.ts'

for (const level of ['prism', 'crown'] as const) {
  test(level + ' binds preloaded and partially built snow to the correct view', async () => {
    selectLevel(level)
    const a = createTrail('original', true)
    await a.stream.prime(0, async () => {})
    const scene = new T.Scene()
    const material = new T.MeshStandardNodeMaterial()
    const size = a.stream.live.size
    a.bind(scene, material)
    a.stream.follow(length)
    assert.ok(a.stream.live.has(size - 1))
    assert.equal(scene.children.length, a.stream.live.size * 2)
    for (const { mesh, rear } of a.stream.live.values()) {
      assert.equal(mesh.material, material)
      assert.equal(rear.material, material)
    }
    const b = createTrail('pixel', true)
    b.bind(new T.Scene(), new T.MeshStandardNodeMaterial())
    b.source = {
      miniature: false,
      tiles: a.stream.live,
      templates: a.stream.templates,
      rebuilt: false,
    }
    b.stream.follow(length)
    const tile = b.stream.live.get(1)!
    const first = a.stream.live.get(1)!
    assert.equal(tile.mesh.geometry, first.mesh.geometry)
    assert.equal(tile.margins, first.margins)
    assert.notEqual(tile.items[0], first.items[0])
    assert.notEqual(tile.mesh.material, first.mesh.material)
    a.stream.clear()
    assert.equal(scene.children.length, 0)
    assert.ok(tile.mesh.geometry.index)
    b.stream.clear()
    assert.equal(tile.mesh.geometry.index, null)
  })

  test(
    level + ' reuses cliff buffers by shape, keeping visibility and materials independent',
    () => {
      selectLevel(level)
      function make(style: ArtStyle) {
        const scene = new T.Scene()
        const look = { style, air: weather(), detail: new T.Texture(), maps: null }
        const ground = new T.MeshStandardNodeMaterial()
        ground.maskNode = uniform(1).greaterThan(0)
        const course = { ground, rider: uniform(new T.Vector3()), eye: uniform(new T.Vector3()) }
        const show = level === 'prism' ? glaciers(scene, look) : crownGeometry(scene, course, look)
        const faces = scene.children as T.Mesh[]
        return { faces, show }
      }
      const original = make('original')
      original.show(0)
      for (const style of styleOrder) {
        const next = make(style)
        next.show(1500)
        assert.equal(next.faces.length, original.faces.length)
        assert.ok(original.faces[0].visible)
        assert.ok(!next.faces[0].visible)
        for (const [i, face] of next.faces.entries()) {
          const base = original.faces[i]
          const flags = level === 'crown' && i === next.faces.length - 1
          const special = style === 'poly' || (level === 'crown' && style === 'miniature')
          assert.equal(face.geometry === base.geometry, flags || !special)
          assert.notEqual(face.material, base.material)
        }
      }
    },
  )
}
