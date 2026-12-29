import { mountainLimit } from '../src/snow/terrain/trails.ts'
import type { Prop, Impact } from '../src/snow/types.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { section, length } from '../src/snow/terrain/course.ts'
import { center, height, grade } from '../src/snow/terrain/heightfield.ts'

function run(
  s: Sled,
  seconds: number,
  input: Parameters<Sled['step']>[0] = {},
  obstacles: Prop[] = [],
  onHit: Impact = () => {},
) {
  for (let i = 0; i < seconds / tick; i++) {
    s.step({ turn: 0, ...input }, obstacles, onHit)
  }
}

test('banks and obstacles are repeatable on reset', () => {
  const first = section(3)
  assert.deepEqual(first, section(3))
  first[0].broken = true
  assert.equal(section(3)[0].broken, undefined)
  assert.notDeepEqual(first, section(4))
})

test('gravity, steering, braking and restarting', () => {
  const a = new Sled(),
    b = new Sled()
  run(a, 4, { turn: 0.42 })
  run(b, 4, { turn: -0.42 })
  assert.ok(a.x > b.x + 5)
  assert.ok(a.v > 6)
  run(a, 3, { brake: true })
  assert.ok(a.v < 0.01)
  run(a, 2)
  assert.ok(a.v > 2)
})

test('the sled leaves a wind lip and lands without sinking', () => {
  const s = new Sled()
  let gap = 0,
    landings = 0
  for (let i = 0; i < 25 / tick; i++) {
    run(s, tick, {}, [], (p) => {
      if (!p) landings++
    })
    const h = s.y - height(s.x, s.d)
    assert.ok(h >= 0)
    gap = Math.max(gap, h)
  }
  assert.ok(gap > 0.4)
  assert.ok(landings > 0)
})

test('a breakable barrier triggers a single impact', () => {
  const fence: Prop = { yaw: 0, x: 0, y: height(0, 5), d: 5, type: 'Fence', scale: 1 }
  const s = new Sled()
  let count = 0
  run(s, 4, {}, [fence], () => count++)
  assert.equal(count, 1)
  assert.ok(fence.broken)
  assert.ok(s.d > 5)
})

test('sustained steering and repeated collisions stay continuous', () => {
  for (const turn of [0, -1, 1, null]) {
    const s = new Sled()
    let widest = 0,
      index = -1,
      obstacles: Prop[] = [],
      hits = 0
    for (let i = 0; i < 180 / tick; i++) {
      if (Math.floor(s.d / length) !== index) {
        index++
        obstacles = obstacles.filter((p) => p.d > s.d - 7)
        if (!index) obstacles.push(...section(0))
        obstacles.push(...section(index + 1))
      }
      const x = s.x
      s.step({ turn: turn ?? Math.cos(i * 0.013) }, obstacles, (p) => {
        if (p) hits++
      })
      assert.ok(Math.abs(x - s.x) < 0.2, 'excessive lateral correction')
      widest = Math.max(widest, Math.abs(s.x - center(s.d)))
      assert.ok(widest <= mountainLimit + 0.1, 'stays on the rendered mountain')
      assert.ok(s.y >= height(s.x, s.d) - 1e-5)
    }
    assert.ok(hits > 5)
    // Repeated full lock now traverses the forest instead of following
    // the boundary downhill. The straight run still covers a kilometre.
    if (turn) assert.ok(widest > 35)
    assert.ok(s.d > (turn === 0 ? 1000 : 400))
  }
})

test('all rides change edges promptly and carry some momentum on release', () => {
  for (const ride of ['snowmobile', 'skier', 'snowboarder'] as const) {
    const s = new Sled()
    s.setRider(ride)
    s.v = 16
    run(s, 0.1, { turn: 1 })
    if (s.motor) assert.ok(s.vx > 0.7)
    else {
      assert.ok(s.vx > 0.4 && s.vx < 0.8)
      assert.ok(s.steer > 0.5 && s.edge > 0.18 && s.edge < 0.35)
    }
    run(s, 0.05, { turn: 1 })
    assert.ok(s.vx > 0.85)
    run(s, 0.2, { turn: 1 })
    run(s, 0.4, { turn: -1 })
    assert.ok(s.vx < 0, ride)
    run(s, 0.5)
    assert.ok(s.vx < -0.5 && s.vx > -2 && Math.abs(s.steer) < 0.01)
  }
})

test('brake travel scales drag and stopping, including the snowboard heel stop', () => {
  for (const ride of ['snowmobile', 'skier', 'snowboarder'] as const) {
    const speeds = [0, 0.25, 0.6, 1].map((brake) => {
      const s = new Sled()
      s.v = 12
      s.setRider(ride)
      run(s, 0.5, { brake })
      assert.ok(Math.abs(s.brake - brake) < 0.001)
      return s.v
    })
    assert.ok(speeds.slice(1).every((speed, i) => speed < speeds[i]))
  }
})

test('small ripples keep contact, while sustained crests launch all three rides', () => {
  for (const rider of ['snowmobile', 'skier', 'snowboarder'] as const) {
    const s = new Sled()
    s.setRider(rider)
    let airborne = 0,
      landings = 0
    for (let i = 0; i < 30 / tick; i++) {
      run(s, tick, { throttle: 1, tuck: 1 })
      if (!s.ground) airborne++
      else if (airborne) {
        assert.ok(airborne * tick >= 0.1, rider)
        airborne = 0
        landings++
      }
    }
    assert.ok(landings >= 3)
  }
})

test('clearing an overlap with two rocks does not add two sideways kicks', () => {
  const s = new Sled()
  const rocks: Prop[] = [0.65, 0.94].map((x) => ({
    type: 'Rock', x, d: 0, y: height(x, 0), yaw: 0, scale: 1,
  }))
  s.vx = -10
  run(s, tick, {}, rocks)
  const correction = s.x - s.vx * tick
  assert.ok(correction < 0 && correction > -0.06)
})

test('a slow tree contact cannot launch the rider sideways and glances retain speed', () => {
  function hit(speed: number, offset: number) {
    const s = new Sled()
    s.v = speed
    const tree: Prop = { yaw: 0, type: 'Spruce', scale: 1, x: offset, d: 0.45, y: height(0, 0.45) }
    run(s, tick, {}, [tree])
    assert.ok(tree.struck)
    return Math.hypot(s.v, s.vx)
  }
  assert.ok(hit(1, 0) < 1)
  assert.ok(hit(15, 0.95) > hit(15, 0))
})

test('landing removes only the velocity into the surface', () => {
  const s = new Sled()
  Object.assign(s, { ground: false, y: s.y + 0.01, vy: -9, v: 11 })
  run(s, tick)
  assert.ok(s.ground && s.compression > 0)
  const [gx, gd] = grade(s.x, s.d)
  assert.ok(Math.abs(s.vy - gx * s.vx - gd * s.v) < 1e-8)
  assert.ok(Math.hypot(s.vx, s.vy, s.v) < Math.hypot(11, 9))
})

test('a traverse can leave the piste and cut back across the fall line', () => {
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
    const s = new Sled()
    s.setRider(rider)
    s.v = 15
    run(s, 1.2, { turn: 1 })
    assert.ok(s.vx > s.v, rider)
    run(s, 1.1, { turn: 1 })
    assert.ok(s.x - center(s.d) > 12.7, rider)
    const before = s.x
    run(s, 2, { turn: -1 })
    assert.ok(s.vx < 0 && s.x < before, rider)
  }
})

test('a square tree hit drops the rider, a glance stays upright and recovery continues on the same line', () => {
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
    const hit = (offset: number) => {
      const s = new Sled()
      s.setRider(rider)
      s.v = 15
      const tree: Prop = {
        type: 'Spruce',
        scale: 1,
        x: offset * (0.34 + s.ride.radius),
        y: height(0, 2),
        d: 2,
        yaw: 0,
      }
      run(s, 0.2, {}, [tree])
      assert.ok(tree.struck)
      return { s, tree }
    }
    const { s, tree } = hit(0)
    assert.equal(s.crashReason, 'Tree')
    assert.ok(s.fallen && !hit(0.94).s.fallen)
    run(s, tick, { jump: true }, [tree])
    run(s, 0.55, { turn: 1, throttle: 1, tuck: 1, jumpHeld: true, trick: 'back' }, [tree])
    assert.ok(s.canRise && s.ground && !s.air.activeTrick)
    run(s, tick, { jump: true }, [tree])
    run(s, 0.6, {}, [tree])
    assert.ok(!s.fallen && s.ground)
    run(s, 3, { turn: -0.1 }, [tree])
    assert.ok(s.d > tree.d + 2)
  }
})

test('rapid edge changes stay responsive without a sudden pivot or a full skid', () => {
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
    const s = new Sled()
    s.setRider(rider)
    s.v = 16
    let peak = 0
    for (let i = 0; i < 90; i++) {
      const before = s.contactYaw
      s.step({ turn: i < 42 ? 1 : -1, tuck: 1 }, [], () => {})
      const rate = (s.contactYaw - before) / tick
      peak = Math.max(peak, Math.abs(rate))
      assert.ok(Math.abs(rate - s.turnRate) < 1e-8)
      assert.ok(s.skid < 0.98)
      if (i === 41) assert.ok(s.vx > 4)
    }
    assert.ok(peak < 4.5 && s.vx < 0, rider)
    run(s, 0.5)
    assert.ok(Math.abs(s.edge) < 0.08 && Math.abs(s.turnRate) < 0.3)
  }
})

test('a brief gate correction scales gently with downhill speed and a long hold still carves', () => {
  function reach(v: number, turnTicks: number) {
    const s = new Sled()
    s.setRider('skier')
    s.v = v
    for (let i = 0; i < 130; i++) s.step({ turn: i < turnTicks ? 1 : 0, tuck: 1 }, [], () => {})
    return s.x
  }
  const cruise = reach(16, 10)
  assert.ok(cruise > 0.6 && cruise < 1.2)
  assert.ok(Math.abs(cruise - reach(24, 10)) < 0.25)
  assert.ok(reach(16, 42) > cruise * 3)
})

test('short terrain unloads leave steering alone while a deliberate pop enables directional tricks', () => {
  const ripple = new Sled()
  ripple.setRider('skier')
  ripple.ground = false
  ripple.y += 0.06
  ripple.v = 9
  run(ripple, tick)
  assert.ok(ripple.air.airtime > 0 && !ripple.air.jumping)
  const jump = new Sled()
  jump.setRider('skier')
  jump.v = 9
  run(jump, tick, { jump: true })
  assert.ok(jump.air.airtime > 0 && jump.air.jumping)
})
