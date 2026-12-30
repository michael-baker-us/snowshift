import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { height } from '../src/snow/terrain/heightfield.ts'
import { SnowWake, width, density, cutScale, bankScale } from '../src/snow/surface/wake.ts'

function sample(turn = 0, brake = false, x = 0, frames = 36) {
  const sled = new Sled()
  const wake = new SnowWake()
  Object.assign(sled, { v: 16, x, y: height(x, 0) })
  for (let i = 0; i < frames; i++) {
    sled.step({ turn, brake }, [], () => {})
    wake.stamp(sled)
  }
  const total = [0, 0]
  wake.data.forEach((v, i) => (total[i % 2] += v))
  return { sled, wake, cut: total[0], pile: total[1] }
}

test('glide, carve and skid displace progressively more snow', () => {
  const glide = sample(),
    carve = sample(0.33),
    skid = sample(1)
  assert.ok(glide.cut > 0 && glide.cut < carve.cut && carve.cut < skid.cut)
  assert.ok(glide.pile > 0 && glide.pile < carve.pile && carve.pile < skid.pile)
  assert.ok(glide.sled.drag < carve.sled.drag && carve.sled.drag < skid.sled.drag)
  assert.ok(skid.sled.v < glide.sled.v)
  assert.ok(skid.sled.skid > carve.sled.skid)
})

test('outside edge loads up on either turn and the running direction lags the nose', () => {
  for (const direction of [-1, 1]) {
    const { sled: s } = sample(direction)
    const outside = s.runners.find((r) => r.side === -direction)!
    const inside = s.runners.find((r) => r.side === direction)!
    assert.ok(outside.load > inside.load && outside.churn > inside.churn)
    assert.ok(-direction * s.yaw > Math.abs(Math.atan2(s.vx, s.v)))
    assert.equal(Math.sign(outside.slip), -direction)
  }
})

test('braking or moving into bank powder increases drag', () => {
  const glide = sample(),
    stop = sample(0, true),
    bank = sample(0, false, 8.4)
  assert.ok(stop.sled.v < glide.sled.v - 2)
  assert.ok(stop.pile > glide.pile)
  assert.ok(bank.sled.powder > glide.sled.powder)
  assert.ok(bank.sled.drag > glide.sled.drag)
})

test('tracks keep their world coordinates across shifts and reset cleanly', () => {
  const { wake } = sample()
  function read(x: number, d: number) {
    const i = Math.floor((x - wake.x) * density)
    const j = Math.floor((d - wake.d) * density)
    return wake.data[(i + j * width) * 2]
  }
  const cut = read(0.575, 1)
  assert.ok(cut > 0)
  wake.follow(7, 7)
  assert.equal(read(0.575, 1), cut)
  wake.follow(-0.5, 8)
  assert.equal(read(0.575, 1), cut)
  wake.clear()
  assert.equal(wake.data.some(Boolean), false)
})

test('no grooves while stopped or airborne, landing loads both blades', () => {
  const s = new Sled(),
    wake = new SnowWake()
  wake.stamp(s)
  Object.assign(s, { v: 11, y: s.y + 2, ground: false })
  for (let i = 0; i < 30; i++) {
    s.step({ turn: 1 }, [], () => {})
    wake.stamp(s)
  }
  assert.ok(!s.ground && !wake.data.some(Boolean))
  assert.equal(s.drag, 0)
  for (let i = 0; i < 3 / tick && !s.ground; i++) s.step({ turn: 0 }, [], () => {})
  wake.stamp(s)
  assert.ok(s.ground && wake.data.some(Boolean))
  assert.ok(s.runners.every((r) => r.load > 1))
})

test('front skis and a wide central track compact three lanes and bank loose snow', () => {
  const { wake } = sample()
  for (const x of [-0.575, 0.575]) {
    assert.ok(wake.offset(x, 1) < -0.03)
    assert.ok(wake.offset(x - 0.21, 1) > 0)
    assert.ok(wake.offset(x + 0.21, 1) > 0)
  }
  for (const x of [-0.14, 0, 0.14]) assert.ok(wake.offset(x, 1) < -0.03)
  assert.ok(wake.offset(0, 1) < wake.offset(0.575, 1))
  assert.equal(wake.offset(0.575, 10), 0)
})

test('a ski retracing a pressed groove moves less snow and encounters less resistance', () => {
  const wake = new SnowWake()
  function pass() {
    const s = new Sled()
    s.v = 13
    for (let i = 0; i < 14; i++) {
      s.step({ turn: 0 }, [], () => {})
      wake.stamp(s)
    }
    return s
  }
  const first = pass(),
    next = pass()
  assert.ok(first.runners[0].plow > next.runners[0].plow)
  assert.ok(first.drag > next.drag)
  assert.ok(first.v < next.v)
})

test('side slip transfers more volume to the leading side of the blade', () => {
  for (const side of [-1, 1]) {
    const w = new SnowWake(),
      s = new Sled()
    s.v = 10
    s.runners = [{ side, plow: 0, x: 0, d: 0, depth: 0.4, load: 1.2, churn: 0.75, slip: side * 5 }]
    w.stamp(s)
    const mass = [0, 0]
    for (let k = 1; k < w.data.length; k += 2) {
      const x = (Math.floor(k / 2) % width) + 0.5 + w.x * density
      mass[x * side > 0 ? 0 : 1] += w.data[k]
    }
    assert.ok(mass[0] > 2 * mass[1])
  }
})

test('compressing raised banks keeps the cut depth and the deposited mass intact', () => {
  const wake = new SnowWake(1.34)
  const { x, d } = wake
  wake.data[0] = 255
  assert.equal(wake.offset(x, d), -cutScale)
  wake.data[1] = 255
  assert.equal(wake.offset(x, d), bankScale / (1 + wake.bankCompression) - cutScale)
  assert.equal(wake.data[1], 255)
})

test('style changes retain tracks at the same world coordinates across both snow grids', () => {
  const { wake } = sample(0.82)
  wake.follow(7, 4)
  const before = wake.data.slice()
  assert.ok(before.some((value) => value !== 0))
  const mini = SnowWake.forStyle('miniature', wake)
  assert.ok(mini.density > wake.density)
  assert.equal(mini.x, wake.x)
  assert.equal(mini.d, wake.d)
  assert.equal(mini.elapsed, wake.elapsed)
  const restored = SnowWake.forStyle('original', mini)
  assert.ok(restored.data.every((value, i) => value === before[i]))
  restored.changed = false
  assert.equal(SnowWake.forStyle('pixel', restored), restored)
  assert.equal(restored.changed, true)
})

test('older grooves and rims stay in world space across turns, a grid change and a reverse', () => {
  const { wake } = sample()
  const history = wake.history
  const read = (x: number, d: number) => {
    const i = Math.floor((x - history.x) * history.density)
    const j = Math.floor((d - history.d) * history.density)
    return history.data[(j * history.width + i) * 2]
  }
  history.changed = false
  wake.follow(1, 1)
  assert.equal(history.changed, false)
  wake.follow(0, 20)
  const mark = read(0.575, 1)
  assert.ok(mark > 0)
  assert.ok(history.data.some((v, k) => k % 2 === 1 && v > 0))
  assert.equal(read(0.575, 10), 0, 'do not extend tracks over blank snow')
  const mini = SnowWake.forStyle('miniature', wake)
  assert.equal(mini.history, history)
  for (const [x, d] of [
    [14, 30],
    [15, 34],
    [-5, 18],
    [0, 2],
  ]) {
    mini.follow(x, d)
    assert.equal(read(0.575, 1), mark)
  }
  mini.clear()
  assert.ok(!history.data.some(Boolean))
})

test('a cross-slope traverse leaves both ski tracks, which fresh snowfall can bury', () => {
  for (const side of [-1, 1]) {
    const s = new Sled()
    s.setRider('skier')
    const wake = SnowWake.forStyle('miniature')
    s.v = 14
    for (let i = 0; i < 30; i++) {
      s.step({}, [], () => {})
      wake.stamp(s)
    }
    wake.follow(15 * side, s.d)
    const h = wake.history
    const row = Math.floor((1 - h.d) * h.density) * h.width * 2
    const middle = row - h.x * h.density * 2
    const slice = (start: number) =>
      h.data.slice(start, start + 14).some((v, i) => i % 2 === 0 && v > 0)
    assert.ok(slice(middle - 14) && slice(middle))
    h.changed = false
    h.bury(1)
    assert.equal(h.changed, false)
    for (let i = 1; i < 256; i++) h.bury(1)
    assert.equal(h.changed, true)
    assert.ok(!h.data.some(Boolean))
  }
})

test('a prebuilt style takes the newest tracks and marks both GPU maps dirty', () => {
  const { wake, sled } = sample(0.45)
  const next = SnowWake.forStyle('painterly', undefined, wake.history)
  const miniature = SnowWake.forStyle('miniature', undefined, wake.history)
  for (let i = 0; i < 90; i++) {
    sled.step({ turn: -0.4 }, [], () => {})
    wake.stamp(sled)
  }
  next.changed = wake.history.changed = false
  next.copyTracks(wake)
  assert.equal(next.changed, true)
  assert.equal(next.history.changed, true)
  assert.equal(next.d, wake.d)
  assert.deepEqual(next.data, wake.data)
  assert.notEqual(next.data, wake.data)
  wake.history.changed = false
  miniature.copyTracks(wake, true)
  assert.equal(miniature.history.changed, false)
  wake.history.changed = true
  next.copyTracks(wake, true)
  assert.equal(next.history.changed, true)
  assert.equal(miniature.history, wake.history)
  assert.deepEqual(miniature.data, SnowWake.forStyle('miniature', wake).data)
})
