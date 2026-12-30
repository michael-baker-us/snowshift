import assert from 'node:assert/strict'
import test from 'node:test'
import { RideControls, swipeRide } from '../src/snow/input/controls.ts'
import { Swipes } from '../src/snow/input/swipes.ts'
import { height, surfaceIce } from '../src/snow/terrain/heightfield.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { Trial, raceTime } from '../src/snow/prism/trial.ts'
import {
  finish,
  directLine,
  bypass,
  chute,
  crossing,
  gaps,
  ravine,
  sector,
  startLine,
} from '../src/snow/prism/route.ts'
import { section, length } from '../src/snow/terrain/course.ts'
import type { DriveCommand, Prop, Rider } from '../src/snow/types.ts'

test('the start, splits and finish use fractional simulation ticks', () => {
  const t = new Trial()
  t.advance(0, 1, 'snowmobile')
  assert.equal(t.category, undefined)
  t.advance(startLine - 0.1, startLine + 0.1, 'skier')
  assert.equal(t.category, 'skier')
  assert.equal(t.elapsed, tick / 2)
  t.advance(sector - 0.25, sector + 0.25, 'skier')
  assert.equal(t.splits[0], tick)
  t.advance(2 * sector - 0.25, 2 * sector + 0.25, 'snowboarder')
  assert.equal(t.category, 'mixed')
  t.advance(finish - 0.25, finish + 0.25, 'skier')
  assert.equal(t.category, 'mixed')
  assert.ok(t.complete)
  t.advance(finish + 0.25, finish + 0.5, 'skier')
  assert.deepEqual(t.splits, [tick, tick * 2, tick * 3])
  assert.equal(t.elapsed, t.splits[2])
  assert.equal(raceTime(59.9999), '1:00.000')
})

type Line = 'jumps' | 'east' | 'west' | 'chutes'

// A driver using ordinary stick inputs, including the same rocks and
// trees as a streamed run. No steering correction once in flight.
function race(rider: Rider, line: Line, drive = 1, offset = 0) {
  const s = new Sled()
  s.setRider(rider)
  const t = s.trial!
  const props = Array.from({ length: Math.ceil(finish / length) + 1 }, (_, i) => section(i))
  let jumps = 0
  let crossings = 0
  let tile = -1
  let nearby: Prop[] = []
  for (let i = 0; i < 15000 && !t.complete; i++) {
    const index = Math.floor(s.d / length)
    if (index !== tile) {
      tile = index
      nearby = props.slice(Math.max(tile - 1, 0), tile + 2).flat()
    }
    const gap = crossing(s.d)
    const lower = line === 'chutes' && gap.crossing
    const entry = gap.shape === 'couloir' ? -1 : 1
    const side = lower
      ? s.d > gap.lip
        ? -entry
        : entry
      : line === 'jumps'
        ? Math.sign(gap.x)
        : line === 'west'
          ? -1
          : 1
    // Look through the turn and allow for the momentum of the current carve.
    const ahead = s.d + s.v * 0.76
    let target = bypass(ahead, side)
    if (lower && s.d > gap.lip - 143 && s.d < gap.lip + gap.length + 95)
      target = chute(gap, s.d + s.v * 0.62)
    if (line === 'jumps') target = directLine(ahead) + offset
    const turn = s.ground ? Math.max(-1, Math.min(1, (target - s.x - s.vx * 0.62) / 7)) : 0
    const { ground, d } = s
    s.step({ turn, throttle: drive, tuck: drive }, nearby, () => {})
    assert.ok(
      !s.fallen && Number.isFinite(s.y),
      rider + ' ' + line + ' at ' + s.d + ' ' + s.crashReason,
    )
    if (ground && !s.ground && Math.abs(s.d - gap.lip) < 1) jumps++
    if (lower && d < gap.lip + 30 && s.d >= gap.lip + 30) {
      assert.ok(s.ground && ravine(s.x, s.d) > 0.8)
      crossings++
    }
  }
  assert.equal(t.category, rider)
  assert.ok(t.complete && s.d >= finish)
  assert.equal(jumps, line === 'jumps' ? gaps.length : 0)
  assert.equal(t.cleared, jumps)
  assert.equal(t.misses, 0)
  assert.equal(crossings, line === 'chutes' ? 2 : 0)
  assert.ok(t.splits[0] > 0 && t.splits[1] > t.splits[0] && t.elapsed > t.splits[1])
  return t.elapsed
}

test('the creek banks leave the left side of the landing clear at partial tuck', () => {
  selectLevel('prism')
  try {
    race('skier', 'jumps', 0.25, -2)
  } finally {
    selectLevel('pass')
  }
})

test('every rider can race both bypasses, cross below the jumps or save time by clearing the gaps', () => {
  selectLevel('prism')
  try {
    for (const id of ['skier', 'snowboarder', 'snowmobile'] as const) {
      const fast = race(id, 'jumps')
      assert.ok(fast > 65 && fast < 90)
      assert.ok(race(id, 'jumps', 0) > fast)
      for (const line of ['east', 'west', 'chutes'] as const) assert.ok(race(id, line) > fast)
    }
  } finally {
    selectLevel('pass')
  }
  assert.equal(new Sled().trial, undefined)
})

function approach(d: number, x: number, rider: Rider = 'skier', speed = 29) {
  const s = new Sled()
  s.setRider(rider)
  s.d = d
  s.x = x
  s.y = height(x, d)
  s.v = speed
  return s
}

test('the trial starts at rest and accelerates like a mountain descent', () => {
  try {
    const pace = (level: 'prism' | 'pass', tuck: number) => {
      selectLevel(level)
      const s = new Sled()
      s.setRider('skier')
      assert.equal(s.v, 0)
      for (let i = 0; i < 5 / tick; i++) s.step({ tuck }, [], () => {})
      const speed = Math.hypot(s.v, s.vx)
      for (let i = 0; i < 2 / tick; i++) s.step({ brake: 1 }, [], () => {})
      assert.ok(s.v < 0.2)
      return speed
    }
    const coast = pace('prism', 0)
    const tuck = pace('prism', 1)
    assert.ok(tuck > coast)
    assert.ok(Math.abs(tuck - pace('pass', 1)) < 2)
    assert.ok(Math.abs(coast - pace('pass', 0)) < 2)
  } finally {
    selectLevel('pass')
  }
})

test('a lip preserves approach speed and gap credit never adds speed', () => {
  selectLevel('prism')
  try {
    for (const gap of gaps) {
      const s = approach(gap.lip - 0.1, gap.x)
      const speed = s.v
      s.step({}, [], () => {})
      assert.equal(s.ground, false)
      assert.ok(s.v <= speed && s.v > speed - 9.81 * tick)
      const beforeCredit = s.v
      s.ground = true
      s.d = gap.lip + gap.length + 14
      s.trial!.checkLanding(s, gap, () => {})
      assert.equal(s.trial!.cleared, 1)
      assert.equal(s.v, beforeCredit)
    }
  } finally {
    selectLevel('pass')
  }
})

test('timing a run leaves the shared free-roam controls and physics unchanged', () => {
  const sequence: [number, DriveCommand][] = [
    [42, { turn: 0.75, tuck: 1, throttle: 1 }],
    [52, {}],
    [90, { turn: -1, slash: 0.3 }],
    [60, { straighten: true }],
    [47, { brake: 0.7, brakeTurn: 1 }],
    [1, { jump: true }],
    [150, {}],
  ]
  try {
    for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
      // Construct with and without the timer, then sample identical terrain.
      selectLevel('pass')
      const free = new Sled()
      selectLevel('prism')
      const timed = new Sled()
      assert.ok(timed.trial && !free.trial)
      for (const s of [free, timed]) {
        s.setRider(rider)
        s.d = 40
        s.y = height(0, s.d)
        s.pitch = timed.pitch
        s.v = 23
        s.wind = 6
      }
      for (const [steps, input] of sequence) {
        for (let i = 0; i < steps; i++) {
          free.step(input, [], () => {})
          timed.step(input, [], () => {})
          for (const field of [
            'v',
            'vx',
            'vy',
            'x',
            'y',
            'd',
            'yaw',
            'edge',
            'brake',
            'ground',
          ] as const)
            assert.equal(timed[field], free[field], rider + ' ' + field)
        }
      }
      assert.ok(timed.trial.elapsed > 0)
    }
  } finally {
    selectLevel('pass')
  }
})

test('jump distance depends on entry speed and sideways takeoff carries across the ravine', () => {
  selectLevel('prism')
  try {
    const { lip, x } = gaps[0]
    const slow = approach(lip - 0.1, x, 'skier', 17)
    const fast = approach(lip - 0.1, x)
    fast.vx = 4
    for (const s of [slow, fast]) {
      s.step({}, [], () => {})
      assert.ok(!s.ground)
      for (let i = 0; i < 600 && !s.ground; i++) s.step({}, [], () => {})
      assert.ok(s.ground)
    }
    assert.equal(slow.trial!.misses, 1)
    assert.equal(slow.trial!.cleared, 0)
    assert.ok(slow.y < height(x + 22, slow.d) - 4)
    assert.ok(fast.x > x + 4 && fast.d > slow.d + 20)
    assert.equal(fast.trial!.cleared, 1)
  } finally {
    selectLevel('pass')
  }
})

test('keys and swipes point the skier the requested way at racing speed', () => {
  selectLevel('prism')
  try {
    for (const [d, direction] of [
      [70, 1],
      [155, -1],
      [1490, -1],
    ]) {
      for (const swipe of [false, true]) {
        const s = approach(d, -8.8 * direction)
        const start = s.x
        const controls = new RideControls()
        const swipes = new Swipes()
        const keys = new Set(['KeyW'])
        const input = {
          rider: 'skier' as const,
          turn: 0,
          throttle: 0,
          tuck: 0,
          brake: 0,
          brakeTurn: 0,
        }
        if (swipe) {
          swipes.press(1, 200, 400, 402, 844, 1)
          swipes.move(1, 200 + direction * 72, 400)
          swipes.release(1)
        } else {
          const key = direction > 0 ? 'KeyD' : 'KeyA'
          controls.keyDown(key)
          keys.add(key)
        }
        for (let i = 0; i < 95; i++) {
          controls.read(input, keys, 1, tick, s.v, s.vx)
          swipeRide(swipes, input, keys, s.v, false, tick)
          s.step(input, [], () => {})
        }
        // A flick runs out of pressure before a held key. Both leave
        // the skier travelling in the requested direction.
        assert.ok(direction * (s.x - start) > (swipe ? 1 : 2.5))
        assert.ok(direction * s.vx > 1)
      }
    }
  } finally {
    selectLevel('pass')
  }
})

test('a released carve carries momentum until the rider counters or points downhill', () => {
  selectLevel('prism')
  try {
    for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
      const s = approach(70, 0, rider)
      const move = (turn: number, steps: number, straighten = false) => {
        for (let i = 0; i < steps; i++) s.step({ turn, straighten }, [], () => {})
        return s.vx
      }
      assert.ok(move(0.1, 30) > 0)
      assert.ok(move(1, 45) > 4)
      assert.ok(move(0, 35) > 4)
      assert.ok(move(-1, 90) < -5)
      assert.ok(move(0, 35) < -5)
      assert.ok(Math.abs(move(0, 75, true)) < 1)
    }
  } finally {
    selectLevel('pass')
  }
})

test('a sustained traverse can leave all three routes and turn back from the ridge', () => {
  selectLevel('prism')
  try {
    for (const side of [-1, 1]) {
      const s = approach(40, 0)
      for (let i = 0; i < 7200 && side * s.x < 125; i++) s.step({ turn: side }, [], () => {})
      assert.ok(side * s.x > 120 && side * s.x < 190)
      const extent = s.x
      for (let i = 0; i < 500; i++) s.step({ turn: -side }, [], () => {})
      assert.ok(side * (extent - s.x) > 8)
    }
  } finally {
    selectLevel('pass')
  }
})

test('the two lower crossings approach from opposite sides and the wooded spine stays snow', () => {
  selectLevel('prism')
  try {
    const [first, second] = gaps.filter((g) => g.crossing)
    for (const g of [first, second]) {
      const start = chute(g, g.lip) - g.x
      const end = chute(g, g.lip + g.length) - g.x
      assert.ok(start * end < 0)
    }
    assert.ok(chute(first, first.lip) > first.x && chute(second, second.lip) < second.x)
    const ridge = gaps.find((g) => g.shape === 'spine')!
    const drop = gaps.find((g) => g.shape === 'cleft')!
    const relief = (g: (typeof gaps)[number]) =>
      height(g.x, g.lip) - height(g.x, g.lip + g.length * 0.5)
    assert.ok(relief(drop) > relief(ridge) + 10)
    assert.equal(surfaceIce(ridge.x, ridge.lip + ridge.length * 0.5, 0), 0)
  } finally {
    selectLevel('pass')
  }
})
