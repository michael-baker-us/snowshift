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
