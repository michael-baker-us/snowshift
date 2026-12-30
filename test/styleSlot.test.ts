import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultStyle, nextStyle, styleOrder, type ArtStyle } from '../src/shared/art.ts'
import { styleAssets, styleSlot } from '../src/snow/rendering/styleSlot.ts'

test('the live style button walks the same five looks as the picker and wraps', () => {
  let style: ArtStyle = defaultStyle
  assert.deepEqual(styleOrder, ['original', 'miniature', 'painterly', 'poly', 'pixel'])
  for (const key of styleOrder) {
    assert.equal(style, key)
    style = nextStyle(style)
  }
  assert.equal(style, defaultStyle)
})

test('a tap joins speculative work and transfers the view exactly once', async () => {
  const builds: ArtStyle[] = []
  const slot = styleSlot(
    async (style) => {
      builds.push(style)
      return style
    },
    async () => assert.fail('the active style must not be disposed'),
  )
  slot.warm('pixel')
  slot.warm('pixel')
  assert.equal(slot.requested, false)
  const first = slot.take('pixel')
  assert.equal(slot.requested, true)
  const second = slot.take('pixel')
  assert.equal(await first, 'pixel')
  assert.equal(await second, undefined)
  assert.deepEqual(builds, ['pixel'])
  assert.equal(slot.ready, undefined)
  assert.equal(slot.requested, false)
  slot.clear()
})

test('a skipped build retires before the next GPU allocation, including non-cancellable work', async () => {
  const events: string[] = []
  let finish!: () => void
  const block = new Promise<void>((done) => {
    finish = done
  })
  const slot = styleSlot(
    async (style, signal) => {
      events.push('build ' + style)
      if (style === 'pixel') {
        await block
        assert.equal(signal.aborted, true)
      }
      return style
    },
    async (style) => {
      events.push('dispose ' + style)
    },
  )
  const first = slot.take('pixel')
  await Promise.resolve()
  const skipped = slot.take('miniature')
  const last = slot.take('poly')
  finish()
  assert.deepEqual(await Promise.all([first, skipped, last]), [undefined, undefined, 'poly'])
  assert.deepEqual(events, ['build pixel', 'dispose pixel', 'build poly'])
})

test('a failed style can be retried and a warm view is released on reset', async () => {
  let tries = 0
  const retired: string[] = []
  const slot = styleSlot(
    async (style) => {
      if (!tries++) throw new Error('offline')
      return style
    },
    async (style) => {
      retired.push(style)
    },
  )
  await assert.rejects(slot.take('painterly'), /offline/)
  slot.warm('painterly')
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(slot.ready, 'painterly')
  slot.clear()
  assert.equal(slot.ready, undefined)
  assert.equal(await slot.take('poly'), 'poly')
  assert.deepEqual(retired, ['painterly'])
})

test('a cold tap takes the predicted assets once without sharing mutable meshes', async () => {
  const loads: ArtStyle[] = []
  const assets = styleAssets(async (style) => {
    loads.push(style)
    return { style }
  })
  const style = nextStyle('original')
  assets.warm(style)
  assets.warm(style)
  const first = await assets.take(style)
  assert.deepEqual(loads, ['miniature'])
  assert.notEqual(first, await assets.take(style))
  assert.equal(loads.length, 2)
})

test('a failed prefetch can retry and cannot evict the next successful prediction', async () => {
  const loads: ArtStyle[] = []
  const assets = styleAssets(async (style) => {
    loads.push(style)
    if (loads.length === 1 || loads.length === 3) throw new Error('offline')
    return style
  })
  assets.warm('miniature')
  await Promise.resolve()
  assert.equal(await assets.take('miniature'), 'miniature')
  assets.warm('painterly')
  assets.warm('poly')
  await Promise.resolve()
  assert.equal(await assets.take('poly'), 'poly')
  assert.deepEqual(loads, ['miniature', 'miniature', 'painterly', 'poly'])
})
