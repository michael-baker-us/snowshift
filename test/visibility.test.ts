import { length, pisteColumns } from '../src/snow/terrain/course.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPiste } from '../src/snow/surface/piste.ts'
import { lift, liftProfile } from '../src/snow/scenery/lift.ts'
import {
  branchDetail,
  horizon,
  retain,
  sceneryEnd,
  streamCourse,
  visibility,
} from '../src/snow/scenery/visibility.ts'

test('scenery fades before the terrain ends and remains visible past the old cutoffs', () => {
  for (const [type, old] of [
    ['Spruce', 183],
    ['Rock', 94],
    ['Birch', 106],
    ['Lodge', 183],
    ['Lift', 196],
  ] as const) {
    assert.equal(visibility(type, old + 1, 1), 1)
    assert.equal(visibility(type, sceneryEnd, 1), 0)
    let previous = 1
    for (let d = 0; d <= horizon; d++) {
      const weight = visibility(type, d, 1)
      assert.ok(previous >= weight && previous - weight < 0.04)
      previous = weight
    }
  }
  assert.ok(sceneryEnd + 10 < horizon)
})

test('spruce detail changes continuously during approaches, lateral turns and passes', () => {
  assert.equal(branchDetail(5, 3, 1), 1)
  assert.equal(branchDetail(5, 3, 0.3), 0)
  for (const [d, x] of [
    [39, 0],
    [12, 23],
    [36, 17],
    [-13, 2],
  ] as const) {
    const w = branchDetail(d, x, 1)
    assert.ok(w > 0 && w < 1)
    assert.ok(Math.abs(w - branchDetail(d + 0.01, x + 0.01, 1)) < 0.005)
  }
  assert.equal(branchDetail(-retain, 0, 1), 0)
})

test('terrain prepares in batches ahead of the horizon, even at speed and after jumps', () => {
  const attached = new Set()
  let batches = 0
  const stream = streamCourse(
    function* (i, items) {
      for (let j = 0; j < 14; j++) {
        batches++
        yield
      }
      return { i, items }
    },
    (part) => attached.add(part.i),
    (part) => {
      assert.ok(attached.delete(part.i))
    },
  )
  function verify(d: number) {
    batches = 0
    stream.follow(d)
    for (let i = Math.floor((d - retain) / length); i <= Math.floor((d + horizon) / length); i++)
      assert.ok(attached.has(i), 'missing terrain at ' + d)
    assert.ok(attached.size <= 7)
    assert.equal(attached.size, stream.live.size)
  }
  verify(0)
  stream.live.get(0)!.items.find((p) => p.type === 'Flag')!.broken = true
  verify(2 * length + 1)
  verify(0)
  assert.ok(!stream.live.get(0)!.items.some((p) => p.broken))
  for (let d = 1; d < 5000; d += 2.5) {
    verify(d)
    assert.ok(batches <= 1, 'built too many batches at ' + d)
  }
  verify(6380)
  verify(0)
})

test('a streamed piste joins its neighbour without gaps in height or contact shading', () => {
  const stream = streamCourse(
    function* (i, items, nearby) {
      const mesh = yield* buildPiste(undefined, i * length, (i + 1) * length, nearby)
      return { mesh, items }
    },
    () => {},
    (part) => part.mesh.geometry.dispose(),
  )
  stream.follow(0)
  for (let d = 0; d <= 120; d += 2) stream.follow(d)
  const a = stream.live.get(4)!.mesh.geometry.attributes
  const b = stream.live.get(5)!.mesh.geometry.attributes
  for (const key of ['position', 'ao', 'powder'] as const) {
    const n = pisteColumns * a[key].itemSize
    assert.deepEqual(a[key].array.slice(-n), b[key].array.slice(0, n))
  }
})

test('cabins cross the old turnarounds at full visibility without jumping as the phase wraps', () => {
  const profile = liftProfile(0)
  for (const side of [-1, 1]) {
    const wrap = (38 - (side > 0 ? 8 : 19)) / 3.22
    for (const dt of [-0.01, 0, 0.01]) {
      const expected = profile.a + side * (76 + dt * 3.22)
      const parts: string[] = []
      lift(
        (name, x, _y, d, _ry, _sx, _sy, _sz, _rz, _rx, weight) => {
          if (d !== profile.d + side * 2 || Math.abs(x - expected) > 1e-8) return
          assert.equal(weight, 0.7)
          parts.push(name)
        },
        profile,
        wrap + dt,
        0,
        0.7,
      )
      assert.deepEqual(parts, side > 0 ? ['Lift', 'Glazing', 'Basket'] : ['Lift', 'Glazing'])
    }
  }
})

test('rebuilding graphics preserves impacted objects without keeping the old scenery', () => {
  const build = () =>
    streamCourse(
      function* (i, items) {
        yield
        return { i, items }
      },
      () => {},
      () => {},
    )
  const first = build()
  first.follow(0)
  const flags = first.live.get(0)!.items
  flags.find((p) => p.type === 'Flag')!.broken = true
  const second = build()
  second.follow(0, new Map([[0, flags]]))
  assert.notEqual(first.live.get(0), second.live.get(0))
  assert.ok(second.live.get(0)!.items.some((p) => p.broken))
  second.clear()
  second.follow(0)
  assert.ok(!second.live.get(0)!.items.some((p) => p.broken))
})

test('a style switch reuses placement without borrowing live impacts or retaining old tiles', () => {
  const build = (borrow?: Parameters<typeof streamCourse>[3]) =>
    streamCourse(
      function* (_, objects) {
        return objects
      },
      () => {},
      () => {},
      borrow,
    )
  const active = build()
  active.follow(0)
  const source = active.live.get(0)!
  source[0].broken = true
  const next = build((i) => active.templates.get(i))
  next.follow(0)
  assert.equal(next.templates.get(0), active.templates.get(0))
  const objects = next.live.get(0)!
  assert.notEqual(objects[0], source[0])
  assert.ok(!objects[0].broken)
  active.clear()
  assert.equal(objects.length, source.length)
  next.follow(30 * length)
  assert.ok(!next.templates.has(0))
})

test('standby waits for reusable distant terrain but never leaves a visible hole', () => {
  const started = new Set<number>()
  const stream = streamCourse(
    function* (i) {
      started.add(i)
      return i
    },
    () => {},
    () => {},
  )
  const ready = new Map<number, boolean>()
  const d = 6 * length - horizon - 32
  stream.follow(d, undefined, undefined, ready)
  assert.ok(!started.has(6))
  assert.ok(stream.live.has(5))
  ready.set(6, true)
  stream.follow(d, undefined, undefined, ready)
  assert.ok(stream.live.has(6))
  stream.follow(d + length + 32, undefined, undefined, ready)
  assert.ok(stream.live.has(7))
})

test('loading can yield inside one tile without rebuilding it or skipping the visible horizon', async () => {
  const starts = new Set<number>()
  const stream = streamCourse(
    function* (i) {
      assert.ok(!starts.has(i))
      starts.add(i)
      yield
      yield
      return i
    },
    () => {},
    () => {},
  )
  assert.equal(stream.follow(0, undefined, 0), false)
  assert.equal(stream.live.size, 0)
  await stream.prime(0, async () => {})
  for (let i = -1; i <= Math.floor(horizon / length); i++) assert.ok(stream.live.has(i))
})
