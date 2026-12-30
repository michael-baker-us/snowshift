import assert from 'node:assert/strict'
import test from 'node:test'
import { RideControls, swipeRide } from '../src/snow/input/controls.ts'
import { Swipes } from '../src/snow/input/swipes.ts'
import { height } from '../src/snow/terrain/heightfield.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { Trial, raceTime } from '../src/snow/prism/trial.ts'
import {
  finish,
  halfWidth,
  lips,
  raceLine,
  raceTangent,
  sector,
  startLine,
} from '../src/snow/prism/route.ts'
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

function onBend(d: number, offset: number, rider: Rider = 'skier') {
  const s = new Sled()
  s.setRider(rider)
  // Pass each gate and jump before setting up the same boosted approach.
  for (let i = 0; i < 15000 && s.d < d; i++) s.step({ tuck: 1, throttle: 1 }, [], () => {})
  assert.ok(s.d >= d)
  s.x = raceLine(s.d) + offset
  s.y = height(s.x, s.d)
  s.v = 52
  s.vx = s.v * raceTangent(s.d)
  s.yaw = s.contactYaw = -Math.atan(raceTangent(s.d))
  assert.ok(s.ground)
  return s
}

const lane = (s: Sled) => s.x - raceLine(s.d)

test('a key or swipe can pull away from the outside rail even on the fastest bends', () => {
  selectLevel('prism')
  try {
    for (const [d, direction] of [
      [70, 1],
      [155, -1],
      [1490, -1],
    ]) {
      for (const swipe of [false, true]) {
        const s = onBend(d, -8.8 * direction)
        const hits = s.trial!.strikes
        const controls = new RideControls()
        const swipes = new Swipes()
        const keys = new Set(['KeyW'])
        const input = {
          rider: 'skier' as const,
          turn: 0,
          throttle: 0,
          tuck: 0,
          brake: 0,
          brakeTurn: 0,
        }
        if (swipe) {
          swipes.press(1, 200, 400, 402, 844, 1)
          swipes.move(1, 200 + direction * 72, 400)
          swipes.release(1)
        } else {
          const key = direction > 0 ? 'KeyD' : 'KeyA'
          controls.keyDown(key)
          keys.add(key)
        }
        for (let i = 0; i < 48; i++) {
          controls.read(input, keys, 1, tick, s.v, s.vx)
          swipeRide(swipes, input, keys, s.v, false, tick)
          s.step(input, [], () => {})
        }
        assert.ok(direction * lane(s) > -6, 'failed to clear rail near ' + d)
        assert.equal(s.trial!.strikes, hits)
      }
    }
  } finally {
    selectLevel('pass')
  }
})

test('light pressure, reversing and releasing a carve control the lane for every rider', () => {
  selectLevel('prism')
  try {
    for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
      const s = onBend(70, 0, rider)
      const move = (turn: number, steps: number) => {
        for (let i = 0; i < steps; i++) s.step({ turn }, [], () => {})
        return s.vx - s.v * raceTangent(s.d)
      }
      assert.ok(move(0.1, 30) > 1)
      assert.ok(move(1, 30) > 14)
      assert.ok(move(-1, 20) < 0)
      assert.ok(move(-1, 20) < -14)
      assert.ok(Math.abs(move(0, 28)) < 2)
    }
  } finally {
    selectLevel('pass')
  }
})

test('steering back off either rail releases the rider after one impact', () => {
  selectLevel('prism')
  try {
    for (const direction of [-1, 1]) {
      const s = onBend(75, direction * 8)
      for (let i = 0; i < 32; i++) s.step({ turn: direction }, [], () => {})
      assert.equal(s.trial!.strikes, 1)
      for (let i = 0; i < 45; i++) s.step({ turn: -direction }, [], () => {})
      assert.ok(direction * lane(s) < 6)
      assert.equal(s.trial!.strikes, 1)
    }
  } finally {
    selectLevel('pass')
  }
})
