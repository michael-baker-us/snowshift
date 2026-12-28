import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boomLength, islands, shore } from '../src/sea/chart.ts'
import { bands, spectrum } from '../src/sea/spectrum.ts'
import { surfaceAt, waves, choppiness, waveHeight } from '../src/sea/swell.ts'
import { Cutter, step } from '../src/sea/navigation.ts'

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

test('swell probes recover displaced wave height without overturning at full swell', () => {
  const max = 1.8
  assert.ok(waves.reduce((sum, w) => sum + w.k * w.a * choppiness * max, 0) < 1)
  for (let i = 0; i < 1200; i++) {
    const t = i * 0.03
    const p = surfaceAt(Math.sin(i * 0.2) * 200, Math.cos(i) * 300, t, max)
    assert.ok(Math.abs(waveHeight(p.x, p.z, t, max) - p.y) < 0.01)
  }
})

test('calm water has no orbital drift or slam', () => {
  const b = new Cutter()
  b.swell = b.vx = b.vy = b.vz = b.y = b.pitch = b.roll = b.throttle = b.rpm = 0
  for (let i = 0; i < 180; i++) b.advance(0, 0, [])
  assert.equal(b.distance, 0)
  assert.equal(b.y, 0)
  assert.equal(b.slam, 0)
})

test('FFT wave bands conserve slope energy across mobile and desktop grids', () => {
  for (const band of bands)
    for (const size of [128, 256]) {
      const data = spectrum(size, band)
      let variance = 0
      for (let i = 0; i < data.length; i += 4) {
        const k = Math.hypot(data[i + 2], data[i + 3])
        if (!k) continue
        const length = (2 * Math.PI) / k
        assert.ok(length > band.min - 1e-5 && length < band.max + 1e-5)
        variance += 2 * (data[i] ** 2 + data[i + 1] ** 2) * k * k
      }
      assert.ok(Math.abs(Math.sqrt(variance) - band.slope) < 1e-6)
    }
})
