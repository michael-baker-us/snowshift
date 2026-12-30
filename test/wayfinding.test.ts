import assert from 'node:assert/strict'
import test from 'node:test'
import { MeshLambertNodeMaterial } from 'three/webgpu'
import { weather } from '../src/snow/atmosphere/weather.ts'
import { markerWeather } from '../src/snow/wayfinding/markerWeather.ts'
import { nearby } from '../src/snow/crown/basalt.ts'
import { ceiling, deck, ground, high, lanes } from '../src/snow/crown/layout.ts'
import { raceHeight, routeDistance } from '../src/snow/prism/route.ts'
import { lipWidth } from '../src/snow/terrain/takeoffs.ts'
import {
  junctions,
  mountainLine,
  routes,
  trailNames,
  valleyLength,
} from '../src/snow/terrain/trails.ts'
import { crownLabel } from '../src/snow/ui/trailDrawing.ts'
import { trialBuffers } from '../src/snow/wayfinding/trialMarkers.ts'
import { trialPlan, timing, takeoffs } from '../src/snow/wayfinding/trialPlan.ts'

for (const id of ['prism', 'crown'] as const) {
  test(id + ' marks each takeoff in advance and keeps the landing visually distinct', () => {
    const plan = trialPlan(id)
    assert.deepEqual(
      plan.filter((m) => m.kind === 'gate').map((m) => m.d),
      timing[id],
    )
    for (const [i, { lip, x, length }] of takeoffs[id].entries()) {
      for (const side of [-1, 1]) {
        const edge = plan.filter((m) => m.side === side && m.lane === 'jump')
        const approach = edge.filter((m) => m.kind === 'approach' && m.index === i)
        assert.equal(approach.length, 1)
        assert.ok(lip - approach[0].d > 30 && lip - approach[0].d < 50)
        assert.ok(edge.some((m) => m.kind === 'lip' && m.d === lip && m.x === x + side * lipWidth))
        assert.ok(
          edge.some(
            (m) =>
              m.kind === 'landing' &&
              m.d > lip + length &&
              m.d < lip + length + 20 &&
              (m.x - x) * side > lipWidth,
          ),
        )
      }
    }
  })
  test(id + ' plants markers clear of the riding lines on their own floor', () => {
    let upper = 0
    for (const { x, d, y, kind } of trialPlan(id)) {
      if (kind === 'gate') continue
      if (id === 'prism') {
        assert.equal(y, raceHeight(x, d))
        assert.ok(routeDistance(x, d) >= 3)
        continue
      }
      const roof = deck(x, d)
      if (roof && y === high(roof, x, d)) upper++
      else {
        assert.equal(y, ground(x, d))
        if (roof) assert.ok(ceiling(roof, x, d) > y + 3)
      }
      for (const [i, u] of lanes(d).entries()) {
        const a = i === 0 && deck(u, d)
        const floor = a ? high(a, u, d) : ground(u, d)
        assert.ok(Math.hypot(x - u, y - floor) >= 3)
      }
      assert.ok(
        !nearby(d)?.some(
          ([u, base, v, r, h]) =>
            Math.hypot(x - u, d - v) < r + 1.3 && base + h >= y && base < y + 3,
        ),
      )
    }
    if (id === 'crown') assert.ok(upper >= 30)
  })
  test(id + ' shares bounded, indexed marker buffers with fixed sleeves and flexible tails', () => {
    const buffers = trialBuffers(id)
    assert.equal(trialBuffers(id), buffers)
    let count = 0,
      sleeves = 0,
      tips = 0
    for (const geo of buffers) {
      const { position, uv, flex } = geo.attributes
      count += position.count
      assert.equal(flex.itemSize, 4)
      assert.equal(flex.count, position.count)
      assert.equal(uv.count, position.count)
      assert.ok(geo.index?.array.every((i) => i < position.count))
      for (const attr of Object.values(geo.attributes)) assert.ok(attr.array.every(Number.isFinite))
      for (let i = 0; i < position.count; i++) {
        // Each pennant starts in the same position as the shaft. Its
        // free edge has both a reach and a nonzero ripple amplitude.
        if (flex.getX(i) > 0) {
          assert.ok(flex.getY(i) > 0)
          tips++
        } else if (flex.getY(i) === 0 && flex.getW(i) > 0) sleeves++
        assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1)
      }
    }
    assert.ok(sleeves > 0 && tips > 0 && count < 50000)
  })
}

test('the map differentiates the same x and d on the high bridge and tunnel floor', () => {
  const d = 210,
    x = lanes(d)[0]
  assert.ok(deck(x, d))
  assert.equal(crownLabel(x, d, true, -1), trailNames.crown[2])
  assert.equal(crownLabel(x, d, false, -1), trailNames.crown[0])
  assert.equal(crownLabel(0, 1200, true, -1), 'Crown Spiral')
})

test('direction boards follow the actual branch, including both return traverses', () => {
  for (const id of ['pass', 'aurora', 'cinder', 'cloudbreak'] as const) {
    for (const base of [0, valleyLength, 9 * valleyLength]) {
      const [first, ...branches] = junctions(id, base)
      assert.deepEqual(
        first.labels.map((l) => l.arrow),
        [-1, 0, 1],
      )
      assert.equal(branches.length, 6)
      for (const { x, d, labels } of branches) {
        const from = labels.find((l) => l.arrow === 0)!.trail
        const to = labels.find((l) => l.arrow !== 0)!
        assert.ok(trailNames[id][to.trail])
        const stem = routes(id, d)[from] + mountainLine(id, d)
        assert.ok(Math.abs(x - stem) > 5)
        const next = routes(id, d + 64)
        assert.equal(to.arrow, Math.sign(next[to.trail] - next[from]))
        assert.equal(to.arrow, Math.sign(x - stem))
      }
    }
  }
})

test('wind reversals ease across frames and calm conditions settle the markers', () => {
  const air = weather()
  const { gust, update } = markerWeather(new MeshLambertNodeMaterial(), air, 213, 270)
  function sample(time: number, wind: 'right' | 'left' | 'calm') {
    air.clock.value = time
    air.flow.condition = wind
    air.flow.update(time, { x: 0, d: 120 }, [])
    update(0, 120)
    return gust.value
  }
  const right = sample(0, 'right')
  assert.ok(right > 0)
  const firstFrame = sample(1 / 60, 'left')
  assert.ok(firstFrame > 0 && firstFrame < right)
  assert.ok(sample(1, 'left') < -0.5)
  assert.ok(Math.abs(sample(2, 'calm')) < 0.01)
})
