import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultStyle, isStyle, posterURL, readStyle } from '../src/shared/art.ts'

test('art direction links accept only catalog values', () => {
  assert.equal(readStyle(new URLSearchParams('style=pixel')), 'pixel')
  assert.equal(readStyle(new URLSearchParams('style=gridlock')), 'gridlock')
  for (const key of ['constructor', '__proto__', '../../', '', null]) assert.equal(isStyle(key), false)
  assert.equal(readStyle(new URLSearchParams('style=missing')), defaultStyle)
})
test('posters use relative paths under a Pages subdirectory', () => {
  assert.equal(posterURL('pass', false, 'original'), './scenes/pass.webp')
  assert.equal(posterURL('sea', true, 'gridlock'), './scenes/gridlock/sea-tall.webp')
  assert.equal(posterURL('wave', true, 'painterly'), './scenes/painterly/wave-tall.webp')
  assert.equal(posterURL('rally', 'tile', 'miniature'), './scenes/miniature/rally-tile.webp')
})
