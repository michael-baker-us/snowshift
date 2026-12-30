import { riders } from '../src/game/riders.ts'
import { landscape } from '../src/snow/atmosphere/landscape.ts'
import { snowLevels } from '../src/snow/terrain/levels.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import {
  artStyles,
  cameraOptions,
  defaultStyle,
  isStyle,
  posterURL,
  summitURL,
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
  const paths = new Set<string>()
  for (const course of snowLevels)
    for (const style of Object.keys(artStyles).filter(isStyle))
      for (const view of cameraOptions) {
        for (const rider of Object.keys(riders))
          for (const tall of [false, true]) {
            const path = summitURL(course, rider, style, view, tall)
            assert.ok(existsSync('public/' + path), path)
            assert.ok(!paths.has(path), path)
            paths.add(path)
          }
        for (const shape of [false, true, 'tile'] as const) {
          const path = posterURL(course, shape, style, view)
          assert.ok(existsSync('public/' + path), path)
          paths.add(path)
        }
      }
  const files = readdirSync('public/scenes', { recursive: true, encoding: 'utf8' })
  assert.equal(files.filter((file) => file.endsWith('.webp')).length, paths.size)
})

test('each course resolves the selected sky and tree set on desktop and mobile', () => {
  const files = (asset: string) => {
    assert.ok(existsSync('src/assets/' + asset), asset)
    // Fir sprites, cloud decks and the native Pixel grid are already phone-sized.
    if (
      !asset.endsWith('-clouds.webp') &&
      !asset.endsWith('-fir.webp') &&
      !asset.startsWith('ranges/pixel-')
    )
      assert.ok(existsSync('src/assets/mobile/' + asset), 'mobile/' + asset)
  }
  for (const style of Object.keys(artStyles).filter(isStyle)) {
    for (const level of snowLevels) {
      const art = landscape(level, style)
      const valley = level === 'park' ? 'pass' : level
      assert.equal(art.range, valley === 'pass' ? null : valley)
      if (style === 'poly') {
        assert.equal(art.backdrop, null)
        assert.equal(art.clouds, null)
        assert.equal(art.trees, null)
        continue
      }
      assert.ok(art.backdrop && art.trees)
      files(art.backdrop)
      files(art.trees)
      assert.equal(art.angular, art.backdrop.startsWith('ranges/'))
      if (level === 'prism' || level === 'crown') {
        const prefix = 'ranges/' + style + '-' + level
        assert.equal(art.trees, prefix + '-fir.webp')
        if (style !== 'pixel') assert.ok(existsSync('src/assets/mobile/' + art.trees))
        assert.equal(art.clouds, style === 'original' ? null : prefix + '-clouds.webp')
        if (art.clouds) files(art.clouds)
        assert.equal(
          art.backdrop,
          'ranges/' + (style === 'original' ? '' : style + '-') + level + '.webp',
        )
        continue
      }
      if (style === 'original') {
        assert.equal(art.backdrop, art.range ? 'ranges/' + valley + '.webp' : 'sky.jpg')
        assert.equal(art.clouds, null)
        continue
      }
      if (art.range || style === 'pixel')
        assert.equal(art.backdrop, 'ranges/' + style + '-' + valley + '.webp')
      else
        assert.equal(
          art.backdrop,
          style === 'miniature' ? 'styles/miniature-summits.webp' : 'styles/alpine.webp',
        )
      assert.ok(art.trees.startsWith('styles/' + style + '-'))
      assert.equal(art.clouds, 'styles/' + style + '-clouds.webp')
      files(art.clouds)
    }
    assert.deepEqual(landscape('pass', style), landscape('park', style))
  }
})

test('the two trial skies have independent cloud fields at both resolutions', () => {
  for (const dir of ['', 'mobile/'])
    for (const layer of ['cirrus', 'clouds']) {
      const files = ['', 'crown-', 'prism-'].map((prefix) =>
        readFileSync(new URL(`../src/assets/${dir}${prefix}${layer}.bin`, import.meta.url)),
      )
      for (const [i, field] of files.entries()) {
        assert.equal(field.length, files[0].length)
        for (const other of files.slice(0, i)) assert.ok(!field.equals(other))
      }
    }
})

test('trial panoramas and illustrated sky decks are unique to each mountain', () => {
  for (const style of Object.keys(artStyles).filter(isStyle)) {
    for (const field of ['backdrop', 'clouds'] as const) {
      const sources = snowLevels.map((level) => landscape(level, style)[field])
      for (const dir of ['src/assets/', 'src/assets/mobile/']) {
        const images = sources.map((file) =>
          file && existsSync(dir + file) ? readFileSync(dir + file) : null,
        )
        for (const level of ['prism', 'crown'] as const) {
          const i = snowLevels.indexOf(level)
          const trial = images[i]
          if (!trial) continue
          for (const [j, other] of images.entries()) {
            if (j !== i && other)
              assert.ok(!trial.equals(other), dir + sources[i] + ' duplicates ' + sources[j])
          }
        }
      }
    }
  }
})
