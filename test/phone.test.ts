import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, Scene, Sprite } from 'three/webgpu'
import { appleTouch } from '../src/game/quality.ts'
import { compileBatches, frameBudget, warmDial } from '../src/snow/rendering/phone.ts'
import { styleSlot } from '../src/snow/rendering/styleSlot.ts'

function deferred() {
  let resolve!: () => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<void>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

test('iOS pacing includes desktop-mode iPads and excludes desktop Macs', () => {
  assert.ok(appleTouch('iPhone', 0))
  assert.ok(appleTouch('Macintosh', 5))
  // Chrome can request a desktop site with neither an iPhone token nor touch hints.
  assert.ok(appleTouch('Macintosh; Intel Mac OS X CriOS/161', 0))
  assert.ok(!appleTouch('Macintosh; Intel Mac OS X Chrome/161', 0))
  assert.ok(!appleTouch('Macintosh', 0))
  assert.ok(!appleTouch('Android', 5))
})

test('a slow or lost GPU cannot accumulate an unlimited frame backlog', async () => {
  const fences = [deferred(), deferred()]
  let next = 0
  const budget = frameBudget({ onSubmittedWorkDone: () => fences[next++].promise })
  budget.submitted()
  assert.ok(budget.available())
  budget.submitted()
  assert.ok(!budget.available())
  fences[0].resolve()
  await Promise.resolve()
  assert.ok(budget.available())
  fences[1].reject(new Error('device lost'))
  await Promise.resolve()
  assert.ok(budget.available())
})

test('shader batches preserve shared materials, nested layers and invisible subtrees', async () => {
  const scene = new Scene()
  const tree = new Mesh()
  const twin = new Mesh(tree.geometry, tree.material)
  const spray = new Sprite()
  const hidden = new Mesh()
  hidden.visible = false
  const child = new Mesh()
  hidden.add(child)
  twin.layers.set(2)
  twin.frustumCulled = false
  tree.add(spray)
  scene.add(tree, twin, hidden)
  const batches: number[][] = []
  const masks = () => [tree.layers.mask, twin.layers.mask, spray.layers.mask]
  await compileBatches(
    scene,
    1,
    async () => {
      batches.push(masks())
      assert.ok(!tree.frustumCulled && !spray.frustumCulled)
      assert.equal(child.layers.mask, 1)
      assert.ok(child.frustumCulled)
    },
    async () => {},
  )
  assert.deepEqual(batches, [
    [1, 4, 0],
    [0, 0, 1],
  ])
  assert.deepEqual(masks(), [1, 4, 1])
  assert.ok(tree.frustumCulled && !twin.frustumCulled && spray.frustumCulled)
  const stop = async () => {
    throw new Error('cancelled')
  }
  for (const duringCompile of [true, false]) {
    const tick = async () => {}
    await assert.rejects(
      compileBatches(scene, 1, duringCompile ? stop : tick, duringCompile ? tick : stop),
    )
    assert.deepEqual(masks(), [1, 4, 1])
    assert.ok(tree.frustumCulled && !twin.frustumCulled && spray.frustumCulled)
  }
})

test('a rider warming in an old view cannot overwrite a newer request', async () => {
  const slot = styleSlot(
    async (style) => style,
    async () => {},
  )
  const started = deferred()
  const done = deferred()
  const pending = slot.take('poly', () => {
    started.resolve()
    return done.promise
  })
  await started.promise
  const latest = slot.take('pixel')
  done.resolve()
  assert.equal(await pending, undefined)
  assert.equal(await latest, 'pixel')
})

test('summit warms in dial order, skips cached views and only fetches one ahead', async () => {
  const calls: string[] = []
  await warmDial(
    'miniature',
    new AbortController().signal,
    (style) => style === 'original',
    async (style) => {
      calls.push('load ' + style)
      return style
    },
    async (style, resource) => {
      assert.equal(style, resource)
      calls.push('draw ' + style)
    },
    () => {},
  )
  assert.deepEqual(calls, [
    'load poly',
    'load painterly',
    'draw poly',
    'load pixel',
    'draw painterly',
    'draw pixel',
  ])
})

test('swiping away cancels in-flight summit draws before submitting to a stale renderer', async () => {
  const controller = new AbortController()
  const files = deferred()
  let draws = 0
  const warming = warmDial(
    'pixel',
    controller.signal,
    () => false,
    () => files.promise,
    async () => {
      draws++
    },
    () => {},
  )
  controller.abort()
  files.resolve()
  await assert.rejects(warming, { name: 'AbortError' })
  assert.equal(draws, 0)
})
