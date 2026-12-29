import { snowMix } from '../src/snow/audio/audio.ts'
import { glideSpeed } from '../src/snow/audio/shuffle.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Powertrain } from '../src/snow/audio/foley.ts'
import { Sled } from '../src/snow/physics/sled.ts'

test('engine loads up before the track gains speed and unloads in flight', () => {
  const sled = new Sled()
  sled.setRider('snowmobile')
  const engine = new Powertrain()
  sled.throttle = 1
  engine.update(sled, 0.1, 1 / 60)
  assert.ok(engine.rev > 0 && engine.rev < 0.25)
  for (let i = 0; i < 30; i++) engine.update(sled, 0.1, 1 / 60)
  const pull = engine.rev
  assert.ok(pull > 0.75 && engine.load > 0.9)
  sled.ground = false
  for (let i = 0; i < 24; i++) engine.update(sled, 0.1, 1 / 60)
  assert.ok(engine.rev > pull && engine.load < 0.35)
  sled.ground = true
  sled.throttle = 0
  engine.update(sled, 0.8, 1 / 60)
  assert.ok(engine.rev > pull)
  for (let i = 0; i < 60; i++) engine.update(sled, 0.8, 1 / 60)
  assert.ok(engine.rev > 0.38 && engine.rev < 0.45 && engine.load < 0.01)
  sled.brake = 1
  for (let i = 0; i < 30; i++) engine.update(sled, 0.8, 1 / 60)
  assert.ok(engine.rev < 0.23)
})

test('engine response is independent of frame rate and releases after a gear change or crash', () => {
  function launch(fps: number) {
    const s = new Sled()
    s.setRider('snowmobile')
    const engine = new Powertrain()
    s.throttle = 0.8
    for (let i = 0; i < fps / 5; i++) engine.update(s, 0.66, 1 / fps)
    return { s, engine }
  }
  const { s, engine } = launch(30)
  const fast = launch(120)
  assert.ok(Math.abs(fast.engine.rev - engine.rev) < 0.001)
  assert.ok(Math.abs(fast.engine.load - engine.load) < 0.001)
  s.crash('Rock', 1, 18)
  fast.s.setRider('skier')
  for (let i = 0; i < 90; i++) {
    engine.update(s, 0.66, 1 / 60)
    fast.engine.update(fast.s, 0.66, 1 / 60)
  }
  for (const e of [engine, fast.engine]) assert.ok(e.rev < 0.01 && e.load < 0.01)
})

test('weight transfer changes the brush and crunch continuously across alternate steps', () => {
  for (const rider of ['skier', 'snowboarder'] as const) {
    const s = new Sled()
    s.setRider(rider)
    s.v = 0.5
    let prev = snowMix(s)
    let left = false,
      right = false,
      pressing = false,
      brushing = false
    for (let i = 0; i < 360; i++) {
      s.stride.update(s, false, 1 / 120)
      const m = snowMix(s)
      assert.ok(Math.abs(m.press - prev.press) < 0.09)
      assert.ok(Math.abs(m.brush - prev.brush) < 0.09)
      left ||= m.pan < -0.05
      right ||= m.pan > 0.05
      pressing ||= m.press > 0.6 && m.brush < 0.2
      brushing ||= m.brush > 0.6 && m.press < 0.2
      if (s.stride.rise > 0.77) assert.equal(m.press > m.brush, s.board)
      prev = m
    }
    assert.ok(left && right && pressing && brushing)
  }
})

test('shuffle fades into glide and releases under braking, falls, rails and takeoff', () => {
  for (const rider of ['skier', 'snowboarder'] as const) {
    const s = new Sled()
    s.setRider(rider)
    const shuffle = () => {
      const m = snowMix(s)
      return m.brush + m.press
    }
    assert.equal(shuffle(), 0)
    s.v = 0.45
    for (let i = 0; i < 50; i++) s.stride.update(s, false, 1 / 120)
    const snow = snowMix(s)
    s.ice = 1
    assert.ok(snowMix(s).press < snow.press * 0.2)
    s.ice = 0
    const active = shuffle()
    assert.ok(active > 0.3)
    s.brake = 1
    assert.equal(shuffle(), 0)
    s.brake = 0
    s.ground = false
    assert.equal(shuffle(), 0)
    s.ground = true
    s.rail.distance = 1
    assert.equal(shuffle(), 0)
    s.rail.distance = 0
    s.vx = glideSpeed - 0.05
    assert.ok(shuffle() < 0.001)
    s.vx = glideSpeed
    assert.equal(shuffle(), 0)
    assert.ok(snowMix(s).base > 0)
    s.vx = 0
    s.crash('Tree', 1, 5)
    assert.equal(shuffle(), 0)
  }
})
