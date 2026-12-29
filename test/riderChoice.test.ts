import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultRider, isRider, selectedRider } from '../src/game/riders.ts'
import { snowLevels } from '../src/snow/levels.ts'

test('rider defaults and overrides respect the snowmobile circuit', () => {
  const params = new URLSearchParams('rider=snowboarder')
  for (const level of snowLevels) {
    const expected = level === 'glacier' ? 'snowmobile' : 'snowboarder'
    assert.equal(selectedRider(params, level), expected)
    assert.equal(defaultRider(level), level === 'park' || level === 'glacier' ? expected : 'skier')
  }
  for (const id of ['constructor', '__proto__', 'sled', undefined, ['skier']])
    assert.equal(isRider(id), false)
})

test('mountain rider choices override the old Gear preference independently', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const stored = new Map([
    ['downhill.rider', 'snowmobile'],
    ['downhill.pass.rider', 'snowboarder'],
    ['downhill.park.rider', 'skier'],
  ])
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => stored.get(key) ?? null },
  })
  try {
    const params = new URLSearchParams()
    assert.equal(selectedRider(params, 'pass'), 'snowboarder')
    assert.equal(selectedRider(params, 'park'), 'skier')
    assert.equal(selectedRider(params, 'cinder'), 'snowmobile')
    params.set('rider', 'skier')
    assert.equal(selectedRider(params, 'pass'), 'skier')
    assert.equal(selectedRider(params, 'glacier'), 'snowmobile')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
