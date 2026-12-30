import { openWind } from '../src/snow/atmosphere/wind.ts'
import { RideControls, swipeTricks } from '../src/snow/input/controls.ts'
import type { Drive, Rider } from '../src/snow/types.ts'
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { section } from '../src/snow/terrain/course.ts'
import { height, center } from '../src/snow/terrain/heightfield.ts'
import {
  feature,
  jumps,
  pastLip,
  parkCycle,
  parkLength,
  selectLevel,
} from '../src/snow/terrain/park.ts'
import { Swipes } from '../src/snow/input/swipes.ts'

afterEach(() => selectLevel('pass'))
const step = (s: Sled, input: Partial<Drive> = {}) => s.step(input, [], () => {})

test('switching to the park rebuilds the terrain with open landing lanes', () => {
  const original = section(0)
  const start = height(0, 30)
  selectLevel('park')
  assert.notEqual(height(0, 30), start)
  assert.equal(center(120), 0)
  for (let i = 0; i < parkCycle / parkLength; i++) {
    assert.ok(section(i).every((p) => Math.abs(p.x) > 14))
  }
  for (const jump of jumps) {
    const d = jump.lip
    assert.ok(Math.abs(height(0, d) + 0.315 * d - jump.rise) < 1e-6)
    assert.ok(height(0, d) > height(0, d - 1))
    assert.ok(height(0, d) > height(0, d + 1))
  }
  selectLevel('pass')
  assert.deepEqual(section(0), original)
  assert.equal(height(0, 30), start)
})

test('each ride clears all five lips and lands between them, coasting or under power', () => {
  selectLevel('park')
  for (const rider of ['snowmobile', 'skier', 'snowboarder'] as const)
    for (const power of [0, 1]) {
      const s = new Sled()
      s.setRider(rider)
      const launches = [],
        flights = []
      for (let i = 0; i < 30 / tick && s.d < parkCycle + 14; i++) {
        const previous = s.ground,
          time = s.air.airtime
        step(s, { tuck: power, throttle: power })
        assert.ok(s.y >= height(s.x, s.d) - 1e-6)
        if (previous && !s.ground) launches.push(Math.round(s.d))
        if (!previous && s.ground) flights.push(time)
      }
      assert.deepEqual(
        launches,
        jumps.map((j) => j.lip),
      )
      assert.equal(flights.length, 5)
      assert.ok(flights.every((t) => t > 1))
    }
})

test('one deliberate jump per press and no second jump in the air on either course', () => {
  for (const level of ['pass', 'park'] as const) {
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

function takeoff(rider: Rider = 'snowboarder', speed = 16) {
  selectLevel('park')
  const s = new Sled()
  s.setRider(rider)
  s.d = 28
  s.v = speed
  s.y = height(0, s.d)
  for (let i = 0; i < 120 && s.ground; i++) step(s)
  assert.ok(!s.ground)
  return s
}

function fly(s: Sled, inputs: (i: number) => Partial<Drive> = () => ({})) {
  const record = []
  for (let i = 0; i < 400 && !s.ground; i++) {
    record.push({
      angle: s.air.flip,
      spin: s.air.spin,
      tuck: s.air.tuck,
      height: s.y - height(s.x, s.d),
    })
    step(s, inputs(i))
  }
  assert.ok(s.ground)
  return record
}

test('a quick flick nudges the rider without buying a complete spin or flip', () => {
  const swipes = new Swipes()
  for (const [x, y, name, axis, sign] of [
    [40, 7, 'right', 'spin', -1],
    [-40, 7, 'left', 'spin', 1],
    [3, 42, 'back', 'flip', 1],
    [0, -42, 'front', 'flip', -1],
  ] as const) {
    const s = takeoff()
    swipes.press(1, 0, 0, 402, 780, 1)
    assert.equal(swipes.move(1, 4, 5, true), undefined)
    const direction = swipes.move(1, x, y, true)
    assert.ok(direction && direction !== 'center')
    const trick = swipeTricks[direction]
    swipes.release(1)
    assert.equal(trick, name)
    step(s, { trick })
    for (let i = 0; i < 65; i++) step(s)
    assert.ok(s.air[axis] * sign > 0.15 && s.air[axis] * sign < 0.42)
    assert.equal(s.air.label, '')
    fly(s)
    assert.ok(!s.fallen && Math.abs(s.air[axis]) < 0.42)
    assert.doesNotMatch(s.air.label, /Landed|180|360|flip/)
    assert.equal(s.air.jumping, false)
  }
})

test('release after a crouch gives more lift and the heavier sled hops lower', () => {
  function hop(rider: Rider, frames: number) {
    selectLevel('park')
    const s = new Sled()
    s.setRider(rider)
    for (let i = 0; i < frames; i++) step(s, { jumpHeld: true })
    assert.ok(s.ground)
    step(s, { jump: true, trick: 'back' })
    const record = fly(s)
    assert.ok(record.every((f) => f.angle === 0))
    assert.doesNotMatch(s.air.label, /Backflip/)
    return Math.max(...record.map((f) => f.height))
  }
  const low = hop('snowboarder', 0)
  assert.ok(low < 0.35 && low > 0.16)
  assert.ok(hop('snowboarder', 60) > low * 1.6)
  assert.ok(hop('skier', 60) > hop('snowmobile', 60))
})

test('nothing can give extra lift after takeoff, even in the first tenth of a second', () => {
  const reference = takeoff()
  const launch = takeoff()
  const plain = fly(reference)
  const trick = fly(launch, (i) => ({ jump: i % 4 === 0, trick: i === 2 ? 'back' : null }))
  assert.deepEqual(
    trick.map((f) => f.height),
    plain.map((f) => f.height),
  )
  assert.equal(launch.d, reference.d)
  const slow = fly(takeoff('snowboarder', 12))
  assert.ok(slow.length < plain.length)
})

test('spin and flip overlap on a big jump, accelerating in tuck and slowing on extension', () => {
  const s = takeoff()
  const frames = fly(s, (i) => ({
    trick: i === 2 ? 'back' : i === 24 ? 'left' : null,
    flipPressure: i >= 2 && i < 110 ? -1 : 0,
    spinPressure: i >= 24 && i < 116 ? -1 : 0,
  }))
  const rate = (f: number) => {
    const i = Math.floor(frames.length * f)
    return (frames[i + 1].angle - frames[i].angle) / tick
  }
  const peak = frames[Math.floor(frames.length * 0.5)]
  assert.ok(peak.angle > 2 && peak.spin > 2 && peak.tuck > 0.95)
  assert.ok(rate(0.5) > 2 * rate(0.05) && rate(0.5) > 2 * rate(0.95))
  assert.ok(frames.every((f, i) => !i || f.spin >= frames[i - 1].spin))
  assert.equal(s.air.label, 'Landed · Backflip + Left 360')
})

test('near the snow a late push shifts the feet, braking midsomersault can leave the rider inverted', () => {
  const late = takeoff()
  const safe = takeoff()
  const under = takeoff()
  let shift = 0
  fly(late, (i) => {
    shift = Math.max(shift, late.air.shift)
    return { trick: i === 168 ? 'left' : null, spinPressure: i >= 168 ? -1 : 0 }
  })
  assert.ok(shift > 0.5 && shift < 0.8)
  assert.equal(late.air.label, 'Shifty')
  for (const s of [safe, under])
    fly(s, (i) => ({
      trick: i === 2 ? 'back' : null,
      flipPressure: i < 110 ? -1 : 0,
      brake: s === under && i > 14 ? 1 : 0,
    }))
  assert.equal(safe.air.label, 'Landed · Backflip')
  assert.equal(under.crashReason, 'Missed flip')
  assert.ok(under.v < safe.v && Math.abs(under.air.flip) > 0.1)
})

test('a release just before the lip waits for snow contact at the edge and bypass lanes still hop', () => {
  selectLevel('park')
  const run = (x: number, charge: boolean) => {
    const s = new Sled()
    s.setRider('skier')
    s.x = x
    s.v = 12
    s.d = 24
    s.y = height(s.x, s.d)
    let released = false
    for (let i = 0; i < 120 && s.ground; i++) {
      const jump: boolean = charge && !released && s.d >= 28.9
      step(s, { jumpHeld: charge && !released && !jump, jump, trick: jump ? 'right' : null })
      released ||= jump
    }
    assert.ok(!s.ground)
    return s
  }
  const pop = run(0, true),
    natural = run(0, false)
  assert.ok(pop.d >= 30 && pop.d < 30.15)
  assert.ok(pop.vy > natural.vy + 0.5)
  assert.ok(run(10, true).d < 29.5)
  fly(pop)
  assert.equal(pop.air.label, 'Shifty')
})

test('a late directional push can still land a rotation without braking or yawing across the slope', () => {
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
    for (const [key, expected] of [
      ['KeyD', 'Right 360'],
      ['ArrowDown', 'Backflip'],
    ] as const) {
      const controls = new RideControls()
      const keys = new Set<string>()
      const s = takeoff(rider, 16)
      const input: Drive & { rider: Rider } = {
        rider,
        turn: 0,
        tuck: 0,
        throttle: 0,
        brake: 0,
        jump: false,
        jumpHeld: false,
        trick: null,
      }
      fly(s, (i) => {
        if (i === 42) {
          keys.add(key)
          controls.keyDown(key)
        }
        const hold = key === 'KeyD' ? 89 : 103
        if (i === 42 + Math.round(hold * (s.motor ? 1.48 : 1))) keys.clear()
        input.trick = null
        controls.read(input, keys, 1)
        controls.applyTricks(input, s.air.airtime, tick, false)
        return input
      })
      assert.equal(s.air.label, 'Landed · ' + expected, rider + ' ' + key)
    }
  }
})

test('a held half turn changes stance on contact, and the next half turn restores it', () => {
  for (const rider of ['snowboarder', 'skier'] as const) {
    const s = takeoff(rider)
    for (const expected of [true, false]) {
      fly(s, (i) => {
        assert.equal(s.air.switchStance, !expected)
        return { trick: i === 2 ? 'left' : null, spinPressure: i < 54 ? -1 : 0 }
      })
      assert.equal(s.air.label, 'Landed · Left 180')
      assert.equal(s.air.switchStance, expected)
      if (expected) for (let i = 0; i < 800 && s.ground; i++) step(s, { tuck: 1 })
    }
  }
})

test('a stance shortcut still allows a deliberate 180 from either stance', () => {
  for (const rider of ['skier', 'snowboarder'] as const) {
    for (const switched of [false, true]) {
      const s = takeoff(rider)
      s.air.switchStance = switched
      fly(s, (i) => {
        assert.equal(s.air.switchStance, switched)
        return { switchStance: i === 65 }
      })
      assert.equal(s.air.switchStance, !switched)
      assert.match(s.air.label, /^Landed · (Left|Right) 180$/)
      assert.ok(Math.abs(s.air.spin) < 0.1 && !s.revert.active)
    }
  }
})

test('a counter-input arrests momentum before turning back, with no cut to a target angle', () => {
  for (const sign of [-1, 1]) {
    const s = takeoff('skier')
    const frames = fly(s, (i) => ({
      trick: i === 2 ? (sign === 1 ? 'left' : 'right') : null,
      spinPressure: i < 60 ? -sign : sign,
    }))
    const rate = (i: number) => (sign * (frames[i + 1].spin - frames[i].spin)) / tick
    assert.ok(rate(60) > 6 && rate(80) < 0)
    for (let i = 1; i + 1 < frames.length; ++i) {
      assert.ok(Math.abs(rate(i)) < 9)
      assert.ok(Math.abs(rate(i) - rate(i - 1)) < 0.55)
    }
    assert.ok(sign * frames.at(-1)!.spin < 0)
  }
})

test('releasing in the middle of a big jump lets the boots coast and stay where they stopped', () => {
  const s = takeoff('snowboarder', 19)
  const frames = fly(s, (i) => ({
    trick: i === 2 ? 'left' : null,
    spinPressure: i < 27 ? -1 : 0,
  }))
  const last = frames.at(-1)!.spin
  assert.ok(last > 1 && last < 1.5 && frames[27].spin < last - 0.4)
  assert.ok(Math.abs(frames[140].spin - last) < 0.002)
  assert.equal(s.crashReason, 'Caught edge')
})

test('duration of pressure determines how far a rider actually turns', () => {
  let last = 0
  for (const [hold, angle] of [
    [0, 0],
    [52, 180],
    [96, 360],
    [140, 540],
    [190, 720],
  ]) {
    const s = takeoff()
    const frames = fly(s, (i) => ({
      trick: i === 2 ? 'right' : null,
      spinPressure: i >= 2 && i < hold + 2 ? 1 : 0,
    }))
    const degrees = (-frames.at(-1)!.spin * 180) / Math.PI
    assert.ok(degrees > last && Math.abs(degrees - angle) < 27)
    assert.equal(s.air.label, angle ? 'Landed · Right ' + angle : 'Shifty')
    assert.equal(s.air.switchStance, angle % 360 === 180)
    last = degrees
  }
})

test('the brake opens the tuck and slows a spin without extending the flight', () => {
  const run = (brake: number) =>
    fly(takeoff('skier'), (i) => ({
      trick: i === 3 ? 'right' : null,
      spinPressure: 1,
      brake: i > 16 ? brake : 0,
    }))
  const full = run(0),
    opened = run(1)
  assert.equal(opened.length, full.length)
  assert.ok(opened[100].tuck < full[100].tuck)
  assert.ok(Math.abs(opened[120].spin) < 0.7 * Math.abs(full[120].spin))
})

test('an explicit switch keeps the flip intact and ignores impossible last-second corrections', () => {
  const s = takeoff()
  fly(s, (i) => ({
    trick: i === 2 ? 'back' : null,
    flipPressure: i < 110 ? -1 : 0,
    switchStance: i === 47 || i === 205,
  }))
  assert.equal(s.air.label, 'Landed · Backflip + Left 180')
  assert.ok(s.air.switchStance)
  const motor = takeoff('snowmobile')
  fly(motor, (i) => ({ switchStance: i === 5 }))
  assert.ok(!motor.air.spinMove && !motor.air.switchStance)
})

test('a sustained flip can go round twice, but letting go inverted causes a real crash', () => {
  const perform = (frames: number) => {
    const s = takeoff('snowboarder', 19)
    fly(s, (i) => ({ trick: i === 2 ? 'back' : null, flipPressure: i < frames ? -1 : 0 }))
    return s
  }
  assert.equal(perform(213).air.label, 'Landed · Double Backflip')
  const crash = perform(60)
  assert.ok(crash.fallen)
  const d = crash.d
  for (let i = 0; i < 180; i++) step(crash, { jumpHeld: true, turn: 1, throttle: 1, tuck: 1 })
  assert.ok(crash.fallen && crash.d > d && crash.ground && crash.air.preload === 0)
  for (let i = 0; i < 60; i++) step(crash)
  assert.ok(!crash.fallen && crash.ground)
})

test('a sideways collision with the safety net catches a fast traverse', () => {
  selectLevel('park')
  const s = new Sled()
  Object.assign(s, { x: 12.88, y: height(12.88, 0), vx: 10, v: 10 })
  step(s, { turn: 1 })
  assert.equal(s.crashReason, 'Safety net')
  assert.ok(s.fallen && s.vx < 0 && s.x < 13.6)
})

test('an early hold makes a 180 on a short jump, a late push only shifts the legs', () => {
  for (const rider of ['snowboarder', 'skier'] as const) {
    for (const cue of [3, 20]) {
      const s = new Sled()
      s.setRider(rider)
      s.v = 14
      step(s, { jump: true })
      fly(s, (i) => ({
        trick: i === cue ? 'left' : null,
        spinPressure: i >= cue && i < 56 ? -1 : 0,
      }))
      assert.equal(s.air.label, cue === 3 ? 'Landed · Left 180' : 'Shifty')
      assert.equal(s.air.switchStance, cue === 3)
      assert.ok(s.v > 12 && !s.fallen)
    }
  }
})

test('only sustained grabs count, with the takeoff hand locked through the spin', () => {
  for (const [rider, trick, grab] of [
    ['snowboarder', 'left', 'Melon'],
    ['snowboarder', 'right', 'Indy'],
    ['skier', 'right', 'Safety'],
  ] as const) {
    const s = takeoff(rider)
    fly(s, (i) => ({
      trick: i === 1 ? trick : null,
      grab: true,
      spinPressure: i < 97 ? (trick === 'left' ? -1 : 1) : 0,
    }))
    assert.equal(s.grab, 0)
    assert.equal(s.heldGrab, grab)
    assert.equal(
      s.air.label,
      'Landed · ' + (trick === 'left' ? 'Left' : 'Right') + ' 360 + ' + grab,
    )
    const tap = takeoff(rider)
    fly(tap, (i) => ({ grab: i < 27 }))
    assert.equal(tap.heldGrab, '')
    assert.ok(!tap.air.label.includes(grab))
  }
})

test('straight runs clear the big tables and carry through the next lap, even with a charged lip', () => {
  selectLevel('park')
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const)
    for (const charge of [false, true]) {
      const s = new Sled()
      s.setRider(rider)
      const landings = []
      let launch = 0,
        speed = 0,
        gap = 0
      for (let i = 0; i < 55 / tick && s.d < 2 * parkCycle; i++) {
        const grounded = s.ground
        step(s, { tuck: 1, throttle: 1, jumpHeld: charge && grounded && pastLip(s.d) < 0 })
        assert.ok(!s.fallen, rider + ' ' + s.d)
        if (grounded && !s.ground) {
          launch = s.d
          speed = s.v
          gap = 0
        }
        if (!s.ground) gap = Math.max(gap, s.y - height(s.x, s.d))
        if (!grounded && s.ground) {
          const j = jumps[landings.length % jumps.length]
          const expected = j.lip + Math.floor(landings.length / jumps.length) * parkCycle
          assert.ok(Math.abs(launch - expected) < 0.3)
          assert.ok(s.d > expected + j.table && s.d < expected + j.table + j.landing)
          assert.ok(Math.abs(s.air.distance - (s.d - launch)) < 0.01)
          if (j.name === 'BIG AIR') {
            assert.ok(speed > 17.5)
            assert.ok(gap > 9.4)
            assert.ok(s.air.flightTime > 2.7 && s.air.distance > 48)
          }
          landings.push(s.d)
        }
      }
      assert.equal(landings.length, jumps.length * 2)
    }
})

test('a crosswind can move a rider without funnelling the main line into the split', () => {
  selectLevel('park')
  for (const side of [-1, 1]) {
    const s = new Sled()
    s.setRider('snowboarder')
    const lips = []
    for (let i = 0; i < 30 / tick && s.d < parkCycle; i++) {
      const grounded = s.ground
      s.wind = side * openWind(s.x, s.d, i * tick, 'variable')
      step(s, { tuck: 1 })
      if (grounded && !s.ground) lips.push(Math.round(s.d))
    }
    assert.deepEqual(
      lips,
      jumps.map((j) => j.lip),
    )
    assert.ok(side * s.x > 0.5 && side * s.x < 4)
  }
})

test('a late cue can still start a spin on big air and an overshoot can miss the landing', () => {
  selectLevel('park')
  const j = jumps.at(-1)!
  for (const speed of [19, 27]) {
    const s = new Sled()
    s.setRider('snowboarder')
    s.v = speed
    s.d = j.lip - 0.25
    s.y = height(0, s.d)
    while (s.ground && s.d < j.lip + 0.5) step(s)
    assert.ok(!s.ground)
    for (let i = 0; !s.ground && i < 600; i++)
      step(s, { trick: i === 66 ? 'right' : null, spinPressure: i < 156 ? 1 : 0 })
    assert.ok(s.ground)
    if (speed === 19) assert.equal(s.air.label, 'Landed · Right 360')
    else assert.equal(s.crashReason, 'Hard landing')
  }
})

test('starting a rotation builds speed and accelerating again after release stays smooth', () => {
  for (const rider of ['skier', 'snowboarder'] as const) {
    const s = takeoff(rider, 17)
    const frames = fly(s, (i) => ({
      trick: i === 2 || i === 26 ? 'back' : null,
      flipPressure: i < 16 || i >= 26 ? -1 : 0,
    }))
    const rate = (i: number) => (frames[i + 1].angle - frames[i].angle) / tick
    assert.ok(rate(2) > 0 && rate(2) < 0.5 * rate(12))
    assert.ok(rate(26) > rate(25) && rate(26) < rate(25) * 1.25)
    assert.ok(rate(46) > rate(26) * 1.5)
    assert.ok(rate(26) < rate(15))
  }
})

test('rail and box slides release at the end and overbalancing causes a fall', () => {
  selectLevel('park')
  for (const side of [-1, 1]) {
    const f = feature(0, side)
    for (const balance of [true, false]) {
      const s = new Sled()
      s.setRider('snowboarder')
      s.x = f.x
      s.d = f.start - 6
      s.y = height(s.x, s.d)
      s.v = 10
      let engaged = false
      for (let i = 0; i < 480; i++) {
        s.step({ turn: s.grind ? (balance ? -s.balance * 1.5 : 1) : 0 }, [], () => {})
        if (s.grind) engaged = true
        if (engaged && !s.grind) break
        if (s.crashReason) break
      }
      assert.ok(engaged)
      if (balance) {
        assert.ok(s.d >= f.end && !s.grind && !s.fallen)
      } else assert.equal(s.crashReason, 'Lost balance')
    }
  }
})
