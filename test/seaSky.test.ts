import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seaLight } from '../src/sea/sun.ts'
import { lightAt, skyColors } from '../src/shared/skyLight.ts'
import { clockLabel } from '../src/shared/day.ts'

test('North Sound hands off its key light below the horizon and wraps at midnight', () => {
  const first = seaLight(0)
  assert.ok(first.direction.distanceTo(seaLight(24).direction) < 1e-10)
  assert.equal(first.night, 1)
  assert.equal(seaLight(12).night, 0)
  assert.ok(first.direction.y > 0 && first.direction.y < seaLight(12).direction.y)
  let last = first
  for (let i = 1; i <= 1440; i++) {
    const current = seaLight(i / 60)
    assert.ok(Math.abs(current.direction.length() - 1) < 1e-7)
    assert.ok(Math.abs(current.visibility - last.visibility) < 0.08)
    if (current.visibility > 0) assert.ok(current.direction.distanceTo(last.direction) < 0.016)
    last = current
  }
})

test('shared sky colours cool after sunset and remain continuous at midnight', () => {
  const colors = skyColors()
  lightAt(17.6, colors)
  assert.ok(colors.direct.value.x > colors.direct.value.z)
  lightAt(0, colors)
  assert.ok(colors.direct.value.x < colors.direct.value.z)
  const midnight = colors.horizon.value.clone()
  lightAt(24, colors)
  assert.deepEqual(colors.horizon.value, midnight)
})

test('all minute positions on the clock slider keep their display value', () => {
  for (let minute = 0; minute < 1440; minute++) {
    const [h, m] = clockLabel(minute / 60)
      .split(':')
      .map(Number)
    assert.equal(h * 60 + m, minute)
  }
})
