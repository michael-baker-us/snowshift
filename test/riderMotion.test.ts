import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { RiderStance } from '../src/snow/rider/stance.ts'
import { RiderMotion } from '../src/snow/rider/riderMotion.ts'
import { grade, height } from '../src/snow/terrain/heightfield.ts'

function posture(side: number, hz: number) {
  const motion = new RiderMotion(),
    s = new Sled()
  s.setRider('skier')
  s.v = 14
  s.steer = side * 0.8
  s.wind = side * 10
  s.brush = 0.45
  s.brushSide = side
  const loaded = s.runners[side > 0 ? 1 : 0]
  loaded.load = 1.65
  loaded.plow = 0.72
  loaded.depth = 0.88
  loaded.churn = 0.65
  const [gx, gd] = grade(0, 0)
  for (let i = 0; i < hz / 2; i++) motion.update(s, gx, gd, 1 / hz)
  return { s, motion }
}

test('a loaded ski sinks, the rider balances and the near shoulder protects against branches', () => {
  const right = posture(1, 60).motion
  assert.ok(right.lift < -0.008 && right.guard > 0.8)
  assert.ok(right.balance > 0.4 && right.look > 0.5 && right.crosswind > 0.5)
  for (const hz of [30, 60, 120]) {
    const left = posture(-1, hz).motion
    for (const key of ['guard', 'balance', 'lift', 'crosswind', 'look'] as const)
      assert.ok(Math.abs(right[key] + left[key]) < 1e-6, key)
  }
})

test('legs anticipate a roller along the velocity vector and release on takeoff', () => {
  const s = new Sled()
  s.setRider('snowboarder')
  s.v = 16
  s.d = 57
  s.y = height(s.x, s.d)
  const [gx, gd] = grade(s.x, s.d)
  const move = new RiderMotion()
  for (let i = 0; i < 30; i++) move.update(s, gx, gd, tick)
  assert.ok(move.absorb > 0.2)
  s.ground = false
  for (let i = 0; i < 60; i++) move.update(s, gx, gd, tick)
  assert.ok(move.absorb < 0.01 && move.lift === 0)
})

test('tucking reduces the lateral impulse of a gust without cancelling it', () => {
  const drift = (tuck: number, wind: number) => {
    const s = new Sled()
    s.setRider('skier')
    s.v = 10
    s.wind = wind
    s.tuck = tuck
    for (let i = 0; i < 30; i++) s.step({ tuck }, [], () => {})
    return s.vx
  }
  const standing = drift(0, 12) - drift(0, 0)
  const low = drift(1, 12) - drift(1, 0)
  assert.ok(low > 0 && low < 0.7 * standing)
})

test('the knees catch one landing impulse and settle at the same rate across refresh rates', () => {
  for (const hz of [30, 60, 120]) {
    const s = new Sled()
    const pose = new RiderMotion()
    s.setRider('skier')
    s.v = 15
    s.vy = -7
    s.ground = false
    pose.update(s, 0, -0.2, 1 / hz)
    s.ground = true
    s.compression = 1
    s.vy = -3
    for (let i = 0; i < hz / 10; i++) pose.update(s, 0, -0.2, 1 / hz)
    assert.ok(pose.flex > 0.07 && pose.flex <= 0.085)
    for (let i = 0; i < hz; i++) pose.update(s, 0, -0.2, 1 / hz)
    assert.ok(Math.abs(pose.flex) < 0.0001)
  }
})

test('a stationary preview starts without the previous rider’s lean or landing load', () => {
  const { s } = posture(1, 60)
  const stance = new RiderStance()
  s.compression = 0.7
  const [gx, gd] = grade(s.x, s.d)
  for (let frame = 0; frame < 30; frame++) stance.update(s, 1, 1 / 60, gx, gd, 'original')
  assert.ok(stance.load > 0 && stance.landing > 0)

  const board = new Sled()
  board.setRider('snowboarder')
  const fresh = new RiderStance()
  for (const pose of [stance, fresh]) pose.update(board, 0, 0, gx, gd, 'original')
  assert.equal(stance.load, 0)
  assert.equal(stance.landing, 0)
  assert.equal(stance.flex, fresh.flex)
  assert.equal(stance.twist, fresh.twist)
  assert.equal(stance.response.flex, fresh.response.flex)
})
