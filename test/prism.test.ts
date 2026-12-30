import assert from 'node:assert/strict'
import test from 'node:test'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { Trial, raceTime } from '../src/snow/prism/trial.ts'
import { finish, halfWidth, lips, raceLine, sector, startLine } from '../src/snow/prism/route.ts'
import type { Rider } from '../src/snow/types.ts'

test('the start, splits and finish use fractional simulation ticks', () => {
  const t = new Trial()
  t.advance(0, 1, 'snowmobile')
  assert.equal(t.category, undefined)
  t.advance(startLine - 0.1, startLine + 0.1, 'skier')
  assert.equal(t.category, 'skier')
  assert.equal(t.elapsed, tick / 2)
  t.advance(sector - 0.25, sector + 0.25, 'skier')
  assert.equal(t.splits[0], tick)
  t.advance(2 * sector - 0.25, 2 * sector + 0.25, 'snowboarder')
  assert.equal(t.category, 'mixed')
  t.advance(finish - 0.25, finish + 0.25, 'skier')
  assert.equal(t.category, 'mixed')
  assert.ok(t.complete)
  t.advance(finish + 0.25, finish + 0.5, 'skier')
  assert.deepEqual(t.splits, [tick, tick * 2, tick * 3])
  assert.equal(t.elapsed, t.splits[2])
  assert.equal(raceTime(59.9999), '1:00.000')
})

function race(rider: Rider, steer: boolean) {
  const s = new Sled()
  s.setRider(rider)
  const t = s.trial!
  assert.equal(t.elapsed, 0)
  const jumps: number[] = []
  let flight = 0
  for (let i = 0; i < 15000 && !t.complete; i++) {
    // A simple controller with half a second of lookahead, using normal rider input.
    const v = Math.max(12, s.v)
    const offset = raceLine(s.d + v * 0.48) - s.x - s.vx * 0.16
    const turn = !steer || !s.ground ? 0 : Math.max(-1, Math.min(1, offset / (v * 0.28)))
    s.step({ turn, throttle: 1, tuck: 1 }, [], () => {})
    if (!s.ground) flight += tick
    else if (flight) {
      jumps.push(flight)
      flight = 0
    }
    assert.ok(Math.abs(s.x - raceLine(s.d)) < halfWidth)
    assert.ok(Number.isFinite(s.y) && !s.fallen)
  }
  assert.equal(t.category, rider)
  assert.ok(t.complete && s.d >= finish)
  assert.equal(jumps.length, lips.length)
  assert.ok(jumps.every((duration) => duration > 1))
  assert.ok(t.boosts > 0)
  assert.ok(t.splits[0] > 0 && t.splits[1] > t.splits[0] && t.elapsed > t.splits[1])
  return t
}

test('all riders can clear four jumps, beat rail scraping and retry from a clean start', () => {
  try {
    selectLevel('prism')
    for (const id of ['skier', 'snowboarder', 'snowmobile'] as const) {
      const clean = race(id, true)
      const scrape = race(id, false)
      assert.ok(clean.elapsed < 55 && clean.elapsed > 38)
      assert.ok(clean.elapsed < scrape.elapsed * 0.8)
      assert.ok(clean.strikes < scrape.strikes)
    }
  } finally {
    selectLevel('pass')
  }
  assert.equal(new Sled().trial, undefined)
})
