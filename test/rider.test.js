import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sled } from '../src/pass.js'
import { launch } from '../src/spray.js'
import { SnowWake } from '../src/wake.js'

function ride(name, turn = 0, brake = false) {
  const s = new Sled()
  const wake = new SnowWake()
  s.setRider(name)
  s.v = 15
  for (let i = 0; i < 25; i++) {
    s.step({ turn, brake }, [], () => {})
    wake.stamp(s)
  }
  return { s, wake }
}

test('parallel ski tracks flank a raised centre while the snowboard presses one continuous base', () => {
  const ski = ride('skier')
  const board = ride('snowboarder')
  for (const side of [-1, 1]) {
    assert.ok(ski.wake.offset(side * 0.24, 1) < -0.03)
    assert.ok(board.wake.offset(side * 0.24, 1) > 0)
    assert.equal(ski.wake.offset(side * 0.94, 1), 0)
  }
  assert.ok(ski.wake.offset(0, 1) >= 0)
  for (const x of [-0.13, 0, 0.13]) assert.ok(board.wake.offset(x, 1) < -0.03)
  assert.equal(board.s.runners[0].plow, board.s.runners[1].plow)
})

test('skis engage sooner and the loaded edge changes with the stance', () => {
  for (const dir of [-1, 1]) {
    const ski = ride('skier', dir).s
    const board = ride('snowboarder', dir).s
    assert.ok(ski.vx * dir > board.vx * dir && board.vx * dir > 0)
    for (const s of [ski, board]) {
      const loaded = s.runners.find((r) => r.side === (s.board ? dir : -dir))
      const other = s.runners.find((r) => r !== loaded)
      assert.ok(loaded.load > other.load)
      assert.ok(launch(s, loaded).power > launch(s, other).power)
    }
  }
})

test('a ski wedge and a transverse board stop change both drag and spray direction', () => {
  const ski = ride('skier', 0, true).s
  const board = ride('snowboarder', 0, true).s
  assert.ok(ski.v < ride('skier').s.v && board.v < ride('snowboarder').s.v)
  assert.ok(ski.spacing > 0.3)
  assert.ok(launch(ski, ski.runners[0]).t < -0.2)
  assert.ok(launch(ski, ski.runners[1]).t > 0.2)
  assert.ok(board.runners.every((r) => launch(board, r).t > 0.8))
})

test('switching gear keeps momentum, position and run distance', () => {
  const { s } = ride('skier', 1)
  const motion = () => [s.x, s.y, s.d, s.v, s.vx, s.vy, s.travel]
  const before = motion()
  s.setRider('snowboarder')
  assert.deepEqual(motion(), before)
  assert.ok(s.runners.every((r) => r.plow === 0))
  s.setRider('sled')
  assert.deepEqual(motion(), before)
  assert.equal(s.spacing, 0.94)
})
