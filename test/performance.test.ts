import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three/webgpu'
import { sprayBudget } from '../src/snow/particles/crystals.ts'
import { piste } from '../src/snow/surface/piste.ts'
import { surface } from '../src/snow/surface/surface.ts'
import { drawVisiblePiste } from '../src/snow/surface/pisteGrid.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { length } from '../src/snow/terrain/course.ts'
import { snowLevels } from '../src/snow/terrain/levels.ts'

test('spray follows the densest surviving launch, including impacts and overwritten slots', () => {
  for (const miniature of [true, false]) {
    for (const batch of [16, 24, 48, 80]) {
      const budget = sprayBudget(batch, miniature)
      assert.equal(budget.width(0), 0)
      budget.emit(0, 1, 0)
      budget.emit(1, 0.1, 0.4)
      assert.equal(budget.width(0.94), batch)
      const glide = budget.width(0.97)
      assert.ok(glide >= (miniature ? Math.pow(0.1, 0.471) : 0.1) * batch)
      assert.ok(glide < batch)
      assert.equal(glide % 4, 0)
      budget.emit(1, 0, 1.1)
      assert.equal(budget.width(1.1), 0)
      budget.emit(2, 1, 1.12)
      budget.reset()
      assert.equal(budget.width(0), 0)
    }
  }
})

test('camera cuts keep every visible snow triangle on both sides of the strip wrap', () => {
  const tiles = new Map(
    [-1, 0, 1].map((i) => [i, { mesh: piste(undefined, i * length, (i + 1) * length, []) }]),
  )
  for (const [refine, limited, samples] of [
    [false, false, 8],
    [true, false, 12],
    [true, true, 8],
    [false, true, 4],
  ] as const) {
    const layer = surface(undefined, refine, limited)
    const { attributes, index } = layer.mesh.geometry
    const position = attributes.position
    for (let d = 0; d < 45; d += 3) {
      layer.follow(d, tiles)
      const depth = layer.front - layer.back
      const strip = (position.count / (depth * samples + 1) - 1) * 6
      for (const behind of [0, 3.1, 7, 12, 18]) {
        layer.show(d - behind)
        const ranges = [layer.mesh, layer.wrap].filter((mesh) => mesh.visible)
        const rows = new Set<number>()
        for (const mesh of ranges) {
          assert.equal(mesh.geometry.index, index)
          assert.equal(mesh.geometry.attributes.position, position)
          const { start, count } = mesh.geometry.drawRange
          for (let i = start; i < start + count; i += strip) {
            const back = -position.getZ(index!.getX(i))
            assert.ok(Math.abs(-position.getZ(index!.getX(i + 2)) - back - 1 / samples) < 1e-5)
            assert.ok(!rows.has(back))
            rows.add(back)
          }
        }
        const first = Math.max(layer.back, Math.floor((d - behind) * samples) / samples)
        assert.ok(Math.abs(Math.min(...rows) - first) < 1e-5)
        assert.ok(Math.abs(Math.max(...rows) - layer.front + 1 / samples) < 1e-5)
        assert.equal(rows.size, Math.round((layer.front - first) * samples))
      }
    }
  }
})

test('cropped tiles preserve every in-view vertex and reuse one index per mountain layout', () => {
  const camera = new PerspectiveCamera(55, 0.46, 0.1, 410)
  const frustum = new Frustum()
  const point = new Vector3()
  try {
    for (const level of snowLevels) {
      selectLevel(level)
      const tile = piste(undefined, length, 2 * length, []).geometry
      const other = piste(undefined, 2 * length, 3 * length, []).geometry
      assert.equal(tile.index, other.index)
      const positions = tile.attributes.position
      for (const x of level === 'prism' ? [0] : [-128, 0, 139]) {
        camera.position.set(x, 2, 0)
        camera.lookAt(x, -33, -112)
        camera.updateMatrixWorld()
        frustum.setFromProjectionMatrix(
          new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        )
        for (const far of [false, true]) {
          const drawn = drawVisiblePiste(tile, frustum, far)
          assert.ok(drawn)
          const { start, count } = tile.drawRange
          const indices = tile.index!.array.subarray(start, start + count)
          const seen = new Set(indices)
          let visible = 0
          for (let i = 0; i < positions.count; i++) {
            point.fromBufferAttribute(positions, i)
            if (far && Math.round(-point.z * 2) % 3) continue
            if (!frustum.containsPoint(point)) continue
            visible++
            assert.ok(seen.has(i), level + ' cropped visible vertex ' + i)
          }
          assert.ok(visible > 0)
          // The entire narrow race track fits in the frustum.
          const full = other.drawRange.count / (far ? 3 : 1)
          assert.ok(level === 'prism' ? count <= full : count < full)
        }
      }
    }
  } finally {
    selectLevel('pass')
  }
})
