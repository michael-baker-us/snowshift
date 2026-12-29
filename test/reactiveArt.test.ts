import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Sled } from '../src/snow/physics/sled.ts'
import { launch, powderFan } from '../src/snow/particles/spray.ts'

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
