import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultStyle, isStyle, posterURL, readCamera, readStyle } from '../src/shared/art.ts'

test('art direction links accept only catalog values', () => {
  assert.equal(readStyle(new URLSearchParams('style=pixel')), 'pixel')
  assert.equal(readStyle(new URLSearchParams('style=poly')), 'poly')
  assert.equal(readStyle(new URLSearchParams('style=gridlock')), 'poly')
  for (const key of ['constructor', '__proto__', '../../', '', null]) assert.equal(isStyle(key), false)
  assert.equal(readStyle(new URLSearchParams('style=missing')), defaultStyle)
})
test('posters use relative paths under a Pages subdirectory', () => {
  assert.equal(posterURL('pass', false, 'original'), './scenes/pass.webp')
  assert.equal(posterURL('sea', true, 'poly'), './scenes/poly/sea-tall.webp')
  assert.equal(posterURL('wave', true, 'painterly'), './scenes/painterly/wave-tall.webp')
  assert.equal(posterURL('rally', 'tile', 'miniature'), './scenes/miniature/rally-tile.webp')
})

test('art and camera can be selected independently, including old Poly links', () => {
  for (const style of ['original', 'painterly', 'pixel', 'miniature', 'poly', 'gridlock']) {
    const q = new URLSearchParams({ style })
    assert.equal(readCamera(q), 'Chase')
    const look = readStyle(q)
    q.set('camera', 'isometric')
    assert.equal(readCamera(q), 'Isometric')
    assert.equal(readStyle(q), look)
    assert.equal(
      posterURL('sea', 'tile', look, readCamera(q)),
      `./scenes/isometric/${look}/sea-tile.webp`,
    )
    q.set('camera', '../')
    assert.equal(readCamera(q), 'Chase')
  }
})
