import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  artResolution,
  desktopSampling,
  limitedHardware,
  mobileDisplay,
  renderRatio,
  styleHeadroom,
} from '../src/game/quality.ts'

test('style preparation needs consecutive frames with time to spare on both CPU and display', () => {
  const first = styleHeadroom(0, 1 / 60, 5)
  const second = styleHeadroom(first, 1 / 60, 6)
  assert.equal(styleHeadroom(second, 1 / 60, 5), 3)
  assert.equal(styleHeadroom(second, 1 / 30, 5), 0)
  assert.equal(styleHeadroom(second, 1 / 60, 12), 0)
  assert.equal(styleHeadroom(second, 1 / 24, 4), 0)
})

test('a steady 30 fps holds the starting resolution and recovers after a slowdown', () => {
  const scale = artResolution(true)
  for (let i = 0; i < 10; i++) assert.equal(scale(30), 1)
  for (let i = 0; i < 5; i++) scale(25)
  assert.equal(scale(25), 0.86)
  for (let i = 0; i < 5; i++) scale(18)
  assert.equal(scale(24), 0.64)
  assert.equal(scale(30), 0.64)
  for (let i = 0; i < 9; i++) scale(30)
  assert.equal(scale(30), 1)
})

test('Lite rolls back an ineffective deep cut and waits for recovery before trying again', () => {
  const scale = artResolution(false, true)
  const detail = scale(18)
  assert.ok(detail >= 0.86)
  assert.ok(scale(18) < detail)
  assert.equal(scale(19), detail)
  for (let i = 0; i < 15; i++) assert.equal(scale(18), detail)
  for (let i = 0; i < 6; i++) scale(30)
  assert.equal(scale(30), 1)
  assert.equal(scale(18), detail)
  assert.ok(scale(18) < detail)
})

test('Lite keeps a useful resolution cut but checks the next one independently', () => {
  const scale = artResolution(false, true)
  scale(16)
  const first = scale(16)
  assert.ok(first < 0.86)
  assert.equal(scale(18), 0.64)
  assert.equal(scale(19), first)
  assert.equal(scale(18), first)
})

test('Lite can still use the lowest resolution if each cut improves frame rate', () => {
  const scale = artResolution(false, true)
  for (const fps of [16, 16, 19, 24]) scale(fps)
  assert.equal(scale(24), 0.64)
})

test('emergency recovery can still prioritize a small buffer at consistently low FPS', () => {
  const recovery = artResolution(false)
  for (let i = 0; i < 6; i++) recovery(18)
  assert.equal(recovery(18), 0.64)
})

test('extra resolution requires sustained headroom and an eligible device', () => {
  const scale = artResolution(true)
  assert.equal(scale(60), 1)
  assert.equal(scale(48), 1)
  assert.equal(scale(60), 1)
  assert.equal(scale(60), 1)
  assert.equal(scale(60), 1)
  assert.equal(scale(60), 1.2)
  for (let i = 0; i < 8; i++) scale(60)
  assert.equal(scale(30), 1.4)
  const limited = artResolution(false)
  for (let i = 0; i < 8; i++) assert.equal(limited(60), 1)
})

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
  assert.equal(
    renderRatio(1280, 720, 2, 1.5, 2048000, false, false),
    Math.sqrt(2048000 / (1280 * 720)),
  )
})

test('coarse resource hints select reduced assets without treating missing data as a weak GPU', () => {
  assert.equal(limitedHardware(), false)
  assert.equal(limitedHardware(8), false)
  assert.equal(limitedHardware(8, 8), false)
  assert.equal(limitedHardware(4, 8), true)
  assert.equal(limitedHardware(8, 4), true)
  assert.equal(limitedHardware(8, 8, true), true)
})

test('a brief dip holds supersampling while persistent missed frames reduce it', () => {
  const adjust = artResolution(true)
  for (let i = 0; i < 8; i++) adjust(60)
  assert.equal(adjust(40), 1.4)
  assert.equal(adjust(40), 1.2)
  adjust(30)
  assert.equal(adjust(30), 1)
  for (let i = 0; i < 6; i++) assert.equal(adjust(30), 1)
  for (let i = 0; i < 6; i++) assert.equal(adjust(60), 1)
  for (let i = 0; i < 6; i++) adjust(40)
  assert.equal(adjust(40), 0.86)
})

test('Retina and large desktops avoid stacked MSAA without shrinking standard 1080p', () => {
  const retina = desktopSampling(1512, 891, 2)
  assert.equal(retina.antialias, false)
  assert.ok(retina.pixels < 2_000_000)
  const hd = desktopSampling(1920, 1080, 1)
  assert.equal(hd.antialias, false)
  assert.equal(renderRatio(1920, 1080, 1, 2, hd.pixels, false, false), 1)
  assert.equal(desktopSampling(1440, 900, 1).antialias, true)
})

test('frequent long frames stop resolution growth even at high average FPS', () => {
  const adjust = artResolution(true)
  for (let i = 0; i < 10; i++) assert.equal(adjust(56), 1)
  assert.equal(adjust(74, 0.08), 1)
  assert.ok(adjust(74, 0.08) < 1)
  for (let i = 0; i < 12; i++) assert.ok(adjust(52) < 1)
  for (let i = 0; i < 8; i++) adjust(60)
  assert.ok(adjust(60) >= 1)
})
