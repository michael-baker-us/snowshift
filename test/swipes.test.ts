import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JumpSwipe, Swipes } from '../src/snow/input/swipes.ts'
import { swipeRide, RideControls } from '../src/snow/input/controls.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import type { Rider, Level } from '../src/snow/types.ts'

function start(w: Swipes, sensitivity = 1) {
  assert.ok(w.press(1, 150, 410, 402, 840, sensitivity))
}
function flick(w: Swipes, dx: number, dy = 0, air = false) {
  start(w)
  const cue = w.move(1, 150 + dx, 410 + dy, air)
  w.release(1)
  return cue
}

function pointer(timeStamp: number, clientX = 150, clientY = 410, pointerId = 1) {
  return { pointerId, clientX, clientY, timeStamp }
}

test('rail flicks spin immediately and keep the same thumb reversal as an air spin', () => {
  const jump = new JumpSwipe()
  const w = new Swipes()
  for (const dir of [-1, 1]) {
    const x = 150 + dir * 60
    for (const delay of [60, 230]) {
      start(w)
      jump.press(pointer(0), false)
      assert.equal(jump.move(pointer(delay, x), false), false)
      assert.equal(w.move(1, x, 410, false, true), dir < 0 ? 'left' : 'right')
      assert.ok(w.trick)
      assert.equal(w.spinPressure, dir)
      assert.equal(w.move(1, x, 410, false, true), undefined)
      assert.equal(w.move(1, 150, 410, false, true), dir < 0 ? 'right' : 'left')
      assert.equal(w.spinPressure, -dir)
      assert.equal(w.release(1), undefined)
      assert.equal(w.sample(tick), 0)
    }
    jump.press(pointer(0), false)
    assert.equal(jump.move(pointer(230, x, 314), false), true)
    assert.equal(Math.sign(jump.lateral), dir)
  }
})

test('rail swipes keep power, braking and the box slide hook separate from flips', () => {
  const w = new Swipes()
  start(w)
  assert.equal(w.move(1, 152, 347, false, true), 'up')
  assert.ok(w.power && !w.trick)
  w.release(1)
  start(w)
  assert.equal(w.move(1, 220, 410, false, true), 'right')
  assert.ok(w.power && w.trick)
  w.move(1, 222, 460, false, true)
  assert.ok(w.slash > 0.45 && !w.brake)
  w.release(1)
  assert.equal(w.slash, 0)
  start(w)
  assert.equal(w.move(1, 151, 475, false, true), 'down')
  assert.ok(w.brake && !w.trick && !w.power)
})

test('only a stationary hold followed by an upward swipe jumps, once per stroke', () => {
  const jump = new JumpSwipe()
  jump.press(pointer(0), false)
  assert.equal(jump.move(pointer(90, 149, 354), false), false) // quick up is speed
  assert.equal(jump.move(pointer(220, 149, 300), false), false)

  for (const [x, y] of [
    [192, 375],
    [150, 444],
    [98, 412],
  ]) {
    jump.press(pointer(0), false)
    assert.equal(jump.move(pointer(300, x, y), false), false)
    assert.equal(jump.move(pointer(350, 150, 316), false), false)
  }
  jump.press(pointer(0), false)
  assert.equal(jump.move(pointer(150, 153, 405), false), false)
  assert.equal(jump.move(pointer(220, 150, 330, 2), false), false)
  assert.equal(jump.move(pointer(240, 162, 364), false), true)
  assert.equal(jump.move(pointer(270, 162, 305), false), false)
})

test('lifting, pausing or going airborne clears the jump without a delayed pop', () => {
  const jump = new JumpSwipe()
  const start = performance.now() - 500
  const up = pointer(start + 550, 150, 345)
  jump.press(pointer(start), false)
  assert.ok(jump.held(false))
  assert.ok(jump.release(pointer(start + 500)))
  assert.ok(!jump.held(false) && !jump.move(up, false))
  jump.press(pointer(start), false)
  jump.reset()
  assert.ok(!jump.held(false) && !jump.move(up, false))
  jump.press(pointer(start), false)
  assert.ok(jump.held(true)) // grab
  assert.ok(!jump.held(false) && !jump.move(up, false))
  jump.press(pointer(start), true)
  assert.ok(!jump.move(up, true)) // a fresh upward swipe in air is a flip
})

test('consuming a jump stroke preserves speed and leaves the next swipe free for a trick', () => {
  const w = new Swipes()
  flick(w, 0, -58)
  start(w)
  w.discard(1)
  assert.equal(w.move(1, 150, 232, true), undefined)
  assert.equal(w.release(1), undefined)
  assert.equal(flick(w, -55, 0, true), 'left')
  assert.ok(w.power)
})

test('a little finger motion is a tap, and an extra finger cannot hijack a stroke', () => {
  const w = new Swipes()
  start(w)
  assert.equal(w.move(1, 140, 420), undefined)
  assert.equal(w.press(2, 60, 160, 402, 840, 1), false)
  assert.equal(w.move(2, 60, 15), undefined)
  w.release(2, true)
  assert.equal(w.release(1), 'center')
  assert.equal(w.sample(tick), 0)
  assert.equal(w.power, false)
  assert.equal(w.brake, 0)
})

test('lock to one axis, absorb recoil and accept a deliberate change of direction', () => {
  const w = new Swipes()
  start(w)
  assert.equal(w.move(1, 205, 467), 'right')
  const amount = w.sample(tick)
  assert.ok(amount > 0)
  assert.equal(w.move(1, 200, 555), undefined)
  assert.equal(w.sample(tick), amount)
  assert.equal(w.brake, 0)
  assert.equal(w.move(1, 125, 431), 'left')
  w.release(1)
  w.release(1, true) // lostpointercapture follows pointerup
  assert.ok(w.sample(tick) < 0)
  flick(w, 0)
  assert.equal(w.sample(tick), 0)
})

test('a between-frame flick travels the same arc on both clocks and in both orientations', () => {
  function travel(dt: number, dx: number, sensitivity = 1, rotated = false) {
    const w = new Swipes()
    w.press(1, 0, 0, rotated ? 840 : 402, rotated ? 402 : 840, sensitivity)
    w.move(1, dx, 0)
    w.release(1)
    let total = 0
    for (let i = 0; i < 1 / dt; i++) total += dt * w.sample(dt)
    assert.equal(w.sample(dt), 0)
    return total
  }
  const trim = travel(tick, 20)
  const cut = travel(tick, 68)
  assert.ok(trim > 0 && cut > trim * 3)
  assert.equal(cut, -travel(tick, -68, 1, true))
  assert.ok(Math.abs(cut - travel(1 / 90, 68)) < 0.002)
  assert.ok(travel(tick, 68, 1.5) > cut && travel(tick, 68, 0.5) < cut)
})

test('flicks replace one another, holds last until lift and interrupts clear all input', () => {
  const w = new Swipes()
  flick(w, 0, -45)
  flick(w, 100)
  flick(w, -21)
  assert.ok(w.sample(tick) < 0)
  for (let i = 0; i < 50; i++) w.sample(tick)
  assert.equal(w.sample(tick), 0)
  start(w)
  w.move(1, 260, 410)
  for (let i = 0; i < 200; i++) assert.equal(w.sample(tick), 1)
  w.release(1)
  for (let i = 0; i < 14; i++) w.sample(tick)
  assert.equal(w.sample(tick), 0)
  assert.equal(w.power, true)
  start(w)
  w.move(1, 80, 410)
  w.release(1, true)
  assert.equal(w.sample(tick), 0)
  assert.equal(w.power, false)
})

test('up latches, down feathers or holds the brake, up cancels the brake tail', () => {
  const w = new Swipes()
  assert.equal(flick(w, 5, -50), 'up')
  flick(w, 40)
  flick(w, 0)
  assert.ok(w.power)
  flick(w, 3, 23)
  assert.ok(!w.power && w.brake > 0 && w.brake < 0.6)
  for (let i = 0; i < 90; i++) w.sample(tick)
  assert.equal(w.brake, 0)
  start(w)
  w.move(1, 150, 490)
  for (let i = 0; i < 150; i++) w.sample(tick)
  assert.ok(w.brake > 0)
  assert.equal(w.brake, 1)
  w.release(1)
  w.sample(tick)
  assert.ok(w.brake > 0)
  for (let i = 0; i < 18; i++) w.sample(tick)
  assert.equal(w.brake, 0)
  flick(w, 0, 75)
  flick(w, 0, -45)
  w.sample(tick)
  assert.equal(w.brake, 0)
})

test('only a fresh air stroke calls a trick, without braking or undoing the tuck', () => {
  const w = new Swipes()
  flick(w, 0, -50)
  start(w)
  assert.equal(w.move(1, 224, 410), 'right')
  w.takeoff()
  assert.equal(w.move(1, 149, 410, true), undefined)
  assert.equal(w.move(1, 245, 410, false), undefined)
  w.release(1)
  assert.equal(w.sample(tick), 0)
  start(w)
  assert.equal(w.move(1, 151, 457, true), 'down')
  assert.equal(w.move(1, 151, 500, true), undefined)
  w.release(1)
  assert.equal(flick(w, -40, 0, true), 'left')
  assert.equal(w.sample(tick), 0)
  assert.equal(w.brake, 0)
  assert.ok(w.power)
})

test('a thumb can ease off, check and resume one airborne stroke without steering on landing', () => {
  const w = new Swipes()
  flick(w, 0, -50)
  start(w)
  assert.equal(w.move(1, 193, 410, true), 'right')
  w.takeoff()
  assert.equal(w.move(1, 285, 410, true), undefined)
  assert.equal(w.spinPressure, 1)
  assert.equal(w.move(1, 268, 410, true), undefined)
  assert.ok(w.spinPressure > 0 && w.spinPressure < 1)
  assert.equal(w.move(1, 220, 410, true), 'left')
  assert.equal(w.spinPressure, -1)
  assert.equal(w.move(1, 280, 410, true), 'right')
  assert.equal(w.move(1, 155, 410, false), undefined)
  assert.equal(w.release(1), undefined)
  assert.equal(w.spinPressure, 0)
  assert.deepEqual([w.sample(tick), w.slash, w.brake, w.power], [0, 0, 0, true])
})

function snowRun(rider: Rider, level: Level, w: Swipes, speed: number) {
  selectLevel(level)
  const c = new RideControls()
  const s = new Sled()
  s.setRider(rider)
  s.v = speed
  const keys = new Set<string>()
  const input = { level, rider, turn: 0, tuck: 0, throttle: 0, brake: 0 }
  for (let i = 0; i < 1 / tick; i++) {
    const speed = Math.hypot(s.v, s.vx)
    c.read(input, keys, 1, tick, speed)
    swipeRide(w, input, keys, speed, false, tick)
    s.step(input, [], () => {})
  }
  return s
}

test('a flick carves on all three snow rides with no further contact', () => {
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
    const w = new Swipes()
    flick(w, 0, -60)
    flick(w, 75)
    const s = snowRun(rider, 'pass', w, 18)
    assert.ok(s.x > 1, rider)
    assert.ok((rider === 'snowmobile' ? s.throttle : s.tuck) > 0.65, rider)
  }
})

test('ease out of a snow turn without changing edges until crossing neutral', () => {
  const w = new Swipes()
  start(w)
  assert.equal(w.move(1, 240, 410), 'right')
  const full = w.sample(tick)
  assert.equal(w.move(1, 205, 410), undefined)
  const eased = w.sample(tick)
  assert.ok(eased > 0 && eased < full)
  w.move(1, 146, 410)
  assert.equal(w.sample(tick), 0)
  assert.equal(w.move(1, 115, 410), 'left')
  for (let i = 0; i < 100; i++) assert.ok(w.sample(tick) < 0)
  w.release(1)
  assert.equal(w.sample(tick), 0, 'a held carve ends when the thumb lifts')
  start(w)
  for (let i = 0; i < 100; i++) w.sample(tick)
  assert.equal(w.release(1), undefined, 'lifting a resting thumb is not a tap')
})

test('a released flick carries a line on both edges, then a tap points downhill', () => {
  selectLevel('park')
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
    for (const sign of [-1, 1]) {
      const s = new Sled()
      s.setRider(rider)
      s.v = 16
      const w = new Swipes()
      const c = new RideControls()
      const keys = new Set<string>()
      const input = { rider, level: 'park' as const, turn: 0, tuck: 0, throttle: 0, brake: 0 }
      function glide(seconds: number) {
        for (let i = 0; i < seconds / tick; i++) {
          const speed = Math.hypot(s.v, s.vx)
          c.read(input, keys, 1, tick, speed, s.vx)
          swipeRide(w, input, keys, speed, false, tick)
          s.step(input, [], () => {})
        }
        return sign * Math.atan2(s.vx, s.v)
      }
      flick(w, 50 * sign)
      const bearing = glide(0.5)
      assert.ok(bearing > 0.07 && !input.turn, rider)
      const coast = glide(0.8)
      assert.ok(coast > bearing * 0.75 && coast < bearing * 1.05, rider)
      assert.ok(Math.abs(s.edge) < 0.01)
      start(w)
      c.pointDownhill(w.release(1) === 'center')
      const straight = glide(0.65)
      assert.ok(Math.abs(straight) < 0.015, rider)
      assert.equal(input.brake, 0)
    }
  }
  selectLevel('pass')
})

test('releasing a key or joystick glides, a fresh turn cancels a downhill correction', () => {
  const c = new RideControls()
  const keys = new Set<string>()
  const input = {
    rider: 'skier' as const,
    turn: 0,
    tuck: 0,
    throttle: 0,
    brake: 0,
    straighten: false,
  }
  const read = () => c.read(input, keys, 1, tick, 16)
  c.press(1, 150, 410, 402, 840, 1)
  c.move(1, 215, 410)
  read()
  c.release(1)
  read()
  assert.equal(input.straighten, false)
  c.press(2, 150, 410, 402, 840, 1)
  c.release(2)
  read()
  assert.ok(input.straighten)
  keys.add('KeyA')
  read()
  assert.ok(input.turn < 0 && !input.straighten)
  keys.clear()
  read()
  assert.ok(!input.turn && !input.straighten)
  c.keyDown('KeyX')
  read()
  assert.ok(input.straighten)
  c.reset()
  read()
  assert.equal(input.straighten, false)
})

test('a deliberate hook adds progressive edge pressure while preserving the tuck', () => {
  for (const side of [-1, 1]) {
    const w = new Swipes()
    flick(w, 0, -76)
    start(w)
    w.move(1, 150 + side * 80, 413)
    w.move(1, 150 + side * 81, 447)
    assert.ok(w.slash > 0.25 && w.slash < 1)
    w.move(1, 150 + side * 79, 481)
    for (let i = 0; i < 32; i++) {
      assert.ok(w.sample(tick) * side > 0.5)
      assert.equal(w.slash, 1)
      assert.equal(w.brake, 0)
    }
    w.release(1)
    assert.equal(w.sample(tick), 0)
    assert.equal(w.slash, 0)
    assert.ok(w.power)
  }
})

test('a diagonal or a brake stays on its axis and a short hook never crosses takeoff', () => {
  const w = new Swipes()
  start(w)
  for (let i = 1; i <= 12; i++) w.move(1, 150 + 7 * i, 410 + 6 * i)
  assert.equal(w.slash, 0)
  w.release(1)
  flick(w, 0, 73)
  assert.equal(w.slash, 0)
  assert.equal(w.brake, 1)
  w.reset()
  start(w)
  w.move(1, 221, 411)
  w.move(1, 222, 460)
  w.release(1)
  assert.ok(w.sample(tick) > 0 && w.slash > 0)
  w.takeoff()
  assert.equal(w.slash, 0)
  assert.equal(w.sample(tick), 0)
})

test('holding a spin swipe alone never grabs or triggers a jump on touchdown', () => {
  const jump = new JumpSwipe()
  const w = new Swipes()
  start(w)
  jump.press(pointer(100), true)
  const end = pointer(170, 61, 409)
  assert.equal(jump.move(end, true), false)
  assert.equal(w.move(1, 61, 409, true), 'left')
  assert.equal(jump.held(true, 225), false)
  assert.equal(jump.held(true, 320), false)
  assert.equal(w.move(1, 54, 409, true), undefined)
  assert.equal(jump.held(false, 720), false)
  assert.equal(jump.move(pointer(730, 61, 176), false), false)
  assert.equal(w.release(1), undefined)
})

test('a held preload followed by a joystick flick preserves its pending flip', () => {
  const jump = new JumpSwipe()
  jump.press(pointer(0), false)
  assert.ok(jump.held(false, 440))
  assert.ok(jump.held(true, 900))
  assert.ok(!jump.move(pointer(906, 150, 482), true))
  assert.equal(jump.release(pointer(912, 150, 482)), false)
  assert.equal(jump.held(true, 930), false)
})

test('downward diagonals pick either braking edge without steering or starting a slash', () => {
  for (const rider of ['skier', 'snowboarder'] as const) {
    for (const side of [-1, 1]) {
      const w = new Swipes()
      const s = new Sled()
      s.setRider(rider)
      s.v = 9
      const input = { rider, level: 'pass' as const, turn: 0, tuck: 0, throttle: 0, brake: 0 }
      assert.equal(flick(w, side * 38, 72), 'down')
      for (let i = 0; i < 55; i++) {
        swipeRide(w, input, new Set(), s.v, false, tick)
        s.step(input, [], () => {})
      }
      assert.ok(s.brakeEdge * side < -0.9)
      assert.equal(s.steer, 0)
      assert.equal(s.slash, 0)
      assert.ok(Math.abs(s.vx) < 0.1)
      w.takeoff()
      assert.equal(w.brakeTurn, 0)
      flick(w, 4, 72)
      assert.equal(w.brakeTurn, 0)
    }
  }
})

test('a nearby double tap or Z requests one switch and a single tap still points downhill', () => {
  const c = new RideControls()
  const input = {
    rider: 'snowboarder' as const,
    turn: 0,
    tuck: 0,
    throttle: 0,
    brake: 0,
    straighten: false,
    switchStance: false,
  }
  const read = () => c.read(input, new Set(), 1, tick, 15, 3)
  c.tap(pointer(150))
  for (let i = 0; i < 18; i++) read()
  assert.ok(!input.straighten)
  c.tap(pointer(320, 154, 417))
  read()
  assert.ok(input.switchStance && !input.straighten)
  read()
  assert.ok(!input.switchStance && !input.straighten)
  c.tap(pointer(460))
  c.tap(pointer(550, 240))
  for (let i = 0; i < 32; i++) read()
  assert.ok(input.straighten && !input.switchStance)
  c.keyDown('KeyZ')
  read()
  assert.ok(input.switchStance && !input.straighten)
  read()
  assert.ok(!input.switchStance)
  c.tap(pointer(900))
  c.reset()
  c.tap(pointer(1020))
  read()
  assert.ok(!input.switchStance)
})

test('a stationary grab can be carried into rotation without arming another pop', () => {
  const jump = new JumpSwipe()
  jump.press(pointer(0), true)
  assert.ok(jump.held(true, 230))
  assert.equal(jump.move(pointer(260, 90, 410), true), false)
  assert.ok(jump.held(true, 410))
  assert.equal(jump.held(false, 450), false)
  assert.equal(jump.release(pointer(480)), false)
})

test('rotation pressure follows distance, holds still, then relaxes and reverses on both axes', () => {
  for (const horizontal of [true, false]) {
    const w = new Swipes()
    start(w)
    const move = (d: number) => {
      w.move(1, 150 + (horizontal ? d : 0), 410 - (horizontal ? 0 : d), true)
      return horizontal ? w.spinPressure : w.flipPressure
    }
    const small = move(20)
    assert.ok(small > 0 && small < 0.4)
    assert.equal(move(20), small)
    const medium = move(41)
    assert.ok(medium > small && medium < 1)
    assert.equal(move(64), 1)
    assert.ok(move(46) < medium)
    assert.equal(move(26), 0)
    assert.equal(move(0), -1)
    w.release(1, true)
    assert.equal(w.spinPressure, 0)
    assert.equal(w.flipPressure, 0)
  }
})
