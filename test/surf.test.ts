import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Swipes } from '../src/shared/swipes.ts'
import { calendar, Run, survival } from '../src/game/career.ts'
import { RideControls, swipeRide, type RideInput } from '../src/snow/controls.ts'
import { Surfer, tick } from '../src/surf/physics.ts'
import { surface } from '../src/surf/wave.ts'

test('a single up swipe holds pump, carving the high line outruns straight trim', () => {
  function ride(track: boolean) {
    const s = new Surfer()
    const events = calendar.surf.map((e) => new Run('surf', e))
    const swipes = new Swipes(),
      controls = new RideControls(),
      keys = new Set<string>()
    const input: RideInput = {
      level: 'surf',
      rider: 'surfer',
      turn: 0,
      brake: 0,
      tuck: 0,
      throttle: 0,
      jump: false,
      jumpHeld: false,
      trick: null,
    }
    function flick(x: number, y: number) {
      swipes.press(1, 180, 310, 402, 820, 1)
      swipes.move(1, 180 + x, 310 + y)
      swipes.release(1)
    }
    flick(0, -70)
    let barrels = 0
    for (let i = 0; i < 120 * 106 && events.some((e) => !e.end); i++) {
      if (track && s.ground && i % 55 === 0) {
        const delta = -3.82 - s.u - 0.43 * s.vx
        if (Math.abs(delta) > 0.45) flick(31 * Math.sign(delta), 0)
      }
      controls.read(input, keys, 1, tick, s.v)
      swipeRide(swipes, input, keys, s.v, !s.ground, tick)
      s.step(input)
      if (s.ground) assert.equal(s.y, surface(s.x, s.d))
      if (s.action === 'Barrel ride') barrels++
      for (const e of events)
        e.update(tick, {
          distance: s.d,
          speed: s.v,
          impact: s.fallen,
          action: s.action,
          bonus: s.points,
        })
      s.action = ''
    }
    assert.ok(input.tuck > 0.9)
    for (const event of events) assert.equal(event.end, 'Finished')
    return { events, barrels }
  }
  const straight = ride(false),
    high = ride(true)
  assert.ok(high.barrels > straight.barrels)
  assert.ok(high.events[0].value < straight.events[0].value)
  assert.ok(high.events[1].score > straight.events[1].score)
  assert.ok(straight.events[0].medal < 3)
  for (const event of high.events) assert.equal(event.medal, 3)
})

test('changing rail carries momentum through a cutback and stalling checks speed', () => {
  const s = new Surfer()
  for (let i = 0; i < 64; i++) s.step({ turn: -1, tuck: 1 })
  assert.ok(s.vx < -4)
  s.step({ turn: 1, tuck: 1 })
  assert.ok(s.vx < 0)
  for (let i = 0; i < 49; i++) s.step({ turn: 1, tuck: 1 })
  assert.equal(s.action, 'Cutback')
  assert.ok(s.vx > 0 && s.points > 0)
  const fast = s.v
  for (let i = 0; i < 110; i++) s.step({ brake: true })
  assert.ok(s.v < fast * 0.55)
})

test('a charged pop gives enough airtime for the same directional spin as on snow', () => {
  function jump(frames: number) {
    const s = new Surfer()
    for (let i = 0; i < frames; i++) s.step({ jumpHeld: true, tuck: 1 })
    s.step({ jump: true, tuck: 1 })
    assert.equal(s.ground, false)
    const duration = s.air.duration
    const control = new RideControls()
    control.keyDown('ArrowRight')
    const input: RideInput = {
      level: 'surf',
      rider: 'surfer',
      turn: 1,
      brake: 0,
      tuck: 1,
      throttle: 0,
      jump: false,
      jumpHeld: false,
      trick: null,
    }
    control.applyTricks(input, s.air.airtime, tick, false)
    s.step(input)
    for (let i = 0; i < 400 && !s.ground; i++) s.step({})
    assert.ok(s.ground && !s.fallen)
    assert.equal(s.y, surface(s.x, s.d))
    return { duration, move: s.action }
  }
  const short = jump(0),
    loaded = jump(59)
  assert.ok(loaded.duration > short.duration)
  assert.equal(loaded.move, 'Landed · Right 360')
  assert.equal(short.move, 'Shifty')
})

test('leaving the wave ends survival, a free surfer can get back to the pocket', () => {
  const s = new Surfer()
  const event = new Run('surf', survival('surf'))
  for (let i = 0; i < 600 && !s.fallen; i++) {
    s.step({ turn: 1 })
    event.update(tick, { distance: s.d, speed: s.v, impact: s.fallen })
  }
  assert.equal(event.end, 'Crashed')
  assert.equal(s.fallen, true)
  const distance = s.d
  for (let i = 0; i < 360; i++) s.step({ tuck: 1 })
  assert.ok(!s.fallen && s.d > distance && s.u < 0)
})
