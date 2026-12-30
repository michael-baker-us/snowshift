import assert from 'node:assert/strict'
import test from 'node:test'
import type { Rider } from '../src/snow/types.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { start } from '../src/snow/crown/clock.ts'
import {
  arches,
  point,
  lanes,
  arc,
  sweep,
  deck,
  ground,
  high,
  ceiling,
  gate,
  spiral,
  finish,
  windowArch,
} from '../src/snow/crown/layout.ts'
import { resolve } from '../src/snow/crown/contact.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { section } from '../src/snow/terrain/course.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'

selectLevel('crown')
const props = Array.from({ length: 24 }, (_, i) => section(i))
const tiles = props.map((_, i) => props.slice(Math.max(0, i - 1), i + 2).flat())

// Stick only. The driver looks down the next half second of trail. In
// the switchback, aim around the tower until the return chute is visible.
function replay(rider: Rider, enter: number, exit = enter, drop = false) {
  const s = new Sled(),
    plain = new Sled(false)
  assert.equal(plain.crown, undefined)
  assert.equal(s.trial, undefined)
  assert.equal(s.v, 0)
  s.setRider(rider)
  plain.setRider(rider)
  let loop = 0,
    over = false,
    under = false,
    back = false,
    flew = false,
    low = false
  const crossings = new Set()
  for (let i = 0; i < 16000 && !s.crown!.complete; i++) {
    const line = s.d < 593 ? (drop && s.d < 119 ? 1 : enter) : exit
    const ahead = s.d + s.v * 0.67
    const target = loop === 3 ? 0 : lanes(ahead)[line]
    let turn = (target - s.x - s.vx * 0.61) / 6
    if (line === 0 && s.d >= 1118 && !loop) loop = 1
    if (loop === 1 && s.x >= 60) loop = 2
    if (loop === 2 && s.x < 23 && s.d >= 1160) loop = 3
    if (loop === 1 || loop === 2) {
      const dist = Math.hypot(s.vx, s.v)
      const t =
        loop === 1
          ? Math.atan2(90, 60 - s.x) * Math.min(1, (s.d - 1118) / 32)
          : arc(s.x, s.d) + Math.PI * 0.5
      const targetT = t + (dist * 0.52) / (loop === 1 ? 105 : 60)
      const offset =
        loop === 1
          ? (s.d - sweep(s.x)) * Math.sin(t) * Math.min(1, Math.max(0, (s.d - 1135) / 16))
          : Math.hypot(s.x - 60, s.d - 1160) - 60
      turn = (Math.sin(targetT) * s.v - Math.cos(targetT) * s.vx + offset * 1.3) / 6
    }

    const input = { turn: s.ground ? Math.max(-1, Math.min(1, turn)) : 0, throttle: 0.72 }
    const objects = tiles[Math.floor(s.d / 72)]
    s.step(input, objects, () => {})
    plain.step(input, objects, () => {})
    for (const k of [
      'x',
      'd',
      'y',
      'vx',
      'v',
      'vy',
      'yaw',
      'brake',
      'ground',
      'fallen',
      'roof',
      'crashReason',
      'canRise',
    ] as const)
      assert.equal(s[k], plain[k], k)
    assert.ok(!s.fallen, rider + ' ' + s.crashReason + ' at ' + s.d)
    if (!s.ground) flew = true
    if (s.d > 160 && s.d < 300 && s.x > 17 && s.ground) low = true
    const a = deck(s.x, s.d)
    if (a && s.ground) {
      if (s.roof) crossings.add(a)
      assert.equal(s.y, s.roof ? high(a, s.x, s.d) : ground(s.x, s.d))
      if (!s.roof) assert.ok(ceiling(a, s.x, s.d) > s.y + 1.9)
      if (a === spiral && Math.abs(s.x) < 3 && Math.abs(s.d - 1200) < 3) {
        if (s.roof) over = true
        else under = true
      }
    }
    if (s.v < -10) back = true
  }
  assert.ok(s.crown!.complete)
  assert.equal(s.crown!.category, rider)
  assert.equal(crossings.has(gate), enter === 0)
  assert.equal(crossings.has(windowArch), exit === 0)
  if (exit === 0) assert.ok(over && back && under)
  if (drop) assert.ok(flew && low)
  return flew
}
for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
  test(rider + ' takes each Crown line with exact untimed parity', () => {
    for (const i of [0, 1, 2]) {
      const air = replay(rider, i)
      if (i === 1 && rider === 'skier') assert.ok(!air)
    }
  })
}
test('both X entrances allow either exit', () => {
  replay('skier', 0, 1)
  replay('skier', 1, 0)
})
test('a skier can drop from the middle shelf into the ice', () => {
  replay('skier', 2, 2, true)
})
test('clock ignores other floors and reverse crossings, includes crashes and stops once', () => {
  const s = new Sled(),
    t = s.crown!
  function pass(d: number, dy = 0, direction = 1) {
    s.y = ground(0, d) + dy
    s.d = d + direction * 0.25
    t.observe(s, 0, d - direction * 0.25, s.y)
  }
  pass(start, 0, -1)
  pass(start, 18)
  assert.equal(t.category, undefined)
  pass(start)
  assert.equal(t.elapsed, tick / 2)
  s.setRider('skier')
  pass(finish, -18)
  pass(finish, 0, -1)
  assert.equal(t.category, 'mixed')
  assert.equal(t.complete, false)
  assert.ok(Math.abs(t.elapsed - tick * 2.5) < 1e-12)
  pass(finish)
  const record = t.elapsed
  assert.ok(Math.abs(record - tick * 3) < 1e-12)
  pass(finish)
  assert.deepEqual(t.splits, [record])
  assert.equal(new Sled().crown!.elapsed, 0)
})
test('crash and recovery leave both simulations aligned', () => {
  const a = new Sled(),
    b = new Sled(false)
  for (let i = 0; i < 1400; i++) {
    for (const s of [a, b]) {
      s.setRider('skier')
      if (i === 600) s.crash('Rock', 1, 12)
      s.step({ brake: i > 1020, jump: s.canRise }, tiles[Math.floor(s.d / 72)], () => {})
    }
    assert.equal(a.fallen, b.fallen)
    assert.equal(a.d, b.d)
    assert.equal(a.brake, b.brake)
    if (i === 601) assert.ok(a.fallen)
  }
  assert.ok(a.crown!.elapsed > 6 && !a.fallen)
})
test('a falling rider meets the roof first, and a jump below it hits the soffit', () => {
  const s = new Sled()
  s.ground = false
  const d = 212,
    x = 0
  const h = high(gate, x, d)
  s.d = d
  s.x = x
  s.y = h - 0.03
  resolve(s, x, d - 0.13, h + 0.03)
  assert.ok(s.roof)
  s.roof = false
  const top = ceiling(gate, x, d)
  s.y = top - 2
  s.vy = 3
  resolve(s, x, d - 0.02, s.y - 0.04)
  assert.equal(s.vy, 0)
  assert.ok(!s.roof && s.y < top - 2)
})

test('both banks join every arch flush across its entire width', () => {
  for (const a of arches)
    for (const t of [0, 1])
      for (let offset = -a.width; offset <= a.width; offset += 0.5) {
        const [x, d] = point(a, t, offset)
        assert.ok(Math.abs(high(a, x, d) - ground(x, d)) < 1e-8, `${a.cross} at ${x}, ${d}`)
      }
})
