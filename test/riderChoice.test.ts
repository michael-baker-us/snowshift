import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultRider, isRider, selectedRider } from '../src/game/riders.ts'
import { changeMountain } from '../src/game/rideSetup.ts'
import { readForecast } from '../src/snow/atmosphere/climate.ts'
import { snowLevels } from '../src/snow/terrain/levels.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'

test('every mountain accepts all three riders and lets them ride downhill', () => {
  try {
    for (const level of snowLevels) {
      selectLevel(level)
      assert.equal(
        defaultRider(level),
        level === 'park' || level === 'prism' ? 'snowboarder' : 'skier',
      )
      for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
        const choice = selectedRider(new URLSearchParams({ rider }), level)
        assert.equal(choice, rider)
        const sled = new Sled()
        sled.setRider(choice)
        for (let i = 0; i < 1 / tick; i++) sled.step({ throttle: 1, tuck: 1 }, [], () => {})
        assert.equal(sled.motor, rider === 'snowmobile')
        assert.equal(sled.skiing, rider === 'skier')
        assert.ok(sled.d > 0 && sled.v > 0 && !sled.fallen, level + ' ' + rider)
      }
    }
  } finally {
    selectLevel('pass')
  }
})

test('unknown rider choices are rejected', () => {
  for (const id of ['constructor', '__proto__', 'sled', undefined, ['skier']])
    assert.equal(isRider(id), false)
})

test('mountain switches carry legacy settings across the full roster', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const stored = new Map([
    ['downhill.rider', 'snowmobile'],
    ['downhill.pass.rider', 'snowboarder'],
    ['downhill.park.rider', 'skier'],
    ['downhill.pass.weather', 'fog'],
    ['downhill.park.weather', 'clear'],
  ])
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  })
  try {
    const params = new URLSearchParams()
    assert.equal(selectedRider(params, 'pass'), 'snowboarder')
    assert.equal(selectedRider(params, 'park'), 'skier')
    assert.equal(selectedRider(params, 'cinder'), 'snowmobile')
    changeMountain(params, 'pass')
    assert.equal(selectedRider(params, 'park'), 'snowboarder')
    assert.equal(readForecast('park', params).weather, 'fog')
    assert.equal(selectedRider(params, 'aurora'), 'snowboarder')
    changeMountain(params, 'aurora')
    assert.equal(selectedRider(new URLSearchParams(), 'cinder'), 'snowboarder')
    assert.equal(readForecast('aurora', new URLSearchParams()).weather, 'fog')
    params.set('rider', 'skier')
    changeMountain(params, 'park')
    assert.equal(selectedRider(new URLSearchParams(), 'park'), 'snowboarder')
    assert.equal(selectedRider(params, 'pass'), 'skier')
    assert.equal(selectedRider(params, 'cloudbreak'), 'skier')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('a first swipe retains the starting setup even with storage blocked', () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('Storage unavailable')
    },
  })
  try {
    const params = new URLSearchParams()
    changeMountain(params, 'pass')
    assert.equal(selectedRider(params, 'park'), 'skier')
    assert.equal(readForecast('aurora', params).weather, 'variable')
    changeMountain(params, 'aurora')
    assert.equal(selectedRider(params, 'park'), 'skier')
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
