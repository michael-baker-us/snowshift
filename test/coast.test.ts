import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three/webgpu'
import { coastSides, coastRotation, islands, shore } from '../src/sea/chart.ts'
import { beacon, rangeLight, headlands, ledge, escarpment } from '../src/sea/headlands.ts'
import { beamReach } from '../src/sea/lights.ts'

test('coastal walls follow the collision and surf contour at sea level', () => {
  for (const p of islands)
    for (let i = 0; i < 96; i++) {
      const a = (i * Math.PI) / 48
      const base = ledge(p, a, 0)
      assert.equal(base.height, 0)
      assert.equal(base.radius, shore(p, a))
      let h = 0
      for (let k = 1; k <= 20; k++) {
        const wall = ledge(p, a, k / 20)
        assert.ok(wall.radius > 0 && wall.height > h)
        h = wall.height
      }
      assert.ok(Math.abs(ledge(p, a + 2 * Math.PI, 1).radius - ledge(p, a, 1).radius) < 1e-8)
    }
})

test('the cliff mesh has valid triangles and the scan stays below the tower foundations', () => {
  const { positions, colors, indices } = headlands()
  assert.equal(positions.length, colors.length)
  assert.ok(positions.every(Number.isFinite))
  assert.ok(colors.every(Number.isFinite))
  assert.equal(indices.length % 3, 0)
  assert.ok(indices.every((i) => Number.isInteger(i) && i >= 0 && 3 * i < positions.length))
  for (const p of [beacon, rangeLight]) {
    for (let strip = 0; strip < 5; strip++)
      for (let x = -20; x <= 20; x++) {
        const top = escarpment(p, strip, 5, x, 9.8, 4.1)
        assert.ok(top.y < p.high)
        assert.ok(escarpment(p, strip, 5, x, 0, 4.1).y < 0)
      }
  }
})

test('the lighthouse beam stops at the west wall and clears it from above', () => {
  const lamp = new Vector3(beacon.x, beacon.high + 23.32, beacon.z)
  const west = new Vector3(-1, 0, 0)
  const reach = beamReach(lamp, west)
  assert.ok(reach > 20 && reach < 80)
  lamp.y = 400
  assert.equal(beamReach(lamp, west), 315)
})

test('adjacent shoreline corners span a planar wall without an inflated midsection', () => {
  for (const p of islands) {
    const point = (i: number) => {
      const a = coastRotation(p) + (2 * Math.PI * i) / coastSides
      const r = shore(p, a)
      return new Vector3(r * Math.cos(a), 0, r * Math.sin(a))
    }
    for (let i = 0; i < coastSides; i++) {
      const start = point(i),
        end = point(i + 1)
      const line = end.sub(start).normalize()
      assert.ok(
        point(i + 0.5)
          .sub(start)
          .cross(line)
          .length() < 1e-8,
      )
    }
  }
})

test('the coastal scan stays near the surf even under the tallest headlands', () => {
  for (const p of islands.filter((p) => p.high > 40)) {
    for (let i = 0; i < 5; i++) {
      const top = escarpment(p, i, 5, 0, 9.8, 4.1)
      assert.ok(top.y > 0 && top.y < 13)
    }
  }
})
