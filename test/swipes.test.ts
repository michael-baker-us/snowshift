import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Swipes } from '../src/shared/swipes.ts'
import { RallyControls } from '../src/rally/controls.ts'
import { RallyCar, step } from '../src/rally/drive.ts'
import { selectStage } from '../src/rally/stage.ts'
import { Helm, swipePower } from '../src/sea/helm.ts'
import { Cutter, step as seaStep } from '../src/sea/navigation.ts'
import { swipeRide, RideControls } from '../src/snow/controls.ts'
import { selectLevel } from '../src/snow/park.ts'
import { Sled, tick } from '../src/snow/physics.ts'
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
  assert.equal(w.move(1, 193, 555), undefined)
  assert.equal(w.sample(tick), amount)
  assert.equal(w.brake, 0)
  assert.equal(w.move(1, 153, 431), 'left')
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
  assert.ok(Math.abs(cut - travel(seaStep, 68)) < 0.002)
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
  assert.ok(w.holdingBrake)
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

test('short rally flicks trim the line at speed, including on a slanted downhill start', () => {
  for (const stage of ['rally', 'timber', 'plunge'] as const) {
    selectStage(stage)
    function run(dx: number) {
      const car = new RallyCar()
      const c = new RallyControls()
      const w = new Swipes()
      car.speed = 30
      car.vy = car.speed * Math.sin(car.pitch)
      flick(w, dx)
      for (let i = 0; i < 2 / step; i++) car.advance(c.drive(car, true, w))
      return car
    }
    const straight = run(0)
    const trim = run(21)
    const turn = run(65)
    assert.ok(trim.r - straight.r > 0.15 && trim.r - straight.r < 1, stage)
    assert.ok(Math.abs(trim.yaw - straight.yaw) < 0.025, stage)
    assert.ok(turn.r - straight.r > 1.5 && turn.r - straight.r < 5, stage)
  }
  selectStage('rally')
})

test('one vertical swipe moves the throttle once and neutral catches a reversal', () => {
  const w = new Swipes()
  start(w)
  let power = 0.29
  for (let y = 409; y > 210; y--) {
    if (w.move(1, 150, y) === 'up') power = swipePower(power, 1)
  }
  assert.equal(Math.round(power * 100), 65)
  assert.equal(swipePower(power, 1), 1)
  assert.equal(swipePower(0.29, -1), 0)
  assert.equal(swipePower(0, -1), -0.36)
  assert.equal(swipePower(-0.25, 1), 0)
  assert.equal(swipePower(-0.36, -1), -0.5)
})

test('the helm returns to midships without changing power on open water and the wave', () => {
  for (const wave of [false, true]) {
    const w = new Swipes()
    const helm = new Helm()
    const boat = new Cutter(wave, 0.48)
    const power = boat.throttle
    flick(w, 85)
    for (let i = 0; i < 2 / seaStep; i++)
      boat.advance(helm.steer(undefined, boat.speed, wave, w), 0.48, [])
    assert.ok(boat.x > 1)
    assert.ok(Math.abs(boat.rudder) < 0.02)
    assert.equal(boat.throttle, power)
  }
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
  const w = new Swipes('carve')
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
      const w = new Swipes('carve')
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

test('Glacier cruises hands-free, but requires a deliberate hold to back up', () => {
  const w = new Swipes()
  const cruise = snowRun('snowmobile', 'glacier', w, 0)
  assert.ok(cruise.v > 3)
  flick(w, 0, 85)
  const stopped = snowRun('snowmobile', 'glacier', w, 0)
  assert.equal(stopped.reverseTime, 0)
  start(w)
  w.move(1, 150, 495)
  const reverse = snowRun('snowmobile', 'glacier', w, 0)
  assert.ok(reverse.reverseTime > 0.36 && reverse.v < 0)
  selectLevel('pass')
})
