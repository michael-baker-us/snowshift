import type { Prop } from '../src/snow/types.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { height } from '../src/snow/terrain/heightfield.ts'
import { WindField, knock, resetTree, sway } from '../src/snow/atmosphere/wind.ts'
import { SnowWake, width } from '../src/snow/surface/wake.ts'

const spruce = (x: number, d: number): Prop => ({
  yaw: 0,
  x,
  d,
  y: height(x, d),
  type: 'Spruce',
  scale: 1,
})

test('a crown shelters the lee near the snow while the gust passes overhead', () => {
  const wind = new WindField(),
    s = new Sled()
  wind.update(0, s, [])
  const exposed = wind.at(2, 0),
    upstream = wind.at(-2, 0)
  const tree = spruce(0, 0)
  wind.update(0, s, [tree])
  assert.ok(exposed > 4)
  assert.ok(wind.at(2, 0) < exposed * 0.65)
  assert.equal(wind.at(-2, 0), upstream)
  assert.ok(Math.abs(wind.at(2, 0, 10) - exposed) < 1e-5)
  const v = wind.at(1.5, 0)
  wind.update(0, { x: 3, d: 3 }, [tree])
  assert.equal(wind.at(1.5, 0), v)
  wind.update(2, s, [tree])
  assert.notEqual(wind.at(1.5, 0), v)
})

test('a gust unloads a tree once, and a knock uses its remaining snow', () => {
  const tree = spruce(0, 0),
    s = new Sled()
  const field = { time: 0, at: () => 10 }
  const drops: number[] = []
  for (let i = 0; i < 120; i++) {
    field.time += tick
    sway(tree, field, tick, (_tree, amount) => drops.push(amount))
  }
  assert.equal(drops.length, 1)
  assert.ok(tree.bend! > 0.15)
  const before = tree.charge
  knock(tree, s, 1, field, (_tree, amount) => drops.push(amount))
  assert.equal(drops[1], before)
  assert.equal(tree.charge, 0)
  resetTree(tree)
  assert.equal(tree.charge, 1)
  assert.equal(tree.bend, 0)
  assert.equal(tree.shock, 0)
})

test('a glancing pass dusts the near side without triggering a trunk hit', () => {
  function drive(x: number) {
    const s = new Sled(),
      tree = spruce(x, 4),
      events: string[] = []
    s.v = 12
    for (let i = 0; i < 55; i++) {
      s.step({ turn: 0 }, [tree], (p, force, kind) => {
        events.push(kind ?? 'trunk')
        if (kind === 'tumble') {
          assert.equal(p, null)
          return
        }
        assert.ok(p)
        knock(p, s, force, { time: i * tick, at: () => 0 }, () => {})
      })
    }
    return { s, events }
  }
  const edge = drive(2.5),
    middle = drive(0),
    clear = drive(4)
  assert.deepEqual(clear.events, [])
  assert.deepEqual(edge.events, ['brush'])
  assert.deepEqual(middle.events.slice(-2), ['trunk', 'tumble'])
  assert.ok(clear.s.v > edge.s.v && edge.s.v > middle.s.v)
  assert.ok(edge.s.coating[1] > edge.s.coating[0])
  const start = edge.s.coating[1]
  for (let i = 0; i < 120; i++) edge.s.step({ turn: 0 }, [], () => {})
  assert.ok(edge.s.coating[1] < start)
})

test('drifting preserves loose snow mass and leaves compacted ruts fixed', () => {
  for (const direction of [-1, 1]) {
    const w = new SnowWake()
    w.settle(0, 0, 0.16)
    w.data[400] = 97
    const stats = () => {
      let mass = 0,
        x = 0
      for (let k = 1; k < w.data.length; k += 2) {
        mass += w.data[k]
        x += w.data[k] * (Math.floor(k / 2) % width)
      }
      return { mass, x }
    }
    const start = stats()
    assert.ok(start.mass > 0)
    w.drift({ at: () => 0 }, 1 / 12)
    assert.deepEqual(stats(), start)
    for (let i = 0; i < 8; i++) w.drift({ at: () => direction * 10 }, 1 / 12)
    assert.equal(stats().mass, start.mass)
    assert.ok(direction * (stats().x - start.x) > 0)
    assert.equal(w.data[400], 97)
  }
})

test('the same crosswind deflects an airborne sled more than a grounded one', () => {
  function step(airborne: boolean, wind: number) {
    const sled = new Sled()
    Object.assign(sled, { v: 14, wind, ground: !airborne, y: sled.y + (airborne ? 4 : 0) })
    for (let i = 0; i < 36; i++) sled.step({ turn: 0 }, [], () => {})
    return sled.x
  }
  assert.ok(step(true, 8) > step(false, 8))
  assert.ok(step(true, -8) < step(false, -8))
})

test('wind presets apply across the slope, above the canopy and outside the grid', () => {
  const field = new WindField()
  const s = new Sled()
  assert.equal(field.condition, 'variable')
  for (const [condition, expected] of [
    ['calm', 0],
    ['left', -6.5],
    ['right', 6.5],
  ] as const) {
    field.condition = condition
    field.update(4, s, [])
    assert.equal(field.at(0, 0), expected)
    assert.equal(field.at(1.5, 2.8, 10), expected)
    assert.equal(field.at(50, 90), expected)
  }
  const ranges: Record<string, number> = {}
  for (const condition of ['variable', 'breeze', 'gusty'] as const) {
    field.condition = condition
    const speeds = Array.from({ length: 30 }, (_, i) => {
      field.update(i / 3, s, [])
      return field.at(0, 0)
    })
    ranges[condition] = Math.max(...speeds)
    assert.ok(ranges[condition] > Math.min(...speeds))
  }
  assert.ok(ranges.breeze < ranges.variable && ranges.variable < ranges.gusty)
})

test('switching crosswind direction moves shelter to the opposite side', () => {
  const field = new WindField(),
    tree = spruce(0, 0)
  for (const condition of ['left', 'right'] as const) {
    const dir = condition === 'left' ? -1 : 1
    field.condition = condition
    field.update(1, new Sled(), [tree])
    assert.ok(Math.abs(field.at(2 * dir, 0)) < Math.abs(field.at(-2 * dir, 0)))
  }
})

test('a bare birch admits more crosswind than a spruce of the same height', () => {
  const wind = new WindField()
  wind.condition = 'right'
  const player = new Sled()
  const tree = spruce(0, 0)
  wind.update(0, player, [tree])
  const dense = wind.at(2, 0)
  tree.type = 'Birch'
  wind.update(0, player, [tree])
  const bare = wind.at(2, 0)
  wind.update(0, player, [])
  assert.ok(dense < bare && bare < wind.at(2, 0))
})
