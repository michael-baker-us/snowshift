import { jumps, jumpAt } from '../src/snow/crown/jumps.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Rider } from '../src/snow/types.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { start } from '../src/snow/crown/clock.ts'
import {
  arches,
  point,
  traverse,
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
function scenery() {
  const props = Array.from({ length: Math.ceil(finish / 72) + 1 }, (_, i) => section(i))
  return props.map((_, i) => props.slice(Math.max(0, i - 1), i + 2).flat())
}

// Stick only. The driver looks down the next half second of trail. In
// the switchback, aim around the tower until the return chute is visible.
function replay(
  rider: Rider,
  enter: number,
  exit = enter,
  route: 'marked' | 'drop' | 'traverse' = 'marked',
  tuck = false,
) {
  const tiles = scenery(),
    untimed = scenery()
  const drop = route === 'drop'
  const airs: number[] = []
  let launch: (typeof jumps)[number] | undefined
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
    const line = s.d < 604 ? (drop && s.d < 80 ? 1 : enter) : exit
    const ahead = s.d + s.v * 0.67
    let target = loop === 3 && ahead < 1238 ? 0 : lanes(ahead)[line]
    if (route === 'traverse' && ahead > 550 && ahead < 658) target = traverse(ahead)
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

    const input = {
      turn: s.ground ? Math.max(-1, Math.min(1, turn)) : 0,
      throttle: tuck ? 1 : 0.72,
      tuck: tuck ? 1 : 0,
    }
    const tile = Math.floor(s.d / 72)
    const prev = s.d
    s.step(input, tiles[tile], () => {})
    const ramp = jumpAt(s.d)
    if (ramp && prev < ramp.lip && s.d >= ramp.lip && Math.abs(s.x - ramp.x) < 6) {
      assert.ok(!s.ground)
      launch = ramp
    }
    if (launch && s.ground) {
      const carry = s.d - launch.lip
      assert.ok(
        carry >= launch.length - 1 && carry < launch.length + 46,
        rider + ' flew ' + carry + ' at ' + launch.lip,
      )
      assert.ok(Math.abs(s.x - launch.x) < 8)
      airs.push(launch.lip)
      launch = undefined
    }
    plain.step(input, untimed[tile], () => {})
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
      assert.equal(s[k], plain[k], k + ' at ' + s.d + ' ' + route + ' ' + s.crashReason)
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
  if (enter === 1 && exit === 1 && route === 'marked')
    assert.ok((finish - start) / s.crown!.elapsed > 26.6, rider + ' lost the fast descent')
  assert.equal(crossings.has(gate), enter === 0)
  assert.equal(crossings.has(windowArch), exit === 0)
  if (exit === 0) assert.ok(over && back && under)
  if (drop) assert.ok(flew && low)
  return airs
}
for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
  test(rider + ' can link all eight jumps or bypass each one with exact untimed parity', () => {
    for (const tuck of [false, true]) {
      assert.deepEqual(
        replay(rider, 1, 1, 'marked', tuck),
        jumps.map((j) => j.lip),
      )
      assert.deepEqual(replay(rider, 2, 2, 'marked', tuck), [])
      replay(rider, 0, 0, 'marked', tuck)
    }
  })
}
test('the eastern traverse returns to the fast line before the notch', () => {
  assert.deepEqual(
    replay('skier', 2, 1, 'traverse'),
    jumps.slice(3).map((j) => j.lip),
  )
})
test('both X entrances allow either exit', () => {
  replay('skier', 0, 1)
  replay('skier', 1, 0)
})
test('a skier can drop from the middle shelf into the ice', () => {
  replay('skier', 2, 2, 'drop')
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
  const tiles = scenery()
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
  resolve(s, x, d - 0.13, high(gate, x, d - 0.13) + 0.03)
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

test('the first lip comes early and every landing leaves time to carve to the next one', () => {
  assert.equal(jumps.length, 8)
  assert.ok(jumps[0].lip - start < 120)
  for (const [i, jump] of jumps.slice(1).entries()) {
    const previous = jumps[i]
    const runout = jump.lip - previous.lip - previous.length
    assert.ok(runout >= 110 && runout < 190, jump.shape)
  }
})

test('the wind drift and long plunge keep dropping under the flight path', () => {
  for (const j of jumps) {
    if (j.shape !== 'drift' && j.shape !== 'plunge') continue
    for (let t = 1; t < j.length; t++) {
      const d = j.lip + t
      assert.ok(ground(j.x, d) < ground(j.x, d - 1), j.shape + ' at ' + d)
    }
  }
})
