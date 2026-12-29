import { modelMesh } from '../src/snow/rendering/models.ts'
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readModel } from '../scripts/readModel.ts'
import { InstancedMesh, Group, Matrix4, Texture } from 'three/webgpu'
import { uniform } from 'three/tsl'
import {
  feature,
  underBoard,
  galleries,
  parkLength,
  parkHeight,
  selectLevel,
  towers,
} from '../src/snow/terrain/park.ts'
import { section } from '../src/snow/terrain/course.ts'
import { parkRails } from '../src/snow/scenery/rails.ts'
import { stands } from '../src/snow/scenery/stands.ts'
import { weather } from '../src/snow/atmosphere/weather.ts'

afterEach(() => selectLevel('pass'))

test('park service areas stay clear of trees, boulders and chalets', () => {
  selectLevel('park')
  // Six tiles per park, four gallery layouts and a three-tile chalet cycle.
  for (let i = 0; i < 12; i++) {
    for (const { x, d } of section(i)) {
      assert.equal(underBoard(x, d), false)
      const local = d - i * parkLength
      for (const stand of galleries(i)) {
        assert.ok(Math.abs(stand.x - x) >= 5 || Math.abs(stand.d - local) >= 9)
      }
      for (const tower of towers) {
        assert.ok(Math.abs(tower.x - x) >= 3.9 || Math.abs(tower.d - local) >= 3.6)
      }
    }
  }
})

test('Blender gallery and floodlights stay anchored across streaming seams and restarts', async () => {
  const models = await readModel(new URL('../src/assets/summit.glb', import.meta.url))
  const scene = new Group()
  const air = Object.assign(weather(), { night: uniform(0) })
  const update = stands(scene, air, uniform(0), models, new Texture(), 'original', new Texture())
  const matrix = new Matrix4()
  for (const [name, layout] of [
    ['Gallery', galleries],
    ['Floodlight', () => towers],
  ] as const) {
    const geo = modelMesh(models, name).geometry
    const mesh = scene.children.find((m) => m instanceof InstancedMesh && m.geometry === geo)
    assert.ok(mesh instanceof InstancedMesh)
    const { color, position, uv } = geo.attributes
    assert.equal(color.count, position.count)
    assert.equal(uv.count, position.count)
    const ids = Array.from({ length: uv.count }, (_, i) => uv.getX(i))
    assert.ok(ids.includes(5), 'light emitters')
    if (name === 'Gallery')
      assert.ok(
        ids.some((id) => id >= 9),
        'spectator motion weights',
      )
    for (const d of [0, 15, 16, 71, 72, 203, 280, 288, 289, 863, 3045, 0]) {
      update({ d, x: 0, y: parkHeight(0, d) })
      const visible = new Set()
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        const [x, y, z] = matrix.elements.slice(12, 15)
        assert.ok(Math.abs(y - parkHeight(x, -z)) < 0.001)
        visible.add(x.toFixed(1) + '/' + -z)
      }
      assert.equal(visible.size, mesh.count)
      const first = Math.floor(d / parkLength)
      for (let j = first; j <= first + 3; j++) {
        for (const p of layout(j)) {
          const along = j * parkLength + p.d
          if (along > d && along < d + 182) assert.ok(visible.has(p.x.toFixed(1) + '/' + along))
        }
      }
    }
  }
})

test('park rails keep their rendered decks aligned with the physical slide surfaces', () => {
  const stadium = new Group()
  const update = parkRails(stadium, 'original', new Texture())
  const batch = stadium.children[0] as InstancedMesh
  const matrix = new Matrix4()
  for (const index of [0, 1, 25, 500, 0]) {
    update(index * parkLength)
    assert.equal(stadium.children.length, 1)
    assert.ok(batch.count > 0 && batch.count <= batch.instanceMatrix.count)
    for (const side of [-1, 1]) {
      const { x, start, end, rise } = feature(index, side)
      const d = (start + end) / 2
      let matches = 0
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, matrix)
        const [px, py, pz] = matrix.elements.slice(12)
        if (
          Math.abs(px - x) < 0.01 &&
          Math.abs(pz + d) < 0.01 &&
          Math.abs(py - (0.128 + rise - 0.315 * d)) < 0.01
        )
          matches++
      }
      assert.equal(matches, 1)
    }
  }
})
