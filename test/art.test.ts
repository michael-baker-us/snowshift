import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { order, posterFor } from '../src/game/career.ts'
import {
  artStyles,
  cameraOptions,
  defaultStyle,
  isStyle,
  posterURL,
  readCamera,
  readStyle,
} from '../src/shared/art.ts'

test('art direction links accept only catalog values', () => {
  assert.equal(readStyle(new URLSearchParams('style=pixel')), 'pixel')
  assert.equal(readStyle(new URLSearchParams('style=poly')), 'poly')
  assert.equal(readStyle(new URLSearchParams('style=gridlock')), 'poly')
  for (const key of ['constructor', '__proto__', '../../', '', null])
    assert.equal(isStyle(key), false)
  assert.equal(readStyle(new URLSearchParams('style=missing')), defaultStyle)
})
test('posters use relative paths under a Pages subdirectory', () => {
  assert.equal(posterURL('pass', false, 'original'), './scenes/pass.webp')
  assert.equal(posterURL('aurora', true, 'poly'), './scenes/poly/aurora-tall.webp')
  assert.equal(
    posterURL('cloudbreak', true, 'painterly'),
    './scenes/painterly/cloudbreak-tall.webp',
  )
  assert.equal(posterURL('park', 'tile', 'miniature'), './scenes/miniature/park-tile.webp')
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
      posterURL('aurora', 'tile', look, readCamera(q)),
      `./scenes/isometric/${look}/aurora-tile.webp`,
    )
    q.set('camera', '../')
    assert.equal(readCamera(q), 'Chase')
  }
})

test('every course has exactly the menu artwork it needs', () => {
  const posters = new Set(order.flatMap((c) => [c, posterFor(c, true)]))
  const paths = new Set<string>()
  for (const course of posters)
    for (const style of Object.keys(artStyles).filter(isStyle))
      for (const view of cameraOptions)
        for (const shape of [false, true, 'tile', 'vista'] as const) {
          if (course === 'avalanche' && shape === 'vista') continue
          const path = posterURL(course, shape, style, view)
          assert.ok(existsSync('public/' + path), path)
          paths.add(path)
        }
  const files = readdirSync('public/scenes', { recursive: true, encoding: 'utf8' })
  assert.equal(files.filter((file) => file.endsWith('.webp')).length, paths.size)
})
