import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PhysicsClock } from '../src/shared/physicsClock.ts'
import { RideControls } from '../src/snow/controls.ts'
import { tick } from '../src/snow/physics.ts'

test('the simulation clock retains partial steps, catches up at 30 Hz and discards time on restart', () => {
  for (const step of [tick]) {
    for (const rate of [30, 60, 90, 120, 144]) {
      const clock = new PhysicsClock(step)
      let count = 0
      for (let i = 0; i < rate; i++) {
        clock.add(1 / rate)
        while (clock.take()) count++
      }
      assert.equal(count, 1 / step)
      assert.ok(clock.remainder < 1e-9)
      clock.add(1.5 * step)
      assert.ok(clock.take())
      assert.ok(!clock.take())
      assert.ok(Math.abs(clock.remainder - step / 2) < 1e-9)
      clock.reset()
      assert.equal(clock.remainder, 0)
    }
  }
})

test('opposite keys centre every ride and releasing both cannot reapply a buffered turn', () => {
  const keys = new Set(['ArrowLeft', 'KeyD'])
  const snow = new RideControls()
  const input = { rider: 'skier' as const, turn: 0, tuck: 0, throttle: 0, brake: 0 }
  for (const key of keys) {
    snow.keyDown(key)
  }
  function check() {
    snow.read(input, keys, 1, tick)
    assert.equal(input.turn, 0)
  }
  check()
  keys.clear()
  check()
})

test('a missed thumb swipe steers once, but a cancelled touch never starts a turn or trick', () => {
  for (const cancel of [true, false]) {
    const snow = new RideControls()
    snow.press(1, 100, 500, 430, 932, 1)
    snow.move(1, 240, 400)
    snow.release(1, cancel)
    const input = {
      rider: 'snowboarder' as const,
      turn: 0,
      tuck: 0,
      throttle: 0,
      brake: 0,
      jump: false,
      jumpHeld: false,
      trick: null,
    }
    const keys = new Set<string>()
    for (let i = 0; i < 10; i++) {
      snow.read(input, keys, 1, tick)
      assert.equal(snow.stick, null)
      assert.equal(input.turn > 0, !cancel && i < 2)
    }
    snow.applyTricks(input, 0.04, tick, false)
    assert.equal(input.trick, cancel ? null : 'right')
  }
})
