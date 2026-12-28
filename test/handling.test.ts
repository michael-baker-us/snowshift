import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PhysicsClock } from '../src/shared/physicsClock.ts'
import { turnKeys } from '../src/shared/steering.ts'
import { RallyControls } from '../src/rally/controls.ts'
import { step as roadStep } from '../src/rally/drive.ts'
import { Helm, throttleStep } from '../src/sea/helm.ts'
import { Cutter, step as seaStep } from '../src/sea/navigation.ts'
import { RideControls } from '../src/snow/controls.ts'
import { tick } from '../src/snow/physics.ts'

test('the simulation clock retains partial steps, catches up at 30 Hz and discards time on restart', () => {
  for (const step of [tick, roadStep, seaStep]) {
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

test('a throttle reversal leaves the same boat speed and position at different display rates', () => {
  function run(rate: number) {
    const clock = new PhysicsClock(seaStep)
    const boat = new Cutter(false, 0)
    for (let i = 0; i < rate * 2; i++) {
      const direction = i < rate / 2 ? 1 : i < rate ? -1 : 0
      clock.add(1 / rate)
      while (clock.take()) {
        boat.throttle = throttleStep(boat.throttle, direction)
        boat.advance(0, 0, [])
      }
    }
    assert.ok(boat.throttle < 0 && boat.speed > 0)
    return [boat.throttle, boat.speed, boat.distance]
  }
  const baseline = run(60)
  assert.deepEqual(run(30), baseline)
  assert.deepEqual(run(120), baseline)
})

test('opposite keys centre every ride and releasing both cannot reapply a buffered turn', () => {
  const keys = new Set(['ArrowLeft', 'KeyD'])
  const helm = new Helm()
  const rally = new RallyControls()
  const snow = new RideControls()
  const input = { rider: 'skier' as const, turn: 0, tuck: 0, throttle: 0, brake: 0 }
  for (const key of keys) {
    helm.tapKey(key)
    rally.keyDown(key)
    snow.keyDown(key)
  }
  function check() {
    snow.read(input, keys, 1, tick)
    assert.equal(input.turn, 0)
    assert.equal(rally.read(15, 0, false).steer, 0)
    assert.equal(helm.steer(turnKeys(keys), 15, false), 0)
  }
  check()
  for (const key of keys) rally.keyUp(key)
  keys.clear()
  check()
})

test('a missed thumb swipe steers once, but a cancelled touch never starts a turn or trick', () => {
  for (const cancel of [true, false]) {
    const helm = new Helm()
    helm.setPad(1)
    helm.release('pad', cancel)
    const rally = new RallyControls()
    rally.press(1, 100, 500, 430, 932)
    rally.move(1, 240, 500)
    rally.release(1, cancel)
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
      assert.equal(helm.steer(undefined, 0, false) > 0, !cancel && i < 5)
      assert.equal(rally.read(0, 0, false).steer > 0, !cancel && i < 6)
    }
    snow.applyTricks(input, 0.04, tick, false)
    assert.equal(input.trick, cancel ? null : 'right')
  }
})

test('sampled steering unwinds on release even if the thumb moved just before lifting', () => {
  const helm = new Helm()
  helm.press(100, 500, 0)
  helm.move(240, 500, 430, 932)
  assert.equal(helm.steer(undefined, 0, false), 1)
  helm.release('drag', false)
  assert.equal(helm.steer(undefined, 0, false), 0)
  const rally = new RallyControls()
  rally.press(1, 100, 500, 430, 932)
  rally.move(1, 240, 500)
  assert.equal(rally.read(18, 0, true).steer, 1)
  rally.release(1)
  assert.equal(rally.read(18, 0, true).steer, 0)
})
