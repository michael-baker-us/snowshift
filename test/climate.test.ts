import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultForecast,
  isLighting,
  isWeather,
  readForecast,
  saveForecast,
  clearMountainLink,
  lightNames,
  weatherNames,
} from '../src/snow/climate.ts'
import { startHours } from '../src/shared/day.ts'
import { snowLevels } from '../src/snow/levels.ts'

test('menu presets and start times are valid for every mountain', () => {
  assert.deepEqual(Object.keys(lightNames).sort(), Object.keys(startHours).sort())
  assert.equal(Object.keys(weatherNames).length, 6)
  for (const level of snowLevels) {
    const preset = defaultForecast(level)
    assert.ok(isLighting(preset.lighting))
    assert.ok(isWeather(preset.weather))
  }
  for (const id of [null, 'constructor', '__proto__', 4, 'bad']) {
    assert.equal(isLighting(id), false)
    assert.equal(isWeather(id), false)
  }
})

test('preserve legacy choices, separate mountains, and leave wind alone', () => {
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
    for (const level of ['pass', 'park', 'glacier'] as const)
      assert.deepEqual(readForecast(level, params), old)
    assert.deepEqual(readForecast('aurora', params), { lighting: 'night', weather: 'clear' })
    const setup = { lighting: 'day', weather: 'blizzard' } as const
    saveForecast('pass', setup, params)
    assert.deepEqual(readForecast('pass', params), setup)
    assert.deepEqual(readForecast('park', params), old)
    assert.equal(stored.get('downhill.wind'), 'left')
    saveForecast('pass', defaultForecast('pass'), params)
    assert.deepEqual(readForecast('pass', params), { lighting: 'golden', weather: 'flurry' })
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('launch overrides transfer the forecast without changing the next mountain', () => {
  const q = new URLSearchParams('weather=fog&lighting=midnight&rider=snowmobile&style=poly')
  assert.deepEqual(readForecast('cloudbreak', q), { lighting: 'midnight', weather: 'fog' })
  clearMountainLink(q)
  assert.equal(q.toString(), 'style=poly')
})
