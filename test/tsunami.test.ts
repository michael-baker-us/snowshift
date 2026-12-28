import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Cutter, step } from '../src/sea/navigation.ts'
import { DebrisField, hazardCapacity } from '../src/sea/hazards.ts'
import { faceHeight, grade } from '../src/sea/ride.ts'

test('the slope keeps dropping past the visible water and riders can cross each fold', () => {
  assert.ok(grade({ x: 0, z: 0, time: 0 }) < 0.4)
  for (const z of [-100, -2000, -50000]) {
    for (const x of [-5000, 0, 5000]) {
      const b = { x, z, time: 5 }
      assert.equal(faceHeight(x, z, b), 0)
      assert.ok(grade(b) > 0.39)
      const derivative = (faceHeight(x, z + 0.01, b) - faceHeight(x, z - 0.01, b)) / 0.02
      assert.ok(Math.abs(grade(b) - derivative) < 1e-6)
      for (const distance of [1000, 3000, 10000]) {
        assert.ok(faceHeight(x, z - distance, b) < -distance)
      }
      const moved = { ...b, z: z - 100 }
      // The height difference between two world points is independent of the camera.
      const difference = (boat: typeof b) => faceHeight(x, z - 140, boat) - faceHeight(x, z - 40, boat)
      assert.ok(Math.abs(difference(b) - difference(moved)) < 0.00001)
    }
  }
})

test('the cutter tips over the crest in neutral and keeps descending for kilometres', () => {
  const b = new Cutter(true)
  b.throttle = 0
  for (let i = 0; i < 120 / step; i++) {
    const previous = b.descent
    b.advance(0, 0.49)
    assert.ok(b.descent > previous)
    if (b.time > 6) assert.ok(b.pitch < -0.38)
    assert.ok(Math.abs(b.y - faceHeight(b.x, b.z, b)) < 3)
  }
  assert.ok(b.speed > 25 && b.descent > 3000)
  assert.equal(b.x, 0)
  assert.equal(b.hit, 0)
})
test('the helm carves both ways, retains momentum and straightens on release', () => {
  for (const side of [-1, 1]) {
    const b = new Cutter(true)
    for (let i = 0; i < 7 / step; i++) b.advance(side, 0.49)
    const x = b.x
    assert.ok(side * x > 50)
    b.advance(0, 0.49)
    assert.ok(side * (b.x - x) > 0)
    for (let i = 0; i < 4 / step; i++) b.advance(0, 0.49)
    assert.ok(Math.abs(b.heading) < 0.01 && Math.abs(b.vx) < 1)
    assert.ok(b.z < -100)
  }
})
test('power changes the downhill speed and a hard turn in heavy seas remains stable', () => {
  const fast = new Cutter(true),
    slow = new Cutter(true)
  fast.throttle = 1
  slow.throttle = -0.5
  for (let i = 0; i < 45 / step; i++) {
    const steer = Math.sin(i * step * 0.95)
    for (const b of [fast, slow]) {
      b.advance(steer, 1.8)
      assert.ok(b.vz < 0 && Math.abs(b.pitch) < 1.3 && Math.abs(b.roll) < 1.3)
      assert.ok(Math.abs(b.y - faceHeight(b.x, b.z, b)) < 7)
    }
  }
  assert.ok(fast.descent > slow.descent * 1.4)
})

test('straight runs hit the buoy and the wreck once each, then recover and reset', () => {
  const field = new DebrisField(),
    b = new Cutter(true)
  field.update(b)
  assert.equal(field.threat(b)?.wreck, false)
  const hits: string[] = []
  for (let i = 0; i < 14 / step; i++) {
    b.advance(0, 1.42)
    const velocity = b.vz
    field.update(b)
    if (field.hits > hits.length) {
      hits.push(field.lastHit)
      assert.ok(b.hit > 0 && b.vz > velocity * 0.75)
    }
  }
  assert.deepEqual(hits, ['Buoy', 'Wreck'])
  assert.ok(b.speed > 18 && b.hit === 0)
  field.reset()
  field.update(new Cutter(true))
  assert.equal(field.hits + field.streak + field.cleared, 0)
  assert.equal(field.threat(new Cutter(true))?.struck, -1)
})

test('two early turns can clear the opening buoy and freighter at full power', () => {
  const field = new DebrisField(),
    b = new Cutter(true)
  for (let i = 0; i < 11 / step; i++) {
    const t = i * step
    b.throttle = Math.min(1, 0.29 + Math.max(0, t - 1.3) * 0.66)
    b.advance(t >= 65 / 30 && t < 95 / 30 ? 1 : t >= 163 / 30 && t < 199 / 30 ? -1 : 0, 1.42)
    field.update(b)
  }
  assert.equal(field.hits, 0)
  assert.equal(field.streak, 2)
  assert.equal(field.cleared, 2)
})

test('hazards recycle across and down the wave without closing every gap', () => {
  const b = new Cutter(true),
    field = new DebrisField()
  for (let i = 0; i < 120; i++) {
    b.z -= 90
    b.x += 43
    field.update(b)
    assert.equal(field.hazards.length, hazardCapacity)
    for (let j = 1; j < field.hazards.length; j++) {
      const a = field.hazards[j - 1],
        h = field.hazards[j]
      if (a.row === h.row) {
        const radius = (obj: typeof h) => (obj.wreck ? 19 * obj.scale : 2.65)
        assert.ok(h.x - a.x - radius(h) - radius(a) > 9)
      }
    }
  }
  assert.ok(field.hits + field.cleared >= 100)
})
