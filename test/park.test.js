import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { Sled, section, height, center, tick } from '../src/pass.js'
import { lines, parkLength, selectLevel } from '../src/park.js'
import { flick } from '../src/aerial.js'

afterEach(() => selectLevel('pass'))
const step = (s, input = {}) => s.step(input, [], () => {})

test('switching to the park rebuilds the terrain with open landing lanes', () => {
  const original = section(0)
  const start = height(0, 30)
  selectLevel('park')
  assert.notEqual(height(0, 30), start)
  assert.equal(center(120), 0)
  for (let i = 0; i < lines.length; i++) {
    assert.ok(section(i).every((p) => Math.abs(p.x) > 14))
    for (const jump of lines[i]) {
      const d = i * parkLength + jump.lip
      assert.ok(Math.abs(height(0, d) + 0.315 * d - jump.rise) < 1e-6)
      assert.ok(height(0, d) > height(0, d - 1))
      assert.ok(height(0, d) > height(0, d + 1))
    }
  }
  selectLevel('pass')
  assert.deepEqual(section(0), original)
  assert.equal(height(0, 30), start)
})

test('each ride clears all five lips and lands between them, coasting or under power', () => {
  selectLevel('park')
  for (const rider of ['snowmobile', 'skier', 'snowboarder'])
    for (const power of [0, 1]) {
      const s = new Sled()
      s.setRider(rider)
      const launches = [],
        flights = []
      for (let i = 0; i < 30 / tick && s.d < parkLength * lines.length + 14; i++) {
        const previous = s.ground,
          time = s.air.airtime
        step(s, { tuck: power, throttle: power })
        assert.ok(s.y >= height(s.x, s.d) - 1e-6)
        if (previous && !s.ground) launches.push(Math.round(s.d))
        if (!previous && s.ground) flights.push(time)
      }
      assert.deepEqual(launches, [30, 102, 159, 195, 246])
      assert.equal(flights.length, 5)
      assert.ok(flights.every((t) => t > 1))
    }
})

test('one deliberate jump per press and no second jump in the air on either course', () => {
  for (const level of ['pass', 'park']) {
    selectLevel(level)
    const s = new Sled(),
      reference = new Sled()
    for (let i = 0; i < 190; i++) {
      step(s, { jump: i < 3 || i >= 6 })
      step(reference, { jump: i === 0 })
      assert.equal(s.y, reference.y)
      if (i === 32) assert.ok(s.air.airtime > 0 && !s.ground)
    }
    assert.ok(s.ground)
    step(s)
    step(s, { jump: true })
    assert.ok(!s.ground)
  }
})

test('flicks map to opposite rotations and a tap has no direction', () => {
  assert.equal(flick(4, 5), null)
  for (const [x, y, name, axis, sign] of [
    [40, 7, 'right', 'spin', -1],
    [-40, 7, 'left', 'spin', 1],
    [3, 42, 'back', 'flip', 1],
    [0, -42, 'front', 'flip', -1],
  ]) {
    const s = new Sled()
    const trick = flick(x, y)
    assert.equal(trick, name)
    step(s, { jump: true, trick })
    for (let i = 0; i < 32; i++) step(s)
    assert.ok(s.air[axis] * sign > 1)
    for (let i = 0; i < 120; i++) step(s)
    assert.equal(s.air[axis], 0)
    assert.match(s.air.label, /Landed/)
  }
})

test('tricks chain in flight and late attempts lose speed on landing', () => {
  selectLevel('park')
  const chain = new Sled(),
    late = new Sled()
  for (const s of [chain, late]) {
    s.v = 17
    s.d = 29
    s.y = height(0, 29)
  }
  let didFlip = false,
    didSpin = false
  for (let i = 0; i < 400; i++) {
    let trick
    if (chain.air.airtime > 0 && !didFlip) {
      trick = 'back'
      didFlip = true
    }
    if (chain.air.airtime > 0.9 && !didSpin) {
      trick = 'left'
      didSpin = true
    }
    step(chain, { trick })
    step(late, { trick: i === 237 ? 'right' : null })
    if (chain.ground && didFlip) break
  }
  assert.equal(chain.air.label, 'Landed · Backflip + Left 360')
  assert.equal(late.air.label, 'Off balance')
  assert.ok(late.v < chain.v * 0.7)
})
