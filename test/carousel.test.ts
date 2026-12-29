import { test } from 'node:test'
import assert from 'node:assert/strict'
import { axis, release, wrapped } from '../src/menu/carousel.ts'

test('a short swipe advances exactly one option and wraps at both ends', () => {
  const list = ['skier', 'snowboarder', 'snowmobile']
  for (const dx of [-27, -130, -760]) {
    assert.equal(release(axis(dx, 6), dx, 6), 1)
    assert.equal(release(axis(-dx, 6), -dx, 6), -1)
  }
  assert.equal(wrapped(list, 'snowmobile', 1), 'skier')
  assert.equal(wrapped(list, 'skier', -1), 'snowmobile')
  assert.equal(wrapped(['snowmobile'], 'snowmobile', 1), 'snowmobile')
})

test('jitters, diagonals, returning to center and downward pulls do not launch or step', () => {
  for (const [dx, dy] of [
    [2, 1],
    [22, 0],
    [0, -42],
    [100, -101],
    [5, 200],
  ]) {
    assert.equal(release(axis(dx, dy), dx, dy), 0)
  }
  assert.equal(release(axis(58, 2), 8, -120), 0)
  assert.equal(release(axis(1, -70), 150, -105), 0)
  assert.equal(release(axis(2, -15), 17, -120), 'launch')
})
