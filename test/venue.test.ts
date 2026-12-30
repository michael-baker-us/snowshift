import { modelMesh } from '../src/snow/rendering/models.ts'
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readModel } from '../scripts/readModel.ts'
import {
  BoxGeometry,
  MeshBasicMaterial,
  InstancedMesh,
  Frustum,
  Group,
  Matrix4,
  Texture,
} from 'three/webgpu'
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
import { venueBatch } from '../src/snow/scenery/venueBatch.ts'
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
  const all = new Frustum()
  for (const plane of all.planes) plane.constant = 1e6
  const air = Object.assign(weather(), { night: uniform(0) })
  const update = stands(scene, air, uniform(0), models, new Texture(), 'original', new Texture())
  const matrix = new Matrix4()
  for (const [name, layout] of [
    ['Gallery', galleries],
    ['Floodlight', () => towers],
  ] as const) {
    const geo = modelMesh(models, name).geometry
    const far = modelMesh(models, name + 'Far').geometry
    assert.equal(far.attributes.position, geo.attributes.position)
    assert.ok(far.index!.count < geo.index!.count * 0.4)
    const batches = scene.children.filter(
      (m): m is InstancedMesh =>
        m instanceof InstancedMesh && (m.geometry === geo || m.geometry === far),
    )
    assert.equal(batches.length, 2)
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
      update({ d, x: 0, y: parkHeight(0, d) }, { view: all, sunlight: all, eyeZ: -d })
      const visible = new Set()
      for (const mesh of batches)
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix)
          const [x, y, z] = matrix.elements.slice(12, 15)
          assert.ok(Math.abs(y - parkHeight(x, -z)) < 0.001)
          visible.add(x.toFixed(1) + '/' + -z)
        }
      assert.equal(visible.size, batches[0].count + batches[1].count)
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

test('park batches preserve offscreen shadow casters, cull faded signs and reuse static transforms', () => {
  const scene = new Group()
  const batch = venueBatch(scene, new BoxGeometry(), new MeshBasicMaterial(), 4)
  const mesh = scene.children[0] as InstancedMesh
  const view = new Frustum(),
    sunlight = new Frustum()
  for (const plane of [...view.planes, ...sunlight.planes]) plane.constant = 1000
  view.planes[0].setComponents(1, 0, 0, 0)
  sunlight.planes[0].setComponents(-1, 0, 0, 0)
  const transform = new Matrix4()
  batch.set(0, transform.makeTranslation(12, 0, -20))
  batch.set(1, transform.makeTranslation(-12, 0, -80))
  batch.set(2, transform.makeTranslation(12, 0, -210))
  batch.set(3, transform.makeTranslation(-12, 0, -145))
  const parkView = { view, sunlight, eyeZ: 0 }
  batch.update(4, 0, parkView)
  assert.equal(mesh.count, 2)
  mesh.getMatrixAt(0, transform)
  assert.equal(transform.elements[12], -12)
  const version = mesh.instanceMatrix.version
  batch.update(4, 0, parkView)
  assert.equal(mesh.instanceMatrix.version, version)
  Reflect.apply(mesh.onBeforeShadow, mesh, [])
  assert.equal(mesh.count, 1)
  Reflect.apply(mesh.onAfterShadow, mesh, [])
  assert.equal(mesh.count, 2)
  batch.update(1, 100, parkView)
  assert.equal(mesh.visible, false)
  assert.equal(mesh.castShadow, false)
})
