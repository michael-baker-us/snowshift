import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Sled } from '../src/snow/physics.ts'
import { gateLean } from '../src/snow/scenery/hinge.ts'
import { launch, powderFan } from '../src/snow/particles/spray.ts'

const fresh = () => ({ speed: 0, angle: 0, hit: false })
const skier = { v: 19, motor: false }

test('a near miss pushes fabric, a collision bends the pole and a jump clears it', () => {
  const pole = fresh()
  assert.ok(gateLean(pole, skier, 0, 1.5, 0, 1 / 60) > 0)
  assert.equal(pole.hit, false)
  assert.equal(gateLean(pole, skier, 0, 0, 3, 1 / 60), 0)
  assert.deepEqual(pole, fresh())
  gateLean(pole, skier, -1, 0.33, 0, 1 / 30)
  assert.ok(pole.hit && pole.angle < 0)
  for (let i = 0; i < 180; i++) gateLean(pole, skier, -4, 0, 0, 1 / 60)
  assert.equal(pole.angle, 0)
  gateLean(pole, skier, 20, 0, 0, 1 / 60)
  assert.deepEqual(pole, fresh())
})

test('a held contact triggers one spring impulse independent of the frame rate', () => {
  const sampled = (fps: number) => {
    const pole = fresh()
    for (let i = 0; i < fps / 6; i++) gateLean(pole, skier, 0, 0, 0, 1 / fps)
    return pole.angle
  }
  assert.ok(sampled(30) < 0)
  assert.ok(Math.abs(sampled(30) - sampled(120)) < 1e-8)
})

test('ski tails skim on a glide and throw more snow from the outside of a carve', () => {
  const s = new Sled()
  s.setRider('skier')
  const sample = (side: number, impact = 0) => {
    const blade = s.runners.find((b) => b.side === side)!
    const e = launch(s, blade, impact)
    powderFan(e, s, impact)
    return e
  }
  assert.equal(sample(1).flux, 0)
  s.v = 16
  const glide = sample(1)
  assert.ok(glide.d < 0 && glide.flux > 0)
  s.edge = 1
  const outside = sample(-1)
  assert.ok(outside.flux > sample(1).flux && outside.rise > glide.rise)
  s.setRider('snowboarder')
  assert.ok(sample(1).jet > sample(-1).jet)
  s.edge = 0
  s.brake = 1
  assert.ok(sample(1).jet > glide.jet)
  assert.ok(sample(1, 0.8).power > sample(1).power)
})
