import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { Scene, Texture, Vector3 } from 'three/webgpu'
import { readModel } from '../scripts/readModel.ts'
import { snowMix } from '../src/snow/audio/audio.ts'
import { RideControls, swipeRide, type RideInput } from '../src/snow/input/controls.ts'
import { JumpSwipe, Swipes } from '../src/snow/input/swipes.ts'
import { baseLift } from '../src/snow/physics/grind.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { snowKits } from '../src/snow/rendering/kits.ts'
import { createRider } from '../src/snow/rider/rider.ts'
import { height } from '../src/snow/terrain/heightfield.ts'
import {
  feature,
  parkGrade,
  railHeight,
  selectLevel,
  type ParkFeature,
} from '../src/snow/terrain/park.ts'
import type { DriveCommand, Rider } from '../src/snow/types.ts'

beforeEach(() => selectLevel('park'))
afterEach(() => selectLevel('pass'))
const rail = feature(0, 1)
const box = feature(0, -1)
const riders = ['skier', 'snowboarder'] as const
const step = (s: Sled, input: DriveCommand = {}) => s.step(input, [], () => {})

function approach(f: ParkFeature, rider: Rider, speed = 14) {
  const s = new Sled()
  s.setRider(rider)
  s.x = f.x
  s.d = f.start - 12
  s.y = height(s.x, s.d)
  s.v = speed
  return s
}

function ride(f: ParkFeature, rider: Rider) {
  const s = approach(f, rider)
  for (let i = 0; i < 300 && s.grind < 4; i++) step(s)
  assert.ok(s.grind >= 4)
  return s
}

test('the packed run-ins work at speed, on both sides and across a course seam', () => {
  for (const rider of riders)
    for (const index of [0, 1, 6])
      for (const side of [-1, 1])
        for (const v of [7, 16, 26]) {
          const f = feature(index, side)
          const s = approach(f, rider, v)
          s.wind = side * 7
          s.air.switchStance = index === 1
          let distance = 0,
            entry = 0
          for (let i = 0; i < 720; i++) {
            step(s, { tuck: 1 })
            if (s.grind) {
              entry ||= s.v
              assert.ok(s.grind > distance && s.ground)
              assert.ok(Math.abs(s.y + baseLift - railHeight(f, s.d)) < 1e-8)
              assert.ok(Math.abs(s.vy + parkGrade * s.v) < 1e-8)
              assert.equal(s.edge + s.skid + s.powder + s.air.airtime, 0)
              distance = s.grind
            } else if (distance) break
          }
          assert.ok(distance > (f.end - f.start) * 0.85 && s.d >= f.end)
          assert.ok(!s.ground && !s.fallen && s.v > entry * 0.97)
          for (let i = 0; i < 90 && !s.ground; i++) step(s)
          assert.ok(s.ground && !s.fallen && Math.abs(s.rail.angle) < 0.12)
          assert.equal(s.air.switchStance, index === 1)
        }
})

test('a descending sideways landing is valid partway down a rail, rising or inverted gear is not', () => {
  function drop(gap: number, closing: number, flip = 0) {
    const s = approach(rail, 'snowboarder')
    s.d = rail.start + 11
    s.y = railHeight(rail, s.d) - baseLift + gap
    s.ground = false
    s.vy = -parkGrade * s.v - closing
    s.air.spin = Math.PI / 2
    s.air.flip = flip
    s.air.airtime = s.air.duration = 0.45
    step(s)
    return s
  }
  const clean = drop(0.033, 6)
  assert.ok(clean.grind && !clean.fallen && clean.v > 14 && clean.rail.angle > 1.4)
  assert.equal(drop(-0.02, -4).grind, 0)
  assert.equal(drop(-0.2, 3).grind, 0)
  assert.equal(drop(0.04, 6, Math.PI).crashReason, 'Missed flip')
  assert.equal(drop(0.06, 16).crashReason, 'Hard landing')
})

test('a box supports a straight 50-50 and a progressive press into a slide', () => {
  const s = ride(box, 'skier')
  const steel = ride(rail, 'skier')
  assert.ok(Math.abs(s.rail.angle) < 0.1 && Math.abs(steel.rail.angle) > 1.3)
  assert.ok(snowMix(s).rail > 0 && snowMix(s).rail < snowMix(steel).rail)
  const { edge, powder, base } = snowMix(steel)
  assert.equal(edge + powder + base, 0)
  const speed = s.v
  for (let i = 0; i < 48; i++) {
    const angle = s.rail.angle
    step(s, { slash: 1, brake: 1 })
    assert.ok(Math.abs(s.rail.angle - angle) < 0.09)
  }
  assert.ok(Math.abs(s.rail.angle) > 1.4 && s.v > speed - 1)
  assert.equal(s.wedgePressure, 0)
  s.setRider('snowmobile')
  assert.ok(!s.grind && !s.ground && !s.rail.angle)
  for (let i = 0; i < 110; i++) {
    step(s)
    assert.equal(s.grind, 0)
  }
})

test('residual steering from the approach settles and a sustained lean can still tip the rider off', () => {
  const w = new Swipes()
  const s = ride(rail, 'snowboarder')
  const keys = new Set<string>()
  w.press(1, 150, 400, 402, 780, 1)
  w.move(1, 270, 400)
  w.release(1)
  let peak = 0
  for (let i = 0; i < 54; i++) {
    const input = { rider: 'snowboarder' as const, turn: 0, brake: 0, throttle: 0, tuck: 0 }
    swipeRide(w, input, keys, s.v, false, tick, true)
    step(s, input)
    peak = Math.max(peak, s.balance)
  }
  assert.ok(peak > 0.08 && peak < 0.35 && s.grind)
  const held = ride(rail, 'skier')
  for (let i = 0; i < 150 && held.grind; i++) step(held, { turn: 1 })
  assert.ok(held.fallen && !held.grind && !held.ground && held.vx > 2)
  assert.equal(held.crashReason, 'Lost balance')
})

test('fresh directional controls spin once without tipping, including a tap between ticks', () => {
  for (const rider of riders)
    for (const f of [rail, box])
      for (const key of ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'stick']) {
        const s = ride(f, rider)
        const controls = new RideControls()
        const keys = new Set<string>()
        const input: RideInput = {
          rider,
          turn: 0,
          brake: 0,
          throttle: 0,
          tuck: 0,
          jump: false,
          jumpHeld: false,
          trick: null,
        }
        const frame = () => {
          input.trick = null
          controls.read(input, keys, 1, tick, s.v)
          controls.applyTricks(input, 0, tick, false, 0, !!s.grind)
          step(s, input)
          return input.trick
        }
        frame()
        if (key === 'stick') {
          controls.press(1, 150, 410, 402, 780, 1)
          controls.move(1, 215, 410)
        } else {
          controls.keyDown(key)
          if (key !== 'KeyA') keys.add(key)
        }
        const left = key === 'ArrowLeft' || key === 'KeyA'
        assert.equal(frame(), left ? 'left' : 'right')
        for (let i = 1; i < 111; i++) {
          assert.equal(frame(), null)
          assert.equal(input.turn, 0)
          if (i === 45) assert.ok(s.rail.spin.angle * (left ? 1 : -1) > 2)
        }
        assert.ok(!s.fallen && s.grind && !s.air.queueTime)
        assert.equal(s.rail.spin.angle, 0)
        assert.equal(s.air.switchStance, false)
      }
})

test('checking a rail spin early lands switch without reversing or snapping', () => {
  for (const rider of riders)
    for (const f of [rail, box]) {
      const s = ride(f, rider)
      let last = 0
      for (let i = 0; i < 94; i++) {
        step(s, {
          trick: i === 0 ? 'right' : i === 26 ? 'left' : null,
          spinPressure: i < 26 ? 1 : -1,
        })
        const angle = -s.rail.spin.angle + (s.air.switchStance ? Math.PI : 0)
        assert.ok(angle >= last && angle - last < 0.13)
        assert.ok(s.grind && !s.fallen)
        last = angle
      }
      assert.ok(s.air.switchStance)
      assert.equal(s.rail.spin.angle, 0)
    }
})

test('left and right spins stay planted, carry speed and preserve the starting stance', () => {
  for (const rider of riders)
    for (const f of [rail, box])
      for (const trick of ['left', 'right'] as const) {
        const s = ride(f, rider)
        const switched = trick === 'right'
        s.air.switchStance = switched
        const speed = s.v
        const sign = trick === 'left' ? 1 : -1
        let arc = 0
        for (let i = 0; i < 108; i++) {
          const distance = s.grind
          const yaw = s.rail.angle
          step(s, { trick: i === 0 ? trick : null, turn: i < 16 ? 0.4 : 0 })
          assert.ok(s.ground && s.grind > distance && !s.fallen)
          assert.ok(Math.abs(s.y + baseLift - railHeight(f, s.d)) < 1e-8)
          const delta = s.rail.angle - yaw
          const rotation = Math.atan2(Math.sin(delta), Math.cos(delta))
          assert.ok(Math.abs(rotation) < 0.13)
          arc += sign * rotation
        }
        assert.ok(Math.abs(arc - 2 * Math.PI) < 0.1)
        assert.ok(s.balance > 0 && s.v > speed * 0.95)
        assert.equal(s.air.switchStance, switched)
        assert.equal(s.air.queueTime, 0)
        assert.equal(s.rail.spin.angle, 0)
      }
})

test('a deliberate 180 or a late spin changes stance through the exit, with no last-instant snap', () => {
  for (const f of [rail, box])
    for (const [seconds, switched] of [
      [1, true],
      [0.6, true],
      [0.2, false],
    ] as const) {
      const s = ride(f, 'skier')
      while (s.grind && f.end - s.d > seconds * s.v) step(s)
      assert.ok(s.grind)
      step(s, seconds === 1 ? { switchStance: true } : { trick: 'left' })
      for (let i = 0; i < 240 && (s.grind || !s.ground); i++) step(s)
      assert.ok(!s.grind && s.ground && !s.fallen)
      assert.equal(s.air.switchStance, switched)
      assert.equal(s.air.moves.length, 0)
      assert.ok(Math.abs(s.rail.angle) < 0.12)
    }
})

test('popping during a rail spin carries the nearest stance without replaying the spin in flight', () => {
  for (const i of [12, 51, 90]) {
    const s = ride(rail, 'snowboarder')
    step(s, { trick: 'right' })
    for (let j = 1; j < i; j++) step(s)
    const before = s.rail.angle
    step(s, { jump: true, turn: 1 })
    const after = s.rail.angle + (s.air.switchStance ? Math.PI : 0)
    assert.ok(!s.grind && !s.ground && Math.cos(after - before) > 0.98)
    assert.equal(s.air.switchStance, i === 51)
    for (let j = 0; j < 130 && !s.ground; j++) step(s)
    assert.ok(s.ground && !s.grind && !s.fallen)
    assert.equal(s.air.moves.length, 0)
    assert.ok(Math.abs(s.rail.angle) < 0.01)
  }
})

test('a vertical pop can land back on steel, a diagonal swipe clears it to either side', () => {
  for (const direction of [0, -1, 1]) {
    const s = ride(rail, 'snowboarder')
    const gesture = new JumpSwipe()
    const start = { pointerId: 1, clientX: 150, clientY: 410, timeStamp: 0 }
    gesture.press(start, false)
    assert.ok(
      gesture.move(
        { ...start, clientX: 150 + 48 * direction, clientY: 340, timeStamp: 235 },
        false,
      ),
    )
    step(s, { jump: true, turn: gesture.lateral })
    assert.ok(!s.grind && s.vy + parkGrade * s.v > 2)
    for (let i = 0; i < 100 && !s.ground; i++) step(s)
    assert.ok(s.ground && !s.fallen)
    if (direction) assert.ok(!s.grind && (s.x - rail.x) * direction > 1)
    else assert.ok(s.grind && s.d > rail.start + 9)
  }
})

test('a rider below deck height brushes the side or crashes on a fast crossing', () => {
  for (const speed of [2, 8]) {
    const s = approach(box, 'skier')
    s.x += box.width / 2 + 0.25
    s.d = box.start + 8
    s.y = height(s.x, s.d)
    s.vx = -speed
    step(s)
    assert.ok(s.vx >= 0 && !s.grind)
    assert.equal(s.fallen, speed === 8)
  }
})

test('the rider spins around the rail normal without lifting the gear or snapping on switch', async () => {
  const scene = new Scene()
  const map = new Texture()
  const pose = createRider(scene, await readModel(snowKits.rider), map, map)
  const root = scene.children[0]
  const normal = new Vector3(0, 1, -parkGrade).normalize()
  for (const rider of riders)
    for (const spin of [{ trick: 'right' }, { switchStance: true }] as const) {
      const s = ride(rail, rider)
      const gear = root.children.filter((c) => c.name === (s.board ? 'Board' : 'Ski'))
      assert.equal(gear.length, s.board ? 1 : 2)
      pose(s, 0, 1, tick)
      const last = root.quaternion.clone()
      let turned = 0
      for (let i = 0; i < 108; i++) {
        step(s, i === 0 ? spin : {})
        pose(s, (i + 1) * tick, 1, tick)
        const delta = last.angleTo(root.quaternion)
        assert.ok(delta < 0.13)
        turned += delta
        last.copy(root.quaternion)
        for (const part of gear) {
          const foot = part.getWorldPosition(new Vector3())
          const up = new Vector3(0, 1, 0).transformDirection(part.matrixWorld)
          assert.ok(up.dot(normal) > 0.99999)
          assert.ok(Math.abs(foot.y - railHeight(rail, -foot.z)) < 0.01)
          if (Math.abs(Math.sin(s.rail.angle)) < 0.1)
            assert.ok(Math.abs(foot.x - rail.x) < rail.width / 2)
        }
      }
      const half = 'switchStance' in spin
      assert.ok(Math.abs(turned - Math.PI * (half ? 1 : 2)) < 0.05)
      assert.equal(s.air.switchStance, half)
    }
})

test('the real rig spots jump-ins without a hand hitch and keeps both bases flat under lean', async () => {
  const kit = await readModel(snowKits.rider)
  const scene = new Scene()
  const map = new Texture()
  const pose = createRider(scene, kit, map, map)
  const root = scene.children[0]
  const hand = root.getObjectByName('Glove')!
  const normal = new Vector3(0, 1, -parkGrade).normalize()
  for (const rider of riders)
    for (const f of [rail, box]) {
      const s = approach(f, rider, 16)
      const last = new Vector3()
      let jumped = false
      for (let i = 0; i < 350 && s.grind < 9; i++) {
        const jump: boolean = !jumped && s.d > f.start - 4
        jumped ||= jump
        step(s, { tuck: 1, jump, turn: s.grind > 5 ? 0.85 : 0 })
        pose(s, tick * i, 1, tick)
        const position = hand.getWorldPosition(new Vector3()).sub(new Vector3(s.x, s.y, -s.d))
        if (jumped) assert.ok(position.distanceTo(last) < 0.105)
        last.copy(position)
      }
      assert.ok(s.grind > 8 && s.balance > 0.04)
      const bases = root.children.filter((c) => c.name === (s.board ? 'Board' : 'Ski'))
      assert.equal(bases.length, s.board ? 1 : 2)
      for (const gear of bases) {
        const foot = gear.getWorldPosition(new Vector3())
        const up = new Vector3(0, 1, 0).transformDirection(gear.matrixWorld)
        assert.ok(up.dot(normal) > 0.99999)
        assert.ok(Math.abs(foot.y - railHeight(f, -foot.z)) < 0.01)
      }
    }
})
