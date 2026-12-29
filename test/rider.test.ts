import type { Rider } from '../src/snow/types.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sled } from '../src/snow/physics/sled.ts'
import { launch } from '../src/snow/particles/spray.ts'
import { SnowWake } from '../src/snow/surface/wake.ts'

function ride(name: Rider, turn = 0, brake = false, speed = 15) {
  const s = new Sled()
  const wake = new SnowWake()
  s.setRider(name)
  s.v = speed
  for (let i = 0; i < 25; i++) {
    s.step({ turn, brake }, [], () => {})
    wake.stamp(s)
  }
  return { s, wake }
}

test('parallel ski tracks flank a raised centre while the snowboard presses one continuous base', () => {
  const ski = ride('skier')
  const board = ride('snowboarder')
  for (const side of [-1, 1]) {
    assert.ok(ski.wake.offset(side * 0.24, 1) < -0.03)
    assert.ok(board.wake.offset(side * 0.24, 1) > 0)
    assert.equal(ski.wake.offset(side * 0.94, 1), 0)
  }
  assert.ok(ski.wake.offset(0, 1) >= 0)
  for (const x of [-0.13, 0, 0.13]) assert.ok(board.wake.offset(x, 1) < -0.03)
  assert.equal(board.s.runners[0].plow, board.s.runners[1].plow)
})

test('skis engage sooner and the loaded edge changes with the stance', () => {
  for (const dir of [-1, 1]) {
    const ski = ride('skier', dir).s
    const board = ride('snowboarder', dir).s
    assert.ok(ski.vx * dir > board.vx * dir && board.vx * dir > 0)
    for (const s of [ski, board]) {
      const loaded = s.runners.find((r) => r.side === (s.board ? dir : -dir))!
      const other = s.runners.find((r) => r !== loaded)!
      assert.ok(loaded.load > other.load)
      assert.ok(launch(s, loaded).power > launch(s, other).power)
    }
  }
})

test('a ski wedge and a transverse board stop change both drag and spray direction', () => {
  const ski = ride('skier', 0, true, 7).s
  const board = ride('snowboarder', 0, true).s
  assert.ok(ski.v < ride('skier', 0, false, 7).s.v && board.v < ride('snowboarder').s.v)
  assert.ok(ski.spacing > 0.3)
  assert.ok(launch(ski, ski.runners[0]).t < -0.2)
  assert.ok(launch(ski, ski.runners[1]).t > 0.2)
  // First the tail starts to sweep. Only a sustained brake should
  // send a full sheet of powder across the direction of travel.
  for (const r of board.runners) {
    const spray = launch(board, r).t
    assert.ok(spray > 0.5 && spray < 0.75)
  }
  for (let i = 0; i < 17; i++) board.step({ brake: true }, [], () => {})
  assert.ok(board.runners.every((r) => launch(board, r).t > 0.8))
})

test('switching gear keeps momentum, position and run distance', () => {
  const { s } = ride('skier', 1)
  const motion = () => [s.x, s.y, s.d, s.v, s.vx, s.vy, s.travel]
  const before = motion()
  s.setRider('snowboarder')
  assert.deepEqual(motion(), before)
  assert.ok(s.runners.every((r) => r.plow === 0))
  s.setRider('snowmobile')
  assert.deepEqual(motion(), before)
  assert.equal(s.spacing, 0.575)
})

test('a deeper tuck builds more speed and distance on both rides without applying motor throttle', () => {
  function descent(name: Rider, tuck: number) {
    const s = new Sled()
    const wake = new SnowWake()
    s.setRider(name)
    for (let i = 0; i < 600; i++) {
      s.step({ turn: 0, tuck }, [], () => {})
      wake.stamp(s)
    }
    return s
  }
  for (const name of ['skier', 'snowboarder'] as const) {
    const upright = descent(name, 0)
    const half = descent(name, 0.5)
    const full = descent(name, 1)
    assert.ok(upright.v < half.v && half.v < full.v)
    assert.ok(upright.travel < half.travel && half.travel < full.travel)
    const before = full.v
    full.step({ turn: 0, tuck: 0 }, [], () => {})
    assert.ok(Math.abs(full.v - before) < 0.1)
    assert.ok(full.tuck > 0 && full.tuck < 1)
  }
  assert.equal(descent('snowmobile', 1).travel, descent('snowmobile', 0).travel)
})

test('tucking still allows steering, yields to the brakes and adds no thrust in the air', () => {
  for (const name of ['skier', 'snowboarder'] as const) {
    const s = new Sled()
    s.setRider(name)
    Object.assign(s, { v: 12, ground: false, y: s.y + 3 })
    for (let i = 0; i < 60; i++) s.step({ turn: 0, tuck: 1 }, [], () => {})
    assert.equal(s.v, 12)
    assert.ok(s.tuck > 0.95)
    for (let i = 0; !s.ground && i < 240; i++) s.step({ turn: 0, tuck: 1 }, [], () => {})
    assert.ok(s.ground)
    for (let i = 0; i < 70; i++) s.step({ turn: 1, tuck: 1 }, [], () => {})
    assert.ok(s.vx > 0 && s.tuck < 0.6)
    const speed = Math.hypot(s.v, s.vx)
    for (let i = 0; i < 60; i++) s.step({ turn: 0, tuck: 1, brake: true }, [], () => {})
    assert.ok(s.tuck < 0.01 && Math.hypot(s.v, s.vx) < speed)
    s.setRider('snowmobile')
    assert.equal(s.tuck, 0)
  }
})

test('snowmobile throttle is progressive, loses traction in flight and yields to the brake', () => {
  function run(throttle: number, brake = false) {
    const s = new Sled()
    const wake = new SnowWake()
    s.v = 8
    for (let i = 0; i < 160; i++) {
      s.step({ turn: 0, throttle, brake }, [], () => {})
      wake.stamp(s)
    }
    return s
  }
  const full = run(1),
    half = run(0.5),
    coast = run(0)
  assert.ok(full.travel > half.travel && half.travel > coast.travel)
  assert.ok(full.v > coast.v + 3)
  assert.equal(run(1, true).v, run(0, true).v)
  const v = full.v
  full.y += 4
  full.ground = false
  for (let i = 0; i < 60; i++) full.step({ turn: 0, throttle: 1 }, [], () => {})
  assert.equal(full.v, v)
  full.setRider('skier')
  assert.equal(full.throttle, 0)
  assert.equal(full.track.plow, 0)
})

test('snowmobile front skis steer together ahead of the chassis and the belt trails behind', () => {
  const { s } = ride('snowmobile', 1)
  assert.ok(s.steering < 0 && s.trackDistance > 0)
  for (const ski of s.runners) {
    assert.equal(ski.yaw, s.yaw + s.steering)
    assert.ok(ski.d > s.d)
  }
  assert.equal(s.track.yaw, s.yaw)
  assert.ok(s.track.d < s.d && s.track.plow > 0)
})

test('a snowboard speed check stays on the active edge and unwinds without snapping', () => {
  for (const turn of [-1, 1]) {
    const s = ride('snowboarder', turn).s
    const check = (brake: boolean, ticks = 42) => {
      for (let i = 0; i < ticks; i++) {
        s.step({ turn: brake ? turn : 0, brake }, [], () => {})
        assert.ok(Math.abs(s.turnRate) < 4.8)
        for (const edge of s.runners) assert.equal(edge.yaw, s.contactYaw)
      }
    }
    check(true)
    assert.ok(s.contactYaw * turn < -1 && s.slide * turn < -0.5)
    check(false)
    assert.ok(Math.abs(s.slide) < 0.08)
    check(false, 23)
    assert.ok(Math.abs(s.slide) < 0.01)
  }
})

test('a skier can feather a wedge, pivot both skis and hold the same side to rest', () => {
  for (const turn of [-1, 1]) {
    const s = new Sled()
    s.setRider('skier')
    s.v = 17
    for (let i = 0; i < 40; i++) s.step({ brake: 0.46 }, [], () => {})
    assert.ok(s.wedge > 0.1 && Math.abs(s.slide) < 0.01)
    for (let i = 0; i < 220; i++) {
      s.step({ brake: 1, turn: i < 45 ? turn : -turn }, [], () => {})
      assert.ok(Math.abs(s.turnRate) <= 4.751)
      if (i === 12) assert.ok(s.slide * turn < -0.1 && Math.abs(s.brakeEdge) < 0.1)
      if (i === 52) {
        const outside = s.runners.find((r) => r.side === -turn)!
        assert.ok(outside.load > 1.35)
        for (const ski of s.runners) {
          assert.ok(Math.abs(ski.yaw! - s.contactYaw) < 0.001)
          const spray = launch(s, ski)
          assert.ok(spray.t * spray.side > 0.85)
        }
      }
      if (i > 60) assert.ok(s.brakeEdge * turn < -0.85 && s.wedge < 0.001)
    }
    assert.ok(s.v === 0 && s.vx === 0)
    for (let i = 0; i < 75; i++) s.step({}, [], () => {})
    assert.ok(Math.abs(s.slide) < 0.01 && s.v > 0)
  }
})

test('a firm straight brake selects a parallel stop at speed and a wedge at walking pace', () => {
  const fast = ride('skier', 0, true).s
  const slow = ride('skier', 0, true, 4).s
  assert.ok(Math.abs(fast.slide) > 0.45 && fast.wedge === 0)
  assert.ok(slow.wedge > 0.2 && Math.abs(slow.slide) < 0.01)
  fast.setRider('snowmobile')
  assert.equal(fast.slide, 0)
  assert.equal(fast.brakeEdge, 0)
  assert.equal(fast.contactYaw, fast.yaw)
})

test('a ground 180 sweeps the snow without jumping, reversing momentum or replaying requests', () => {
  for (const rider of ['skier', 'snowboarder'] as const) {
    const s = new Sled()
    s.setRider(rider)
    s.v = 14
    let across = false
    for (let i = 0; i < 135; i++) {
      s.step({ switchStance: i === 0 || i === 22 }, [], () => {})
      assert.ok(s.ground && !s.air.jumping && !s.air.airtime && !s.fallen)
      assert.ok(s.v > 11 && Math.abs(s.vx) < 0.8)
      assert.ok(Math.abs(s.turnRate) < 10 && Math.abs(s.yaw) < 0.1)
      if (Math.abs(Math.sin(s.gearYaw)) > 0.99) {
        across = true
        for (const blade of s.runners) {
          assert.equal(blade.yaw, s.gearYaw)
          assert.ok(blade.churn > 0.12 && blade.load > 0.5 && blade.load < 0.8)
        }
      }
    }
    assert.ok(across && s.air.switchStance && !s.revert.active)
    for (let i = 0; i < 120; i++) s.step({ switchStance: i === 0 }, [], () => {})
    assert.ok(!s.air.switchStance && !s.revert.active)
  }
})

test('a late switch request never carries onto snow, through a fall or onto a snowmobile', () => {
  const s = new Sled()
  const step = (switchStance = false) => s.step({ switchStance }, [], () => {})
  step(true)
  assert.ok(!s.revert.active)
  s.setRider('skier')
  s.v = 14
  s.step({ jump: true }, [], () => {})
  while (!s.ground && s.air.remaining > 0.16) step()
  assert.ok(!s.ground)
  step(true)
  for (let i = 0; i < 110; i++) step()
  assert.ok(s.ground && !s.revert.active && !s.air.switchStance)
  step(true)
  assert.ok(s.revert.active)
  s.crash('Rock', 1)
  step(true)
  assert.ok(!s.revert.active && s.fallen)
  for (let i = 0; i < 330; i++) step()
  assert.ok(!s.fallen && !s.air.switchStance)
  step(true)
  s.setRider('snowmobile')
  assert.equal(s.revert.angle, 0)
  assert.ok(!s.revert.active && !s.air.switchStance)
})
