import { launch } from '../src/snow/particles/spray.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { height } from '../src/snow/terrain/heightfield.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { SnowWake } from '../src/snow/surface/wake.ts'
import { RideControls } from '../src/snow/input/controls.ts'
import { snowMix } from '../src/snow/audio/audio.ts'
import { contactSound } from '../src/snow/audio/contacts.ts'
import type { Drive, Rider, Prop } from '../src/snow/types.ts'

function run(rider: Rider, turn: number, slash: number) {
  const s = new Sled()
  const wake = new SnowWake()
  s.setRider(rider)
  s.v = 18
  for (let i = 0; i < 65; i++) {
    s.step({ turn, slash: i < 15 ? 0 : slash, tuck: 1 }, [], () => {})
    wake.stamp(s)
  }
  return s
}

test('a slash changes the exit heading and scrubs speed without applying the brake', () => {
  for (const rider of ['snowboarder', 'skier', 'snowmobile'] as const) {
    for (const side of [-1, 1]) {
      const base = run(rider, side, 0)
      const cut = run(rider, side, 1)
      const speed = Math.hypot(cut.v, cut.vx)
      const entry = Math.hypot(base.v, base.vx)
      assert.ok(speed < entry && speed > entry * 0.75)
      const heading = Math.atan2(cut.vx, cut.v)
      assert.ok((heading - Math.atan2(base.vx, base.v)) * side > 0.065)
      assert.ok(cut.skid > base.skid)
      assert.equal(cut.brake, 0)
      for (let i = 0; i < 35; i++) cut.step({}, [], () => {})
      assert.ok(cut.slash < 0.01)
      assert.ok(Math.abs(Math.atan2(cut.vx, cut.v) - heading) < 0.12)
    }
  }
})

test('shift and a hooked stick can slide without braking, a pulling diagonal can still brake', () => {
  const c = new RideControls()
  const input: Drive & { rider: Rider } = {
    turn: 0,
    brake: 0,
    tuck: 0,
    throttle: 0,
    jump: false,
    jumpHeld: false,
    trick: null,
    rider: 'snowboarder',
  }
  const read = (...keys: string[]) => c.read(input, new Set(keys), 1, tick, 15)
  read('ShiftRight', 'KeyD', 'KeyW')
  assert.equal(input.slash, 1)
  assert.equal(input.tuck, 1)
  assert.ok(input.grab)
  c.press(1, 140, 390, 402, 850, 1)
  c.move(1, 215, 391)
  c.move(1, 214, 446)
  read()
  assert.equal(input.brake, 0)
  assert.equal(input.slash, 1)
  c.release(1)
  c.press(2, 140, 390, 402, 850, 1)
  c.move(2, 214, 446)
  read()
  assert.ok(input.brake > 0)
  assert.equal(input.slash, 0)
})

test('natural mountain jumps allow grabs and automatically open for touchdown', () => {
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
    const s = new Sled()
    s.setRider(rider)
    s.v = 14
    s.step({ jump: true }, [], () => {})
    let peak = 0
    for (let i = 0; i < 230 && !s.ground; i++) {
      s.step({ grab: true }, [], () => {})
      peak = Math.max(peak, s.grab)
    }
    assert.ok(s.ground && !s.fallen)
    assert.ok(s.motor ? peak === 0 : peak > 0.8)
    assert.ok(s.grab < 0.12)
  }
})

test('a faster fall hits the snow harder, then settles and recovers without a jump', () => {
  function fall(speed: number, side: number) {
    const s = new Sled()
    s.setRider('snowboarder')
    s.v = 10
    s.crash('Caught edge', side, speed)
    const strikes: number[] = []
    for (let i = 0; i < 80; i++)
      s.step({ turn: 1, grab: true }, [], (_, force, kind) => {
        if (kind === 'tumble') strikes.push(force)
      })
    assert.equal(strikes.length, 1)
    assert.ok(s.tumble.twist * side > 0 && s.canRise)
    assert.ok(s.steer === 0 && s.grab === 0 && s.d > 0)
    assert.ok(s.coating[side > 0 ? 0 : 1] > 0)
    s.step({ jump: true }, [], () => {})
    for (let i = 0; i < 70; i++) s.step({}, [], () => {})
    assert.ok(!s.fallen && s.fall === 0 && s.ground)
    return strikes[0]
  }
  assert.ok(fall(20, 1) > fall(9, -1))
})

test('the snow mix separates speed, lateral slip, surface and airborne wind', () => {
  const s = run('snowboarder', 0, 0)
  const glide = snowMix(s)
  s.edge = 1
  s.slash = 1
  for (const blade of s.runners) blade.slip = -8
  const cut = snowMix(s)
  assert.ok(cut.edge > glide.edge * 2 && cut.pan < 0)
  s.powder = 1
  const soft = snowMix(s)
  assert.ok(soft.edge < cut.edge && soft.powder > cut.powder)
  s.ground = false
  const air = snowMix(s)
  assert.equal(air.edge + air.base + air.powder + air.belt + air.rail, 0)
  assert.equal(air.rush, glide.rush)
  const tree: Prop = { type: 'Spruce', scale: 1, x: 0, d: 0, y: 0, yaw: 0 }
  assert.equal(contactSound(tree, 'brush'), 'needles')
  assert.equal(contactSound(tree), 'timber')
  assert.equal(contactSound({ ...tree, type: 'Rock' }), 'rock')
  assert.equal(contactSound(null, 'tumble'), 'body')
  assert.equal(contactSound(null), 'snow')
})

test('a sliding snowmobile on Cinder ice unloads the steering skis', () => {
  selectLevel('cinder')
  try {
    const s = new Sled()
    s.setRider('snowmobile')
    s.d = 68
    s.x = 0
    s.y = height(s.x, s.d)
    s.vx = 14
    s.v = 9
    s.edge = -0.7
    s.crash('Rock', -1)
    for (let i = 0; i < 76; i++) {
      s.step({ throttle: 1, turn: -1 }, [], () => {})
      assert.ok(Math.abs(s.edge) <= 0.7)
    }
    assert.ok(s.canRise && Math.abs(s.edge) < 0.01)
  } finally {
    selectLevel('pass')
  }
})

test('a carve over blue ice carries farther, scrapes brighter and throws less snow', () => {
  selectLevel('cinder')
  function cut(d: number) {
    const s = new Sled()
    s.setRider('snowboarder')
    s.v = 17
    s.d = d
    s.y = height(s.x, s.d)
    for (let i = 0; i < 16; i++) s.step({ turn: 1, brake: 0.5 }, [], () => {})
    return s
  }
  try {
    const ice = cut(68),
      packed = cut(40)
    assert.ok(ice.ice > 0.9 && packed.ice === 0)
    assert.ok(ice.vx > 0 && ice.vx < packed.vx * 0.85)
    assert.ok(ice.v > packed.v && ice.drag < packed.drag * 0.8)
    assert.ok(snowMix(ice).edge > snowMix(packed).edge)
    assert.ok(snowMix(ice).powder < snowMix(packed).powder * 0.2)
    assert.ok(launch(ice, ice.runners[1]).flux < launch(packed, packed.runners[1]).flux * 0.2)
  } finally {
    selectLevel('pass')
  }
})

test('fast near passes are sided but never push a rider or trigger an impact', () => {
  selectLevel('pass')
  const run = (speed: number, side: number) => {
    const s = new Sled()
    s.setRider('skier')
    s.v = speed
    const x = side * 2
    const rock: Prop = { type: 'Rock', x, d: 0, y: height(x, 0), scale: 1, yaw: 0 }
    s.step({}, side ? [rock] : [], () => assert.fail('should clear the rock'))
    return s
  }
  const plain = run(22, 0)
  for (const side of [-1, 1]) {
    const close = run(22, side)
    assert.ok(close.passBy * side > 0.75)
    assert.equal(close.v, plain.v)
    assert.equal(close.vx, plain.vx)
    assert.equal(run(5, side).passBy, 0)
    close.step({}, [], () => {})
    assert.equal(close.passBy, 0)
  }
})

test('a quick reversal unloads the old edge before carving back, even at high sensitivity', () => {
  for (const rider of ['skier', 'snowboarder'] as const) {
    const s = run(rider, 1, 0)
    const before = s.vx
    for (let i = 0; i < 36; i++) {
      const last = s.steer
      s.step({ turn: -1, turnResponse: 1.6 }, [], () => {})
      assert.ok(Math.abs(s.steer - last) < 14 * tick)
      if (i === 5) assert.ok(s.steer > 0 && s.edge > 0.35)
      if (i === 11) assert.ok(s.steer < 0 && Math.abs(s.edge) < 0.4)
    }
    assert.ok(s.edge < -0.7 && s.vx < before - 1)
  }
})

test('early recovery returns control in a crouch before the rider stands', () => {
  for (const rider of ['skier', 'snowboarder'] as const) {
    const s = new Sled()
    s.setRider(rider)
    s.v = 15
    s.crash('Tree', -1)
    for (let i = 0; i < 75; i++) s.step({}, [], () => {})
    assert.ok(s.canRise && s.fall === 1)
    s.step({ jump: true }, [], () => {})
    for (let i = 0; i < 35; i++) s.step({}, [], () => {})
    assert.ok(s.fallen && s.fall > 0.4 && s.fall < 0.65 && s.tumble.crouch > 0.6)
    for (let i = 0; i < 46; i++) s.step({ turn: 1 }, [], () => {})
    assert.ok(!s.fallen && s.ground && s.tumble.crouch > 0.85 && s.steer > 0.4)
    for (let i = 0; i < 60; i++) s.step({}, [], () => {})
    assert.equal(s.tumble.crouch, 0)
  }
})
