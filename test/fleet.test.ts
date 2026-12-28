import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selected, type Boat, type Car } from '../src/game/vehicles.ts'
import { Cutter, step } from '../src/sea/navigation.ts'
import { Helm } from '../src/sea/helm.ts'
import { RallyCar } from '../src/rally/drive.ts'

test('links select vehicles only in their own discipline and reject invalid ids', () => {
  const link = new URLSearchParams('boat=orca&car=bison')
  assert.equal(selected('boat', link), 'orca')
  assert.equal(selected('car', link), 'bison')
  const invalid = new URLSearchParams('preview&boat=strada&car=constructor')
  assert.equal(selected('boat', invalid), 'kestrel')
  assert.equal(selected('car', invalid), 'apex')
})

test('a short high-speed steering correction settles quickly without snapping to centre', () => {
  function run(model: Boat) {
    const boat = new Cutter(false, 0, model)
    boat.throttle = 1
    const advance = (seconds: number, turn: number) => {
      for (let i = 0; i < Math.round(seconds / step); i++) boat.advance(turn, 0, [])
    }
    advance(3, 0)
    assert.ok(boat.speed > 15)
    advance(17, 0)
    const knots = boat.speed * 1.94384
    advance(0.4, 1)
    const atRelease = boat.heading
    advance(0.5, 0)
    assert.ok(boat.heading > atRelease)
    assert.ok(Math.abs(boat.yawRate) < 0.04)
    return { knots, heading: boat.heading }
  }
  const cutter = run('kestrel'),
    racer = run('marlin'),
    cat = run('orca')
  assert.ok(cutter.knots > 39 && cutter.knots < 44)
  assert.ok(racer.knots > 50 && racer.knots < 56)
  assert.ok(cat.knots > 62 && cat.knots < 69)
  assert.ok(racer.heading > cutter.heading && cutter.heading > cat.heading)
})

test('a hull leaving a crest stops producing wake until it lands', () => {
  const b = new Cutter(false, 0, 'marlin')
  b.y = 3
  b.advance(0, 0, [])
  assert.equal(b.contact, 0)
  for (let i = 0; i < 2 / step; i++) b.advance(0, 0, [])
  assert.equal(b.contact, 1)
})

test('a thumb can steer, reverse a long swipe and hold power without fighting the screen edge', () => {
  const helm = new Helm()
  helm.press(120, 500, 0.29)
  assert.equal(helm.move(310, 486, 400, 800), undefined)
  assert.equal(helm.drag, 1)
  helm.move(220, 493, 400, 800)
  assert.ok(helm.drag < 0)
  assert.equal(helm.move(220, 210, 400, 800), 1)
  assert.equal(helm.move(310, 214, 400, 800), 1)
  assert.ok(helm.move(220, 234, 400, 800)! < 1)
  helm.press(380, 300, 0.29)
  helm.move(398, 300, 400, 800)
  assert.ok(helm.drag > 0.6)
  helm.reset()
  assert.equal(helm.steer(undefined, 20, false), 0)
})

test('quick key taps survive a frame and full lock is available at all speeds', () => {
  const helm = new Helm()
  helm.tapKey('ArrowLeft')
  assert.ok(helm.steer(undefined, 29, false) < 0)
  for (let i = 0; i < 10; i++) helm.steer(undefined, 29, false)
  assert.equal(helm.steer(undefined, 29, false), 0)
  assert.ok(helm.steer(1, 29, false) < 0.4)
  for (let i = 0; i < 36; i++) helm.steer(1, 29, false)
  assert.equal(helm.steer(1, 29, false), 1)
})

test('the coupe turns in faster and the trophy truck loses less speed on a shoulder', () => {
  function run(model: Car, offRoad: boolean) {
    const b = new RallyCar(model)
    b.speed = 15
    if (offRoad) b.r = 5
    for (let i = 0; i < 24; i++) b.advance({ steer: offRoad ? 0 : 1, gas: 0, brake: 0, hand: false })
    return b
  }
  assert.ok(run('strada', false).wheel > run('apex', false).wheel)
  assert.ok(run('bison', true).speed > run('strada', true).speed)
})
