import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, Scene } from 'three/webgpu'
import { WindField } from '../src/snow/atmosphere/wind.ts'
import { clumps } from '../src/snow/particles/clumps.ts'
import { powderFlow } from '../src/snow/particles/flow.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { height, blanket, powderDepth } from '../src/snow/terrain/heightfield.ts'
import { SnowWake } from '../src/snow/surface/wake.ts'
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

test('a loaded edge rolls powder outward, lifts the lip and folds it back over the spray', () => {
  const flow = powderFlow()
  const jet = { ...drive(1)[0], x: 0, d: 0, c: 1, t: 0, offset: 0, reach: 0, power: 1, flux: 1 }
  function probe(x: number, clearance: number) {
    const p = { x, clearance, d: 0, vx: 0, vy: 0, v: 0, angle: 0 }
    flow.stir(p, tick)
    return p
  }
  for (const side of [-1, 1]) {
    flow.inject({ ...jet, side }, 0, 0)
    assert.ok(probe(side * 0.22, 0.12).vx * side > 0)
    assert.ok(probe(side * 0.65, 0.5).vy > 0)
    assert.ok(probe(side * 0.22, 0.92).vx * side < 0)
    assert.equal(probe(5, 0.12).vx, 0)
    flow.reset()
    assert.equal(probe(side * 0.22, 0.12).vx, 0)
  }
  const glide = { ...jet, speed: 0, jet: 0, power: 0.01, flux: 0.01 }
  flow.inject(glide, 0, 0)
  assert.equal(probe(0, 0.12).vx, 0)
  flow.inject(glide, 0, 1)
  assert.notEqual(probe(0, 0.12).vx, 0)
  flow.advance(0.7, 0)
  assert.equal(probe(0, 0.12).vx, 0)
})

test('dust trails follow the flight path, slow down and never displace the main spray', () => {
  const cloud = powderCloud(48, 8)
  const jet = drive(1)[0]
  cloud.emit(jet, 0, tick, 2)
  const source = { x: 0, y: height(0, 0) + 2, d: 0, vx: 4, v: 6, vy: 2 }
  for (let i = 0; i < 100; i++) cloud.shed(source, 0.025, 0.05, 2)
  const trails = () => cloud.pool.filter((p) => p.active && p.trail)
  assert.equal(cloud.pool.length, 48)
  assert.equal(trails().length, 8)
  assert.equal(cloud.pool.filter((p) => p.active && !p.trail).length, 40)
  for (const p of trails()) {
    assert.equal(p.x, -0.1)
    assert.equal(p.y, source.y - 0.05)
    assert.equal(p.d, -6 * 0.025)
    assert.ok(p.v > 0 && p.v < source.v)
  }
  const wake = new SnowWake()
  for (let i = 0; i < 60; i++) cloud.update({ d: 0 }, tick, 0, wake)
  assert.equal(trails().length, 0)
})

test('falling snow sheds by distance across frame rates and stops shedding on the ground', () => {
  function count(hz: number) {
    const s = new Sled()
    const field = new WindField()
    let samples = 0
    const flakes = clumps(
      new Scene(),
      new SnowWake(),
      new BufferGeometry(),
      (_, behind, radius, clearance) => {
        assert.ok(behind >= 0 && behind <= 1 / hz)
        assert.ok(clearance > 0.065 && radius > 0)
        samples++
      },
    )
    flakes.release(0, height(0, 0) + 2, 0, 0.8, 4, 1)
    for (let i = 0; i < 2 * hz; i++) flakes.update(s, 1 / hz, field)
    const airborne = samples
    assert.ok(airborne > 0)
    for (let i = 0; i < hz; i++) flakes.update(s, 1 / hz, field)
    assert.equal(samples, airborne)
    return samples
  }
  assert.ok(Math.abs(count(30) / count(120) - 1) < 0.05)
})

test('a carve leaves many more airborne clump trails than a straight glide', () => {
  function run(turn: number) {
    const s = new Sled()
    const wake = new SnowWake()
    const wind = new WindField()
    let samples = 0
    const flakes = clumps(new Scene(), wake, new BufferGeometry(), () => samples++)
    Object.assign(s, { x: 0, y: height(0, 0), v: 15 })
    for (let i = 0; i < 120; i++) {
      s.step({ turn, brake: false }, [], () => {})
      wake.stamp(s)
      s.runners.forEach((blade, k) => flakes.emit(launch(s, blade), k, tick, 0))
      flakes.update(s, tick, wind)
    }
    return samples
  }
  const glide = run(0)
  assert.ok(Math.min(run(-1), run(1)) > 3 * glide)
})
