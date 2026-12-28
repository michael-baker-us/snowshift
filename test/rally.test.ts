import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelMesh } from '../src/shared/models.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RallyCar, clock, step, type Input } from '../src/rally/drive.ts'
import {
  bridge,
  channelHeight,
  center,
  finish,
  ground,
  nextNote,
  notes,
  position,
  roadBed,
  sectors,
  terrain,
  width,
} from '../src/rally/stage.ts'
import { Impressions } from '../src/rally/tracks.ts'

const gas = { gas: 1, steer: 0, brake: 0, hand: false }
function drive(b: RallyCar, input: Input, ticks: number) {
  for (let i = 0; i < ticks; i++) b.advance(input)
}

test('route is continuous at every turn and the last call clears before the line', () => {
  assert.equal(notes.length, 20)
  for (let s = 0; s <= finish; s++) {
    const p = position(s),
      q = position(s + 0.5)
    assert.ok(Math.abs(Math.hypot(q.x - p.x, q.z - p.z) - 0.5) < 0.001)
    assert.ok(width(s) > 4 && width(s) < 5)
    for (const r of [-4, 0, 4]) assert.ok(Math.abs(ground(s + 0.5, r) - ground(s, r)) < 0.27)
  }
  assert.equal(nextNote(0), notes[0])
  assert.equal(nextNote(finish), undefined)
})
test('worn gravel lanes sit lower and have less loose aggregate than the crown', () => {
  for (const side of [-1, 1]) {
    const rut = roadBed(0, side * 0.88)
    assert.ok(rut.loose < roadBed(0, 0).loose)
    assert.ok(ground(0, side * 0.88) < ground(0, 0) - 0.02)
    assert.ok(roadBed(0, side * width(0)).loose > rut.loose)
  }
})
test('gearing, braking and rear slip respond to separate inputs', () => {
  const a = new RallyCar(),
    b = new RallyCar()
  for (const car of [a, b]) drive(car, gas, 300)
  assert.ok(a.gear > 1 && a.speed > 18)
  drive(a, { ...gas, steer: 1 }, 48)
  drive(b, { ...gas, steer: 1, hand: true }, 48)
  assert.ok(b.speed < a.speed && b.slip > a.slip && b.yawRate > a.yawRate)
  drive(a, { ...gas, gas: 0, brake: 1 }, 120)
  assert.ok(a.speed < 14)
})
test('bridge rails and scenery slow the car and manual recovery resets motion', () => {
  const obstacle = terrain.flatMap((t) => t.objects).find((o) => o.s > 25 && Math.abs(o.r) < 8)!
  for (const { s, r } of [obstacle, { s: bridge.start + 9, r: 4.19 }]) {
    const car = new RallyCar()
    Object.assign(car, { s, r, speed: 20 })
    car.advance(gas)
    assert.equal(car.hits, 1)
    assert.equal(car.penalty, 2)
    assert.ok(car.speed < 8)
    car.recover()
    assert.equal(car.penalty, 6)
    assert.equal(car.r, 0)
    assert.equal(car.speed, 0)
    assert.equal(car.y, ground(car.s, 0))
  }
})
test('tyres cut and raise soil, lift clear in the air and leave no trace on restart', () => {
  const marks = new Impressions()
  const car = new RallyCar()
  marks.update(car)
  const fresh = marks.data.slice()
  for (let i = 0; i < 100; i++) {
    drive(car, gas, 4)
    marks.update(car)
  }
  assert.ok(marks.data.some((x) => x < 100))
  assert.ok(marks.data.some((x) => x > 146))
  const before = marks.data.slice()
  car.air = 1
  car.time += step
  marks.update(car)
  assert.deepEqual(marks.data, before)
  marks.update(new RallyCar())
  assert.deepEqual(marks.data, fresh)
})
test('the whole stage is drivable with digital inputs, including a handbrake turn', () => {
  const car = new RallyCar()
  let error = 0,
    drift = false
  // Read the next 60 metres to choose corner speed. Quantize the steering
  // demand into left, neutral or right every four simulation steps.
  for (let i = 0; i < 4500 && !car.finished; i++) {
    let curve = 0
    for (let d = 0; d <= 60; d += 5)
      curve = Math.max(curve, Math.abs(center(car.s + d).curve) / (1 + d * 0.018))
    const target = Math.min(38, Math.sqrt(7.6 / (curve + 0.0002)))
    const ahead = center(car.s + car.speed * 0.61 + 3)
    const correction = (ahead.a - car.heading) * 2.5 - car.r * 0.108 - car.slide * 0.031
    error += Math.min(1, Math.max(-1, correction * 1.32))
    const steer = Math.round(error)
    error -= steer
    const hand = car.s > 208 && car.s < 214
    drift ||= hand
    drive(
      car,
      { gas: Number(car.speed < target), brake: Number(car.speed > target + 1), steer, hand },
      4,
    )
  }
  assert.ok(drift && car.finished)
  assert.equal(car.penalty, 0)
  assert.equal(car.splits.length, sectors.length)
  assert.equal(car.splits.at(-1), car.total)
  const result = car.total
  car.advance(gas)
  assert.equal(car.total, result)
  assert.equal(clock(67.125), '1:07.125')
})

test('the channel stays below the bridge, including the uphill exit', () => {
  for (let s = bridge.start; s <= bridge.start + bridge.bays * bridge.span; s += 0.5) {
    for (let k = -6; k <= 6; k++) {
      const r = (k * 5.5) / 6
      assert.ok(ground(s, r) - channelHeight(s, r) > 0.75)
    }
  }
})

test('Blender exports retain the wheel scale, paint channels and seven distinct rock profiles', async () => {
  const load = async (name: string) => {
    const data = await readFile(new URL('../src/assets/rally/' + name + '.glb', import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      '',
    )
    return scene
  }
  const car = await load('apex')
  const wheel = modelMesh(car, 'Wheel').geometry
  wheel.computeBoundingBox()
  assert.ok(Math.abs(wheel.boundingBox!.max.y - 0.37) < 0.02)
  const paint = modelMesh(car, 'Apex').geometry
  assert.ok(paint.hasAttribute('color'))
  const uv = paint.getAttribute('uv')
  const kinds = new Set(Array.from({ length: uv.count }, (_, i) => uv.getX(i)))
  for (const k of [4, 5, 6]) assert.ok(kinds.has(k))
  const rock = await load('talus')
  const shapes = new Set<string>()
  for (let i = 0; i < 7; i++) {
    const g = modelMesh(rock, 'Talus' + i).geometry
    assert.ok(g.hasAttribute('uv') && g.hasAttribute('normal'))
    assert.ok(g.index!.count <= 700 * 3)
    g.computeBoundingBox()
    shapes.add(JSON.stringify(g.boundingBox))
  }
  assert.equal(shapes.size, 7)
})
