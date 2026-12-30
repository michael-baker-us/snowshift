import { tick } from '../src/snow/physics/physicsClock.ts'
import type { Drive } from '../src/snow/types.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RideControls } from '../src/snow/input/controls.ts'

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

function flightControls() {
  const controls = new RideControls()
  const keys = new Set<string>()
  const input: Drive & { rider: 'snowboarder' } = {
    rider: 'snowboarder',
    turn: 0,
    tuck: 0,
    throttle: 0,
    brake: 0,
    jump: false,
    jumpHeld: false,
    trick: null,
  }
  function frame(airtime: number, dt = 1 / 60, grinding = false) {
    input.trick = null
    controls.read(input, keys, 1)
    controls.applyTricks(input, airtime, dt, keys.has('Space'), 0, grinding)
    return { ...input }
  }
  return { controls, keys, frame, input }
}

test('the approach turn stays out of a rail spin and a directional pop never replays it', () => {
  const { controls, keys, frame, input } = flightControls()
  keys.add('ArrowRight')
  controls.keyDown('ArrowRight')
  assert.equal(frame(0).turn, 1)
  assert.equal(frame(0, tick, true).trick, null)
  assert.equal(frame(0, tick, true).trick, null)
  keys.clear()
  frame(0, tick, true)
  keys.add('ArrowLeft')
  controls.keyDown('ArrowLeft')
  assert.equal(frame(0, tick, true).trick, 'left')
  keys.add('ArrowRight')
  controls.keyDown('ArrowRight')
  assert.equal(frame(0, tick, true).trick, 'right')
  keys.clear()
  input.jumpHeld = true
  keys.add('KeyD')
  controls.keyDown('KeyD')
  const loaded = frame(0, tick, true)
  assert.deepEqual([loaded.trick, loaded.turn], [null, 1])
  input.jump = true
  input.jumpHeld = false
  const exit = frame(0, tick, true)
  assert.deepEqual([exit.trick, exit.turn], [null, 1])
  input.jump = false
  assert.equal(frame(tick).trick, null)
  controls.keyDown('ArrowLeft')
  assert.equal(frame(2 * tick).trick, 'left')
})

test('holding forward through takeoff stays tucked, then a fresh direction sets a trick once', () => {
  for (const [key, trick] of [
    ['ArrowLeft', 'left'],
    ['KeyD', 'right'],
    ['KeyW', 'front'],
    ['ArrowDown', 'back'],
  ] as const) {
    const { controls, keys, frame } = flightControls()
    controls.keyDown('ArrowUp')
    keys.add('ArrowUp')
    for (let i = 0; i < 35; i++) assert.equal(frame(0).trick, null)
    const launch = frame(0.03)
    assert.equal(launch.trick, null)
    assert.equal(launch.tuck, 1)
    controls.keyDown(key)
    keys.add(key)
    const command = frame(0.07)
    assert.equal(command.trick, trick)
    assert.equal(command.turn, 0)
    assert.equal(command.brake, 0)
    assert.equal(frame(0.12).trick, null)
    keys.add('Space')
    assert.equal(frame(0.2).brake, 1)
    keys.delete('Space')
    const landing = frame(0)
    if (trick === 'back') assert.equal(landing.brake, 1)
    if (trick === 'right') assert.equal(landing.turn, 1)
  }
})

test('steering swipes survive release between frames and a diagonal can set both axes', () => {
  const { controls, frame } = flightControls()
  controls.press(1, 150, 400, 402, 780, 1)
  controls.move(1, 162, 390)
  assert.equal(frame(0.02).trick, null)
  controls.move(1, 90, 340)
  controls.release(1)
  assert.equal(frame(0.04).trick, 'left')
  assert.equal(frame(0.06).trick, 'front')
  assert.equal(frame(0.08).trick, null)
})

test('brief steering before the lip is buffered, but stale, reset and late taps are ignored', () => {
  const { controls, frame } = flightControls()
  controls.keyDown('KeyA')
  assert.equal(frame(0).trick, null)
  assert.equal(frame(0.03).trick, 'left')
  controls.keyDown('KeyS')
  assert.equal(frame(0.9).trick, null)
  frame(0)
  controls.keyDown('KeyD')
  for (let i = 0; i < 20; i++) frame(0)
  assert.equal(frame(0.01).trick, null)
  controls.keyDown('ArrowUp')
  controls.reset()
  assert.equal(frame(0.04).trick, null)
})

test('a fresh second swipe can tighten or check an ongoing turn after the initial trick window', () => {
  for (const dir of [-1, 1]) {
    const { controls, frame } = flightControls()
    controls.press(1, 180, 300, 402, 780, 1)
    controls.move(1, 255, 300)
    assert.equal(frame(0.06).trick, 'right')
    assert.equal(frame(0.35).trick, null)
    controls.move(1, 180, 300)
    controls.move(1, 180 + dir * 75, 300)
    const cue = frame(0.6)
    assert.equal(cue.trick, dir < 0 ? 'left' : 'right')
    assert.equal(cue.turn, 0)
    assert.equal(frame(0.62).trick, null)
  }
})

test('landing taps work on the first frame, are spent once and cannot trigger a ground pivot', () => {
  const { controls, frame } = flightControls()
  const tap = { clientX: 120, clientY: 345, timeStamp: 1200 }
  frame(0)
  controls.tap(tap, true)
  assert.equal(frame(tick).switchStance, true)
  assert.equal(frame(tick * 2).switchStance, false)
  controls.press(1, 120, 345, 390, 844, 1)
  controls.release(1, false, tap, true)
  assert.equal(frame(0.25).switchStance, true)
  controls.tap(tap, true)
  assert.equal(frame(0).switchStance, false)
  assert.equal(frame(tick).switchStance, false)
})

test('held steering drives the spin separately from yaw, including a quick overlapping check', () => {
  const { controls, keys, frame } = flightControls()
  frame(0.02)
  keys.add('KeyA')
  controls.keyDown('KeyA')
  assert.equal(frame(0.03).trick, 'left')
  const held = frame(0.12)
  assert.deepEqual([held.trick, held.spinPressure, held.turn], [null, -1, 0])
  keys.add('KeyD')
  controls.keyDown('KeyD')
  const check = frame(0.35)
  assert.deepEqual([check.trick, check.spinPressure, check.turn], ['right', 0, 0])
  keys.clear()
  assert.equal(frame(0.42).spinPressure, 0)
  assert.equal(frame(0).spinPressure, 0)
})

test('repeating down during a backflip is a second cue and space can still open the tuck', () => {
  const { controls, keys, frame } = flightControls()
  keys.add('ArrowDown')
  controls.keyDown('ArrowDown')
  assert.equal(frame(0.05).trick, 'back')
  keys.clear()
  frame(0.15)
  keys.add('ArrowDown')
  controls.keyDown('ArrowDown')
  const cue = frame(0.6)
  assert.equal(cue.trick, 'back')
  assert.equal(cue.brake, 0)
  keys.add('Space')
  assert.equal(frame(0.65).brake, 1)
})

test('long thumb strokes tolerate drift on the other axis and reach full lock near the bezel', () => {
  const { controls, frame } = flightControls()
  controls.press(1, 110, 450, 402, 780, 1)
  controls.move(1, 190, 464)
  assert.equal(frame(0).brake, 0)
  controls.move(1, 117, 380)
  const straight = frame(0)
  assert.equal(straight.turn, 0)
  assert.equal(straight.tuck, 1)
  controls.reset()
  controls.press(2, 368, 443, 402, 780, 1)
  controls.move(2, 398, 443)
  assert.equal(frame(0).turn, 1)
})

test('splitting an existing tuck and replacing the steering thumb never drops power', () => {
  const { controls, frame } = flightControls()
  controls.press(1, 118, 705, 440, 956, 1)
  controls.move(1, 148, 615)
  const original = frame(0)
  controls.press(2, 321, 642, 440, 956, 1)
  assert.deepEqual(frame(0), original)
  controls.move(1, 65, 739)
  const carved = frame(0)
  assert.ok(carved.turn < 0)
  assert.equal(carved.tuck, 1)
  controls.release(1)
  controls.press(3, 120, 680, 440, 956, 1)
  assert.equal(frame(0).tuck, 1)
  controls.release(2)
  assert.equal(frame(0).tuck, 0)
})

test('keyboard nudges survive a missed frame, held keys reach full pressure, and reset clears both', () => {
  const { controls, keys, frame } = flightControls()
  controls.keyDown('KeyD')
  assert.equal(frame(0).turn, 1)
  assert.equal(frame(0).turn, 0)
  const command = { rider: 'skier' as const, turn: 0, throttle: 0, brake: 0, tuck: 0 }
  keys.add('KeyA')
  controls.read(command, keys, 0.5, 1 / 60)
  assert.ok(command.turn < -0.49 && command.turn > -0.6)
  for (let i = 0; i < 30; i++) controls.read(command, keys, 0.5, 1 / 60)
  assert.equal(command.turn, -1)
  controls.keyDown('KeyD')
  keys.clear()
  controls.reset()
  assert.equal(frame(0).turn, 0)
})

test('a quick nudge lasts two physics ticks and a fast run has finer steering until full lock', () => {
  for (const rider of ['snowmobile', 'snowboarder', 'skier'] as const) {
    const controls = new RideControls()
    const input = { rider, turn: 0, tuck: 0, brake: 0, throttle: 0 }
    const keys = new Set<string>()
    const read = () => {
      controls.read(input, keys, 1, tick, 26)
      return input.turn
    }
    controls.keyDown('KeyA')
    const tap = read()
    assert.ok(tap < 0 && tap > -0.6)
    assert.equal(read(), tap)
    assert.equal(read(), 0)
    keys.add('KeyD')
    assert.ok(read() > 0 && input.turn < 0.6)
    for (let i = 0; i < 24; i++) read()
    assert.equal(input.turn, 1)
    keys.clear()
    assert.equal(read(), 0)
  }
})

test('trick keys held at the lip apply pressure on independent axes until release', () => {
  for (const [yaw, pitch, sign] of [
    ['KeyQ', 'KeyB', -1],
    ['KeyE', 'KeyF', 1],
  ] as const) {
    const { keys, frame } = flightControls()
    keys.add(yaw)
    keys.add(pitch)
    frame(0)
    const held = frame(0.08)
    assert.equal(held.spinPressure, sign)
    assert.equal(held.flipPressure, sign)
    keys.delete(pitch)
    assert.equal(frame(0.18).flipPressure, 0)
    assert.equal(frame(0.28).spinPressure, sign)
    keys.clear()
    assert.equal(frame(0.38).spinPressure, 0)
  }
})

test('holding the line onto steel is distinct from the next push and its release', () => {
  const { controls, keys, frame } = flightControls()
  keys.add('KeyD')
  controls.keyDown('KeyD')
  frame(0)
  for (let i = 0; i < 8; i++) assert.equal(frame(0, tick, true).spinPressure, 0)
  keys.clear()
  frame(0, tick, true)
  keys.add('KeyD')
  controls.keyDown('KeyD')
  for (let i = 0; i < 65; i++) assert.equal(frame(0, tick, true).spinPressure, 1)
  keys.clear()
  assert.equal(frame(0, tick, true).spinPressure, 0)
})
