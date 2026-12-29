import assert from 'node:assert/strict'
import { test } from 'node:test'
import { length, section, solidRadius } from '../src/snow/terrain/course.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { center, height, powderDepth } from '../src/snow/terrain/heightfield.ts'
import { closestTrail, mountainLimit, routes, trailGap, valleyLength } from '../src/snow/terrain/trails.ts'

const peaks = ['aurora', 'cinder', 'cloudbreak'] as const
test('all five runs separate, stay on the mountain and merge without a seam', () => {
  for (const id of ['pass', ...peaks] as const) {
    selectLevel(id)
    for (const d of [0, valleyLength, valleyLength * 2]) {
      assert.ok(routes(id, d).every((x) => x === 0))
      assert.ok(Math.abs(height(center(d), d - 0.01) - height(center(d), d + 0.01)) < 0.06)
    }
    const mid = Math.round(valleyLength * 0.5)
    const paths = Array.from(routes(id, mid))
    assert.ok(paths[0] < -150 && paths[4] > 150)
    for (const [i, x] of paths.slice(0, 5).entries()) assert.equal(closestTrail(id, x, mid), i)
    const crossed = [false, false]
    let previous = Array.from(routes(id, 0))
    for (let d = 1; d <= 2 * valleyLength; d++) {
      const row = routes(id, d)
      for (const [i, u] of row.entries()) {
        assert.ok(Math.abs(u) < mountainLimit - 15)
        assert.ok(Math.abs(previous[i] - u) < 1.2, id + ' trail ' + i + ' at ' + d)
        assert.equal(trailGap(id, u, d), 0)
      }
      for (const side of [0, 1]) {
        const link = Math.abs(row[5 + side])
        if (link > 15 && link < Math.abs(row[1 + side * 2]) - 15) crossed[side] = true
      }
      previous = Array.from(row)
    }
    assert.ok(crossed.every(Boolean))
  }
})

test('trees, cabins and rocks leave room for a rider on main runs and traverses', () => {
  for (const id of peaks) {
    selectLevel(id)
    for (let i = 0; i < (2 * valleyLength) / length; i++) {
      for (const p of section(i)) {
        const clearance = trailGap(id, p.x - center(p.d), p.d) - solidRadius(p)
        assert.ok(clearance > 5, id + ' ' + p.type + ' at ' + p.d)
      }
    }
  }
})

// Follow the actual surface and obstacles at 120 Hz. Steer with a short
// lookahead as a player would, without repositioning the skier or setting speed.
test('both outside lines are reachable from the start and reach the next valley', () => {
  for (const id of peaks) {
    selectLevel(id)
    const valleyEnd = valleyLength
    const sectors = Array.from({ length: Math.ceil(valleyEnd / length) + 1 }, (_, i) => section(i))
    for (const branch of [0, 4]) {
      const skier = new Sled()
      skier.setRider('skier')
      let reach = 0,
        sector = -1,
        nearby: ReturnType<typeof section> = []
      for (let n = 0; n < 120 / tick && skier.d < valleyEnd; n++) {
        const index = Math.floor(skier.d / length)
        if (index !== sector) {
          sector = index
          nearby = sectors.slice(Math.max(0, index - 1), index + 2).flat()
        }
        const d = skier.d + skier.v * 0.43
        const dx = center(d) + routes(id, d)[branch] - skier.x - skier.vx * 0.43
        const turn = Math.min(1, Math.max(-1, dx * 0.48))
        skier.step({ turn, tuck: 1 }, nearby, () => {})
        reach = Math.max(reach, (skier.x - center(skier.d)) * Math.sign(branch - 2))
      }
      assert.ok(reach > 165, id + ' branch ' + branch)
      assert.ok(skier.d >= valleyEnd, id + ' valleyEnd')
    }
  }
})

test('the side runs stay on snow with open glades', () => {
  selectLevel('pass')
  assert.ok(section(2).some((p) => Math.abs(p.x - center(p.d)) > 90))
  for (let d = 0; d < 1200; d += 10)
    for (const sign of [-1, 1]) {
      const lane = center(d) + sign * (43 + 8 * Math.sin(0.018 * d))
      assert.ok(powderDepth(lane, d) < 0.67)
      assert.ok(height(lane, d) < height(center(d) + sign * 120, d))
    }
})
