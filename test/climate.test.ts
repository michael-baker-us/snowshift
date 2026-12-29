import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultForecast,
  isLighting,
  isWeather,
  readForecast,
  saveForecast,
  lightNames,
  weatherNames,
} from '../src/snow/atmosphere/climate.ts'
import { changeMountain } from '../src/game/rideSetup.ts'
import { startHours } from '../src/snow/atmosphere/day.ts'
import { snowLevels } from '../src/snow/terrain/levels.ts'

test('menu presets and start times are valid for every mountain', () => {
  assert.deepEqual(Object.keys(lightNames).sort(), Object.keys(startHours).sort())
  assert.equal(Object.keys(weatherNames).length, 7)
  for (const level of snowLevels) {
    const preset = readForecast(level, new URLSearchParams())
    assert.deepEqual(preset, { lighting: 'dawn', weather: 'variable' })
    assert.ok(isLighting(preset.lighting))
    assert.ok(isWeather(preset.weather))
  }
  for (const id of [null, 'constructor', '__proto__', 4, 'bad']) {
    assert.equal(isLighting(id), false)
    assert.equal(isWeather(id), false)
  }
})

test('weather follows the rider while lighting and wind retain their own settings', () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const stored = new Map([
    ['downhill.lighting', 'sunset'],
    ['downhill.weather', 'snow'],
    ['downhill.wind', 'left'],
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
    const old = { lighting: 'sunset', weather: 'snow' }
    for (const level of ['pass', 'park'] as const)
      assert.deepEqual(readForecast(level, params), old)
    assert.deepEqual(readForecast('aurora', params), defaultForecast)
    const setup = { lighting: 'day', weather: 'blizzard' } as const
    saveForecast('pass', setup, params)
    assert.deepEqual(readForecast('pass', params), setup)
    assert.deepEqual(readForecast('park', params), { lighting: 'sunset', weather: 'blizzard' })
    assert.deepEqual(readForecast('aurora', params), { lighting: 'dawn', weather: 'blizzard' })
    const linked = new URLSearchParams('weather=fog')
    saveForecast('park', { lighting: 'dawn', weather: 'fog' }, linked, 'lighting')
    assert.equal(linked.get('weather'), 'fog')
    assert.deepEqual(readForecast('park', params), { lighting: 'dawn', weather: 'blizzard' })
    assert.deepEqual(readForecast('pass', params), setup)
    assert.equal(stored.get('downhill.wind'), 'left')
    saveForecast('pass', defaultForecast, params)
    assert.deepEqual(readForecast('pass', params), defaultForecast)
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('mountain switches carry linked choices and let the destination set the time', () => {
  const q = new URLSearchParams('weather=fog&lighting=midnight&rider=snowmobile&style=poly')
  assert.deepEqual(readForecast('cloudbreak', q), { lighting: 'midnight', weather: 'fog' })
  changeMountain(q, 'cloudbreak')
  assert.equal(q.toString(), 'weather=fog&rider=snowmobile&style=poly')
  assert.deepEqual(readForecast('aurora', q), { lighting: 'dawn', weather: 'fog' })
})
