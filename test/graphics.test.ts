import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mobileDisplay, renderRatio } from '../src/shared/quality.ts'

test('mobile budgets apply to iOS even with a trackpad and desktop user agent', () => {
  assert.ok(mobileDisplay(false, 'Mozilla/5.0 (iPhone; CPU iPhone OS)', 5))
  assert.ok(mobileDisplay(false, 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5))
  assert.ok(mobileDisplay(true, 'Android', 1))
  assert.equal(mobileDisplay(false, 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', 0), false)
})

test('mobile buffers are bounded from first draw in either orientation', () => {
  for (const [w, h] of [
    [440, 956],
    [956, 440],
    [1024, 1366],
    [1366, 1024],
  ]) {
    for (const recovery of [false, true]) {
      const ratio = renderRatio(w, h, 3, 2, 2800000, true, recovery)
      assert.ok(ratio > 0 && ratio <= (recovery ? 1 : 1.25))
      assert.ok(Math.floor(w * ratio) * Math.floor(h * ratio) <= (recovery ? 400000 : 680000))
    }
  }
  assert.equal(renderRatio(440, 956, 3, 2, 2800000, true, false), 1.25)
  assert.equal(renderRatio(440, 956, 1, 2, 2800000, true, false), 1)
  assert.equal(renderRatio(1280, 720, 2, 1.5, 2048000, false, false), Math.sqrt(2048000 / (1280 * 720)))
})
