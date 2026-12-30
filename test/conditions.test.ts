import { raceGrade } from '../src/snow/prism/route.ts'
import type { WindMode } from '../src/snow/types.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Conditions, weatherBank, mountainGrade } from '../src/snow/atmosphere/conditions.ts'
import { snowLevels } from '../src/snow/terrain/levels.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { center, height } from '../src/snow/terrain/heightfield.ts'
import { weather } from '../src/snow/atmosphere/weather.ts'
import { lightningAtlas } from '../src/snow/atmosphere/lightning.ts'
import { openWind } from '../src/snow/atmosphere/wind.ts'

test('weather follows the terrain on long descents and traverses', () => {
  try {
    for (const level of snowLevels) {
      selectLevel(level)
      let low = 1,
        high = -1
      for (let d = 0; d <= 16200; d += 9) {
        const x = center(d)
        const y = height(x, d)
        assert.ok(
          Math.abs(y + (level === 'prism' ? raceGrade : mountainGrade) * d) < 50,
          level + ' left its cloud layer',
        )
        for (const side of [-1, 0, 1]) {
          const lane = x + side * (level === 'park' ? 7 : 85)
          const p = { x: lane, d, y: height(lane, d) }
          const bank = weatherBank(level, p, d / 6)
          assert.ok(Math.abs(bank) <= 1)
          assert.ok(Math.abs(weatherBank(level, p, d / 6 + 0.1) - bank) < 0.005)
          low = Math.min(low, bank)
          high = Math.max(high, bank)
        }
      }
      assert.ok(low < -0.55 && high > 0.55, level + ' had no variation')
    }
  } finally {
    selectLevel('pass')
  }
})

test('variable weather moves smoothly through clear skies, flurries and snowfall', () => {
  const c = new Conditions()
  c.update('variable', 0)
  let low = c.snow, high = c.snow
  for (let i = 0; i < 120 * 30; i++) {
    const previous = c.snow
    c.update('variable', 1 / 30)
    assert.equal(c.mode, 'variable')
    assert.ok(Math.abs(c.snow - previous) < 0.02)
    assert.equal(c.flash, 0)
    low = Math.min(low, c.snow)
    high = Math.max(high, c.snow)
  }
  assert.equal(low, 0)
  assert.ok(high > 2)
  for (let i = 0; i < 120; i++) c.update('clear', 1 / 30)
  assert.equal(c.snow, 0)
  assert.equal(c.clear, 1)
})

test('weather bands retain the selected forecast and stay inside particle and fog limits', () => {
  const c = new Conditions()
  for (const mode of ['clear', 'fog', 'flurry', 'snow', 'blizzard', 'thunder'] as const) {
    c.reset()
    c.update(mode, 0, false, -1)
    const start = c.snow
    for (let i = 0; i < 120; i++) {
      c.update(mode, 1 / 30, false, 1)
      assert.equal(c.mode, mode)
      assert.ok(c.haze >= 0 && c.haze <= 1 && c.cover >= 0 && c.cover <= 1)
      assert.ok(c.snow >= 0 && c.snow <= 4)
    }
    if (mode === 'clear' || mode === 'fog') assert.equal(c.snow, 0)
    else assert.ok(c.snow > start)
  }
})

test('clear, flurries, snowfall, blizzard and fog have distinct visibility and particle loads', () => {
  const modes = (['clear', 'flurry', 'snow', 'blizzard', 'fog'] as const).map((mode) => {
    const air = weather()
    air.setConditions(mode, 0, false)
    return { snow: air.conditions.snow, haze: air.fogDensity.value, cover: air.cover.value }
  })
  const [clear, flurry, snow, blizzard, fog] = modes
  assert.equal(clear.snow, 0)
  assert.equal(fog.snow, 0)
  assert.ok(clear.haze < flurry.haze && flurry.haze < snow.haze && snow.haze < fog.haze)
  assert.ok(snow.haze < blizzard.haze)
  assert.ok(flurry.snow > 0 && snow.snow > flurry.snow && blizzard.snow > snow.snow)
  assert.ok(snow.cover > flurry.cover && blizzard.cover > snow.cover)
})

test('weather blends in place, resets immediately and respects wind overrides', () => {
  const air = weather()
  air.setConditions('clear', 0, false)
  air.setConditions('blizzard', 1 / 60, false)
  assert.ok(air.clear.value > 0.9 && air.clear.value < 1)
  assert.ok(air.conditions.snow > 0 && air.conditions.snow < 1)
  for (let n = 0; n < 240; n++) air.setConditions('blizzard', 1 / 60, false)
  assert.equal(air.clear.value, 0)
  const flow = air.flow
  const sample = (mode: WindMode) => {
    flow.condition = mode
    flow.update(1, { x: 0, d: 0 }, [])
    return flow.at(0, 0)
  }
  assert.ok(sample('variable') > openWind(0, 0, 1, 'variable') + 5)
  assert.equal(sample('calm'), 0)
  assert.equal(sample('left'), -6.5)
  assert.equal(sample('right'), 6.5)
  air.conditions.reset()
  air.setConditions('clear', 0, false)
  assert.equal(air.conditions.snow, 0)
  assert.equal(flow.gale, 0)
})

test('thunder trails isolated strikes and respects reduced motion, reset and weather changes', () => {
  for (const reduced of [false, true]) {
    const c = new Conditions()
    const strikes = []
    let heard = false
    for (let frame = 0; frame < 60 * 25; frame++) {
      c.update('thunder', 1 / 60, reduced)
      if (c.strikeAge === 0) strikes.push(frame)
      if (reduced) assert.equal(c.flash, 0)
      else if (c.strikeAge === 0) assert.equal(c.flash, 1)
      if (c.strikeAge < c.delay || !Number.isFinite(c.strikeAge)) assert.equal(c.rumble, 0)
      if (c.rumble > 0) {
        heard = true
        assert.ok(c.strikeAge >= 1.4)
      }
    }
    assert.ok(heard && strikes.length >= 2)
    assert.ok(strikes[1] - strikes[0] >= 6 * 60)
    c.update('flurry', 1 / 60, reduced)
    assert.equal(c.flash + c.rumble + c.crack, 0)
    c.reset()
    c.update('thunder', 1 / 60, reduced)
    assert.equal(c.strikeAge, Infinity)
  }
})

test('lightning atlas has four separate channels with dark margins', () => {
  const atlas = lightningAtlas()
  const { data, width } = atlas.image
  assert.ok(data)
  for (const origin of [0, 256, width * 256, width * 256 + 256]) {
    let bright = 0
    for (let y = 0; y < 256; y++) {
      const line = origin + y * width
      assert.equal(data[line] + data[line + 255], 0)
      for (let x = 0; x < 256; x++) if (data[line + x] > 125) bright++
    }
    assert.ok(bright > 100)
  }
  atlas.dispose()
})
