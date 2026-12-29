import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { Run, eventKey, newProfile, record } from '../src/game/career.ts'
import { Escape, escapes, front } from '../src/game/escape.ts'
import { Swipes } from '../src/shared/swipes.ts'
import { RallyControls } from '../src/rally/controls.ts'
import { RallyCar, step } from '../src/rally/drive.ts'
import { fallLine } from '../src/rally/plunge.ts'
import { selectStage, ground } from '../src/rally/stage.ts'
import { Sled, tick } from '../src/snow/physics.ts'
import { selectLevel } from '../src/snow/park.ts'
import { section, length } from '../src/snow/course.ts'
import { RideControls, swipeRide } from '../src/snow/controls.ts'
import { center, height } from '../src/snow/terrain.ts'

afterEach(() => {
  selectLevel('pass')
  selectStage('rally')
})

test('both fronts accelerate on their own clock, stall catches count and a retry starts fresh', () => {
  for (const course of ['pass', 'plunge'] as const) {
    const e = escapes[course]
    const run = new Run(course, e)
    const initial = run.escape!.gap
    assert.ok(initial > 25)
    run.update(1, { distance: 0, speed: 0 })
    const loss = initial - run.escape!.gap
    run.update(1, { distance: 0, speed: 0 })
    assert.ok(run.escape!.gap < initial - 2 * loss)
    run.update(10, { distance: 0, speed: 0 })
    assert.equal(run.end, 'Caught')
    run.update(1, { distance: e.distance, speed: 30 })
    assert.equal(run.end, 'Caught')
    const p = newProfile()
    const result = record(p, run)
    assert.equal(result.improved, false)
    assert.deepEqual(p.records[eventKey(course, e)].top, [])
    assert.equal(new Run(course, e).escape!.gap, initial)
  }
})

test('interpolate the finish before a catch in the same frame, without a second time penalty', () => {
  for (const course of ['pass', 'plunge'] as const) {
    const e = escapes[course]
    const run = new Run(course, e)
    const speed = e.distance / e.marks[2]
    run.update(e.marks[2] - 0.05, {
      distance: e.distance - speed * 0.05,
      speed,
      impact: true,
      penalty: 12,
    })
    run.update(8, { distance: e.distance + speed * 7.95, speed })
    assert.equal(run.end, 'Finished')
    assert.equal(run.value, e.marks[2])
    assert.equal(run.penalty, 0)
    assert.equal(run.medal, 3)
    const p = newProfile()
    assert.equal(record(p, run).credits, 475)
    assert.deepEqual(p.records[eventKey(course, e)].top, [run.value])
    assert.ok(front(course === 'pass', e.marks[2] + 7.95) > e.distance)
  }
})

test('a falling block can be dodged, jumped or hit once, even across a slow frame', () => {
  function cross(offset: number, air: number, hz: number) {
    const slide = new Escape(true)
    slide.advance(1, 40, offset, air)
    assert.equal(slide.warning, 'Ice from left')
    assert.equal(slide.blocks.length, 3)
    let hits = 0
    for (let i = 1; i <= hz * 3; i++) {
      slide.advance(1 / hz, 40 + (68 * i) / (2.55 * hz), offset, air)
      if (slide.strike) hits++
    }
    return { hits, gap: slide.gap }
  }
  const fast = cross(1, 0, 120)
  const slow = cross(1, 0, 12)
  assert.equal(slow.hits, 1)
  assert.equal(fast.hits, 1)
  assert.ok(Math.abs(slow.gap - fast.gap) < 0.001)
  assert.equal(cross(-8, 0, 60).hits, 0)
  assert.equal(cross(1, 8, 60).hits, 0)
})

test('debris costs speed and pushes the ride sideways without an automatic wipeout', () => {
  const sled = new Sled()
  sled.v = 24
  sled.hitIce(1)
  assert.ok(sled.v > 0 && sled.v < 24 && sled.vx > 0 && !sled.fallen)
  const car = new RallyCar()
  car.speed = 30
  car.hitDebris(-1)
  assert.ok(car.speed > 0 && car.speed < 30 && car.slide < 0 && !car.penalty)
})

// One thumb, no continuous drag. Read the line every 22 display frames,
// allowing the preceding steering pulse to play out in between.
function flick(w: Swipes, x: number, y = 0) {
  w.press(1, 140, 350, 402, 820, 1)
  w.move(1, 140 + x, 350 + y)
  w.release(1)
}
function correct(w: Swipes, delta: number, scale: number) {
  const travel = scale * Math.sign(delta) * Math.sqrt(Math.abs(delta))
  if (Math.abs(travel) >= 17) flick(w, travel)
}

test('every snow ride can outrun the avalanche on the actual course with swipes', () => {
  selectLevel('pass', false, true)
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
    const tiles = Array.from({ length: 15 }, (_, i) => section(i))
    const s = new Sled()
    s.setRider(rider)
    s.v = 10
    const w = new Swipes('carve')
    const controls = new RideControls()
    const keys = new Set<string>()
    const input = { rider, level: 'pass' as const, turn: 0, tuck: 0, throttle: 0, brake: 0 }
    const run = new Run('pass', escapes.pass)
    flick(w, 0, -60)
    for (let i = 0; !run.end && i < 3000; i++) {
      if (i % 22 === 0 && !s.air.jumping) correct(w, center(s.d + 18) - s.x - s.vx * 0.65, 23)
      for (let j = 0; j < 2; j++) {
        const speed = Math.hypot(s.v, s.vx)
        controls.read(input, keys, 1, tick, speed)
        swipeRide(w, input, keys, speed, !s.ground && s.air.jumping, tick)
        s.step(input, tiles[Math.floor(s.d / length)] ?? [], () => {})
      }
      run.update(2 * tick, {
        distance: s.d,
        speed: s.v,
        offset: s.x - center(s.d),
        clearance: s.y - height(s.x, s.d),
      })
      if (run.escape!.strike) s.hitIce(run.escape!.strike)
    }
    assert.equal(run.end, 'Finished', rider)
    assert.ok(run.medal > 0)
  }
})

test('the quarry route supports a full swipe descent with each rally car', () => {
  selectStage('plunge', true)
  for (const model of ['apex', 'strada', 'bison'] as const) {
    const car = new RallyCar(model)
    car.speed = 10
    car.vy = car.speed * Math.sin(car.pitch)
    const w = new Swipes()
    const controls = new RallyControls()
    const run = new Run('plunge', escapes.plunge)
    flick(w, 0, -60)
    for (let i = 0; !run.end && i < 3000; i++) {
      if (i % 22 === 0) {
        const target = fallLine(car.s + car.speed * 0.7) - 3
        correct(w, target - car.r - (car.yaw + 0.24 * car.yawRate) * car.speed * 0.56, 29)
      }
      for (let j = 0; j < 2; j++) car.advance(controls.drive(car, true, w))
      run.update(2 * step, {
        distance: car.s,
        speed: car.speed,
        offset: car.r - fallLine(car.s),
        clearance: car.y - ground(car.s, car.r),
      })
      if (run.escape!.strike) car.hitDebris(run.escape!.strike)
    }
    assert.equal(run.end, 'Finished', model)
    assert.ok(run.medal > 0)
  }
})
