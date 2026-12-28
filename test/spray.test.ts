import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sled, tick } from '../src/snow/physics.ts'
import { height, blanket, powderDepth } from '../src/snow/terrain.ts'
import { SnowWake } from '../src/snow/wake.ts'
import { launch, powderCloud } from '../src/snow/particles/spray.ts'

function drive(turn: number, brake = false, x = 0) {
  const s = new Sled(),
    w = new SnowWake()
  Object.assign(s, { x, y: height(x, 0), v: 15 })
  for (let i = 0; i < 32; i++) {
    s.step({ turn, brake }, [], () => {})
    w.stamp(s)
  }
  return s.runners.map((blade) => launch(s, blade))
}

test('the outside ski throws a higher, denser fan on either turn', () => {
  const glide = drive(0)
  for (const direction of [-1, 1]) {
    const jets = drive(direction)
    const outside = jets.find((e) => e.side === -direction)!
    const inside = jets.find((e) => e.side === direction)!
    assert.ok(outside.flux > inside.flux)
    assert.ok(outside.jet > inside.jet)
    assert.ok(outside.rise > inside.rise)
    assert.ok(outside.flux > glide[0].flux * 2)
  }
})

test('braking, hitting loose powder and landing increase spray, stopping cuts it off', () => {
  const [a, b] = drive(0)
  assert.ok(drive(0, true)[0].flux > a.flux)
  assert.ok(drive(0, false, 8)[1].flux > b.flux)
  const s = new Sled()
  assert.equal(launch(s, s.runners[0]).flux, 0)
  assert.ok(launch(s, s.runners[0], 0.72).flux > 0)
})

test('the wind carries the suspended layer after the low sheet settles', () => {
  const jet = drive(1)[0],
    w = new SnowWake()
  function drift(wind: number) {
    const cloud = powderCloud(64)
    cloud.emit(jet, 0, tick, 2)
    const live = () => cloud.pool.filter((p) => p.active)
    assert.ok(live().some((p) => p.low))
    for (let i = 0; i < 62; i++) cloud.update({ d: jet.d }, tick, wind, w)
    assert.ok(live().length > 0)
    for (const p of live()) {
      assert.ok(!p.low)
      assert.ok(p.y >= height(p.x, p.d) + blanket(powderDepth(p.x, p.d)))
    }
    const x = live().map((p) => p.x)
    for (let i = 0; i < 100; i++) cloud.update({ d: jet.d }, tick, wind, w)
    assert.equal(live().length, 0)
    return x
  }
  const west = drift(-2),
    east = drift(2)
  assert.ok(east.every((x, i) => x > west[i]))
})

test('a long skid never grows the pool and restart clears the wake', () => {
  const cloud = powderCloud(48)
  const jet = drive(-1)[1]
  for (let i = 0; i < 600; i++) cloud.emit(jet, 1, tick)
  assert.equal(cloud.pool.length, 48)
  assert.ok(cloud.pool.every((p) => p.active))
  cloud.reset()
  assert.ok(cloud.pool.every((p) => !p.active))
})
