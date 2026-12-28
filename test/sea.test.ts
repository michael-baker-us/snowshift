import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boomLength, islands, shore } from '../src/sea/chart.ts'
import { Cutter, step, waveHeight } from '../src/sea/navigation.ts'

test('long swells lift the hull and a cross sea rolls it without destabilizing it', () => {
  const boat = new Cutter()
  let low = 0,
    high = 0,
    roll = 0,
    pitch = 0
  for (let i = 0; i < 90 / step; i++) {
    boat.advance(Math.sin(i * step * 0.6), 1.8, [])
    const sea = waveHeight(boat.x, boat.z, boat.time, boat.swell)
    assert.ok(Math.abs(boat.y - sea) < 4.8)
    low = Math.min(low, boat.y)
    high = Math.max(high, boat.y)
    roll = Math.max(roll, Math.abs(boat.roll))
    pitch = Math.max(pitch, Math.abs(boat.pitch))
  }
  assert.ok(high - low > 3)
  assert.ok(roll > 0.15 && roll < 1)
  assert.ok(pitch > 0.14 && pitch < 0.88)
})

test('helm changes heading, retains inertia on release, and can complete a free turn', () => {
  const boat = new Cutter()
  boat.throttle = 1
  for (let i = 0; i < 6 / step; i++) boat.advance(1, 0.35, [])
  assert.ok(boat.heading > 0.6 && boat.x > 3)
  const heading = boat.heading
  for (let i = 0; i < 0.5 / step; i++) boat.advance(0, 0.35, [])
  assert.ok(boat.heading > heading && boat.rudder < 0.2)
  for (let i = 0; i < 30 / step; i++) boat.advance(1, 0.35, [])
  assert.ok(boat.heading > Math.PI * 2)
  assert.ok(boat.distance > Math.hypot(boat.x, boat.z))
})

test('neutral coasts and astern thrust takes time to reverse the hull', () => {
  const boat = new Cutter()
  boat.throttle = 0
  for (let i = 0; i < 1 / step; i++) boat.advance(0, 0, [])
  assert.ok(boat.speed > 0)
  boat.throttle = -0.5
  for (let i = 0; i < 11 / step; i++) boat.advance(0, 0, [])
  assert.ok(boat.speed < -2 && boat.z > 0)
})

test('bow contact arrests the approach and the cutter can back clear', () => {
  const p = { x: 0, z: -22, radius: 9, high: 12, seed: 0 }
  const b = new Cutter()
  b.throttle = 1
  let hit = false
  for (let i = 0; i < 4 / step; i++) {
    b.advance(0, 0, [p])
    hit ||= b.hit > 0
    assert.ok(b.z - 8 > p.z + shore(p, Math.PI / 2))
  }
  assert.ok(hit)
  const z = b.z
  b.throttle = -0.5
  for (let i = 0; i < 6 / step; i++) b.advance(0, 0, [p])
  assert.ok(b.z > z + 4)
})

test('the camera boom shortens before hitting the headland and clears when facing away', () => {
  const p = islands[0]
  const z = p.z - p.radius - 14
  assert.ok(boomLength(p.x, z, 0, 40, [p]) < 20)
  assert.equal(boomLength(p.x, z, Math.PI, 40, [p]), 40)
})
