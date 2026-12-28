import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RideControls } from '../src/controls.ts'

function start() {
  const controls = new RideControls()
  controls.press(1, 110, 450, 402, 780, 1)
  return controls
}

test('a thumb has a quiet centre, progressive travel and a floating limit', () => {
  const controls = start()
  const input: Parameters<RideControls['read']>[0] = {
    turn: 0,
    tuck: 0,
    brake: 0,
    throttle: 0,
    rider: 'snowmobile',
  }
  const move = (x: number, y: number) => {
    controls.move(1, x, y)
    controls.read(input, new Set(), 1)
  }
  move(114, 443)
  assert.deepEqual([input.turn, input.throttle, input.brake], [0, 0, 0])
  move(150, 415)
  assert.ok(input.turn > 0 && input.turn < 0.5)
  assert.ok(input.throttle > 0 && input.throttle < 0.5)
  move(350, 250)
  assert.deepEqual([input.turn, input.throttle], [1, 1])
  move(260, 351)
  assert.ok(input.turn < 0 && input.brake > 0 && input.brake < 1)
  assert.equal(input.throttle, 0)
})

test('the second thumb separates speed from steering and either thumb can lift first', () => {
  const c = start()
  const input: Parameters<RideControls['read']>[0] = {
    turn: 0,
    tuck: 0,
    brake: 0,
    throttle: 0,
    rider: 'skier',
  }
  const keys = new Set<string>()
  c.move(1, 180, 360)
  c.press(2, 320, 504, 402, 780, 1)
  c.move(2, 190, 414)
  c.read(input, keys, 1)
  assert.ok(input.turn > 0)
  assert.equal(input.tuck, 1)
  c.release(2)
  c.move(1, 180, 360)
  c.read(input, keys, 1)
  assert.ok(input.turn > 0)
  assert.equal(input.tuck, 0)
  c.press(3, 320, 504, 402, 780, 1)
  c.move(3, 320, 576)
  c.release(1)
  c.read(input, keys, 1)
  assert.deepEqual([input.turn, input.brake], [0, 1])
  c.reset()
  c.move(3, 320, 200)
  c.read(input, keys, 1)
  assert.deepEqual([input.turn, input.tuck, input.brake], [0, 0, 0])
})

test('keyboard braking overrides touch power and held forward, then returns to tuck', () => {
  const c = start()
  const input: Parameters<RideControls['read']>[0] = {
    turn: 0,
    tuck: 0,
    brake: 0,
    throttle: 0,
    rider: 'snowboarder',
  }
  c.move(1, 110, 350)
  c.read(input, new Set(['KeyW', 'Space']), 1)
  assert.deepEqual([input.tuck, input.throttle, input.brake], [0, 0, 1])
  c.release(1)
  c.read(input, new Set(['KeyW', 'KeyA']), 0.7)
  assert.deepEqual([input.turn, input.tuck, input.brake], [-0.7, 1, 0])
})
