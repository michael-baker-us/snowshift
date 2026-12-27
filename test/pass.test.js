import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sled, section, length, center, height, tick } from '../src/pass.js'

function run(s, seconds, input = {}, obstacles = [], onHit = () => {}) {
  for (let i = 0; i < seconds / tick; i++) {
    s.step({ turn: 0, ...input }, obstacles, onHit)
  }
}

test('banks and obstacles are repeatable on reset', () => {
  const first = section(3)
  assert.deepEqual(first, section(3))
  first[0].broken = true
  assert.equal(section(3)[0].broken, undefined)
  assert.notDeepEqual(first, section(4))
})

test('gravity, steering, braking and restarting', () => {
  const a = new Sled(),
    b = new Sled()
  run(a, 4, { turn: 0.42 })
  run(b, 4, { turn: -0.42 })
  assert.ok(a.x > b.x + 5)
  assert.ok(a.v > 6)
  run(a, 3, { brake: true })
  assert.ok(a.v < 0.01)
  run(a, 2)
  assert.ok(a.v > 2)
})

test('the sled leaves a wind lip and lands without sinking', () => {
  const s = new Sled()
  let gap = 0,
    landings = 0
  for (let i = 0; i < 25 / tick; i++) {
    run(s, tick, {}, [], (p) => {
      if (!p) landings++
    })
    const h = s.y - height(s.x, s.d)
    assert.ok(h >= 0)
    gap = Math.max(gap, h)
  }
  assert.ok(gap > 0.4)
  assert.ok(landings > 0)
})

test('a breakable barrier triggers a single impact', () => {
  const fence = { x: 0, y: height(0, 5), d: 5, type: 'Fence', scale: 1 }
  const s = new Sled()
  let count = 0
  run(s, 4, {}, [fence], () => count++)
  assert.equal(count, 1)
  assert.ok(fence.broken)
  assert.ok(s.d > 5)
})

test('sustained steering and repeated collisions stay continuous', () => {
  for (const turn of [0, -1, 1, null]) {
    const s = new Sled()
    let index = -1,
      obstacles = [],
      hits = 0
    for (let i = 0; i < 180 / tick; i++) {
      if (Math.floor(s.d / length) !== index) {
        index++
        obstacles = obstacles.filter((p) => p.d > s.d - 7)
        if (!index) obstacles.push(...section(0))
        obstacles.push(...section(index + 1))
      }
      const x = s.x
      s.step({ turn: turn ?? Math.cos(i * 0.013) }, obstacles, (p) => {
        if (p) hits++
      })
      assert.ok(Math.abs(x - s.x) < 0.2, 'excessive lateral correction')
      assert.ok(Math.abs(s.x - center(s.d)) < 12.7)
      assert.ok(s.y >= height(s.x, s.d) - 1e-5)
    }
    assert.ok(hits > 5)
    assert.ok(s.d > 1000)
  }
})
