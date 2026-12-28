import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Mesh, MeshBasicMaterial } from 'three/webgpu'
import { RallyCar, step } from '../src/rally/drive.ts'
import { fallLine, limit, trailEdge } from '../src/rally/plunge.ts'
import { roadWindow } from '../src/rally/road.ts'
import { finish, ground, section, sectionAt, selectStage } from '../src/rally/stage.ts'

selectStage('plunge')
const coast = { steer: 0, gas: 0, brake: 0, hand: false }

test('both gravel lines stay clear and the same obstacles return on a restart', () => {
  const first = sectionAt(0)
  assert.ok(first.objects.length > 0)
  for (let i = 0; i < 60; i++) {
    for (const { s, r, radius } of sectionAt(i).objects) assert.ok(trailEdge(s, r) >= radius + 1.3)
  }
  assert.deepEqual(sectionAt(0), first)
  const s = 94
  assert.ok(trailEdge(s, fallLine(s)) < 0 && trailEdge(s, -12) < 0 && trailEdge(s, 0) > 0)
})

test('the mountain streams a bounded, continuous surface far beyond Copper Ridge', () => {
  const road = roadWindow(new MeshBasicMaterial())
  for (const s of [0, 165, finish, 41200, 0]) {
    road.update(s)
    assert.ok(road.root.children.length <= 10)
    const rows = new Set<number>()
    for (const { geometry, visible } of road.root.children as Mesh[]) {
      if (!visible) continue
      const coords = geometry.getAttribute('uv')
      const xyz = geometry.getAttribute('position')
      assert.ok(xyz.count < 65536)
      const columns = xyz.count / (section * 2 + 1)
      for (let i = (columns - 1) / 2; i < xyz.count; i += columns) {
        const d = coords.getY(i)
        assert.equal(xyz.getY(i), Math.fround(ground(d, 0)))
        rows.add(d)
      }
    }
    for (let d = s - 50; d <= s + 500; d += 0.5) assert.ok(rows.has(d))
  }
})

test('gravity starts a stopped car and recovery places it on the marked trail', () => {
  const car = new RallyCar()
  for (let i = 0; i < 3 / step; i++) car.advance(coast)
  assert.ok(car.speed > 5 && car.y < 0)
  car.r = limit + 2
  car.advance(coast)
  assert.ok(car.penalty >= 4)
  assert.equal(car.r, fallLine(car.s))
  assert.equal(car.y, ground(car.s, car.r))
  assert.equal(car.airTime, 0)
})

test('a rock slows a car on the ground but can be cleared in the air', () => {
  const rock = sectionAt(1).objects.find((o) => o.kind === 'rock' && Math.abs(o.r) < 26)!
  for (const airborne of [false, true]) {
    const car = new RallyCar()
    car.s = rock.s
    car.r = rock.r
    car.y = ground(car.s, car.r) + (airborne ? rock.radius * 1.4 + 1 : 0)
    car.speed = 30
    car.advance(coast)
    assert.equal(car.hits, airborne ? 0 : 1)
    assert.equal(car.penalty, airborne ? 0 : 2)
    assert.ok(airborne ? car.speed > 29 : car.speed < 12)
  }
})

test('all three cars clear the opening jump and register a landing', () => {
  for (const model of ['apex', 'strada', 'bison'] as const) {
    const car = new RallyCar(model)
    car.speed = 10
    car.vy = car.speed * Math.sin(car.pitch)
    for (let i = 0; i < 6 / step; i++) car.advance({ ...coast, gas: 1 })
    assert.ok(car.jumps >= 1 && car.lastJump > 0.35 && car.y < -50, model)
  }
})

test('a controlled descent can clear Rock garden and continue past 4 km', () => {
  const car = new RallyCar()
  // Follow the posts and brake before speed makes the turns too tight.
  for (let i = 0; i < 160 / step && car.s < 4000; i++) {
    const ahead = Math.max(9, car.speed * 0.68)
    const heading = Math.atan((fallLine(car.s + ahead) - car.r) / ahead)
    car.advance({
      steer: 4.3 * (heading - car.yaw) - 0.24 * car.yawRate,
      gas: car.speed < 34 ? 1 : 0,
      brake: car.speed > 35 ? 0.4 : 0,
      hand: false,
    })
    if (car.s <= 2200) assert.equal(car.penalty, 0)
  }
  assert.ok(car.s >= 4000 && car.y < -1500 && car.jumps > 5)
  assert.equal(car.finished, false)
  assert.deepEqual(car.splits, [])
})
