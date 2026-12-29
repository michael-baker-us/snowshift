import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RepeatWrapping } from 'three/webgpu'
import { batting, crystalMap, flockAtlas } from '../src/snow/surface/batting.ts'
import { SnowWake, bankScale, cutScale } from '../src/snow/surface/wake.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { center, height } from '../src/snow/terrain/heightfield.ts'
import { piste } from '../src/snow/surface/piste.ts'
import { surface } from '../src/snow/surface/surface.ts'
import { length, pisteOffsets } from '../src/snow/terrain/course.ts'

function ski(wake: SnowWake, turn = 0, brake = false) {
  const s = new Sled()
  s.setRider('skier')
  Object.assign(s, { v: 14, y: height(0, 0) })
  for (let i = 0; i < 24; i++) {
    s.step({ turn, brake }, [], () => {})
    wake.stamp(s)
  }
  return s
}

test('each blade cuts its own channel, lifts both banks and meets less resistance on a second pass', () => {
  const w = new SnowWake(1.34, 28)
  const first = ski(w)
  for (const side of [-1, 1]) {
    assert.ok(w.offset(side * first.spacing, 1) < -0.03)
    for (const delta of [-0.11, 0.11]) assert.ok(w.offset(side * first.spacing + delta, 1) > 0.004)
  }
  assert.equal(w.offset(0, 1), 0)
  const second = ski(w)
  for (const i of [0, 1]) assert.ok(second.runners[i].plow < first.runners[i].plow * 0.2)
})

test('an edge and a braking wedge both move more powder than straight skis', () => {
  function pile(turn: number, brake: boolean) {
    const w = new SnowWake(1.34, 28)
    ski(w, turn, brake)
    return w.data.reduce((total, v, i) => total + (i % 2) * v, 0)
  }
  const glide = pile(0, false)
  assert.ok(pile(0.85, false) > glide)
  assert.ok(pile(0, true) > glide)
})

test('a jump clears both sprays and leaves a gap until the skis touch down', () => {
  const w = new SnowWake(1.34, 28)
  const s = ski(w)
  const start = s.d
  s.ground = false
  s.d += 4
  for (const runner of s.runners) runner.d += 4
  w.stamp(s)
  for (const runner of s.runners) {
    assert.equal(runner.plow, 0)
    assert.equal(w.offset(runner.x, runner.d), 0)
  }
  s.ground = true
  w.stamp(s)
  for (const runner of s.runners) {
    assert.ok(w.offset(runner.x, runner.d) < 0)
    assert.equal(w.offset(runner.x, start + 2), 0)
  }
})

test('a loose ridge settles into a cut, conserving mass while the compacted bed stays put', () => {
  const w = new SnowWake(1.34, 28)
  const k = 14 * w.stride * w.density + 24 * w.density
  w.data[k] = 130
  w.data[k + 3] = 225
  w.changed = false
  w.drift({ at: () => 0 }, 1 / 12)
  assert.ok(w.changed && w.data[k + 1] > 0 && w.data[k + 3] < 225)
  assert.equal(w.data[k], 130)
  assert.equal(
    w.data.reduce((total, v) => total + v, 0),
    355,
  )
  const before = w.offset(0, 0)
  w.follow(7, 6)
  assert.equal(w.offset(0, 0), before)
  w.follow(-85, 66)
  assert.ok(w.data.every((v) => v === 0))
})

test('particle collision interpolates the two snow channels before compressing banks', () => {
  const w = new SnowWake(1.34, 28)
  w.data[0] = 255
  w.data[3] = 255
  const midway = w.offset(w.x + 1 / w.density, w.d)
  assert.ok(Math.abs(midway - (bankScale / (2 + w.bankCompression) - cutScale / 2)) < 1e-8)
})

test('the refined strip follows the rider off piste and joins the coarse grid on both ends', () => {
  const sections = new Map(
    [-1, 0, 1].map((i) => [i, { mesh: piste(undefined, i * length, (i + 1) * length, []) }]),
  )
  const layer = surface(undefined, true)
  const {
    attributes: { position, lateral },
    index,
  } = layer.mesh.geometry
  // Read the row width after the first upload.
  layer.follow(0, sections, center(0))
  let columns = 1
  while (position.getZ(0) === position.getZ(columns)) columns++
  const expected = pisteOffsets.map(Math.fround)
  for (const [d, u] of [
    [0, 0],
    [3, 52],
    [length, -52],
    [length + 3, 116],
    [length + 6, -116],
    [0, 0],
  ]) {
    if (!d) layer.reset()
    const x = center(d) + u
    layer.follow(d, sections, x)
    let row = 0
    while (row < position.count && position.getZ(row) !== -d) row += columns
    assert.ok(row < position.count)
    let near = 0
    for (let i = row + 1; i < row + columns; i++) {
      const gap = position.getX(i) - position.getX(i - 1)
      assert.ok(gap > 0)
      if (Math.abs(position.getX(i) - x) < 0.75) {
        assert.ok(gap < 0.037)
        near++
      }
    }
    assert.ok(near > 40)
    const first = new Set<number>(),
      last = new Set<number>()
    for (const k of index!.array) {
      if (k < columns) first.add(lateral.getX(k))
      if (k >= position.count - columns) last.add(lateral.getX(k))
    }
    assert.deepEqual(first, new Set(expected))
    assert.deepEqual(last, new Set(expected))
  }
})

test('a fresh Miniature run regenerates the same mipmapped pile and sparse glints', () => {
  for (const generate of [batting, crystalMap, flockAtlas]) {
    const map = generate()
    assert.ok(map.generateMipmaps)
    assert.deepEqual(map.image.data, generate().image.data)
    if (generate !== flockAtlas) {
      assert.equal(map.wrapS, RepeatWrapping)
      assert.equal(map.wrapT, RepeatWrapping)
    }
  }
  const glints = crystalMap().image.data as Uint8Array
  const bright = glints.filter((value) => value > 128).length
  assert.ok(bright > 0 && bright < glints.length * 0.1)
})

test('every flock cluster has a solid core, translucent wisps and a transparent gutter', () => {
  const { width, height, data } = flockAtlas().image
  const rgba = data as Uint8Array
  const side = width / 4
  const alpha = (x: number, y: number) => rgba[4 * (y * width + x) + 3]
  for (let y = 0; y < height; y += side)
    for (let x = 0; x < width; x += side) {
      assert.ok(alpha(x + side / 2, y + side / 2) > 240)
      let wisps = 0
      for (let j = 0; j < side; j++)
        for (let i = 0; i < side; i++) {
          const a = alpha(x + i, y + j)
          if (i < 2 || j < 2 || i >= side - 2 || j >= side - 2) assert.equal(a, 0)
          if (a > 0 && a < 192) wisps++
        }
      assert.ok(wisps > side)
    }
})

test('miniature snow drifts collect at chalet walls and leave the open run unchanged', () => {
  const d = 15
  const x = center(d) - 8
  const lodge = { type: 'Lodge' as const, x, d, y: height(x, d), scale: 0.6, yaw: 0 }
  const regular = piste(undefined, 0, 30, [lodge]).geometry.attributes.position
  const winter = piste(undefined, 0, 30, [lodge], true).geometry.attributes.position
  const row = d * 2 * pisteOffsets.length
  const raised = (u: number) => {
    const i = row + pisteOffsets.indexOf(u)
    return winter.getY(i) - regular.getY(i)
  }
  assert.ok(raised(-6) > 0.1 && raised(-10) > 0.1)
  assert.equal(raised(0), 0)
  assert.equal(raised(-8), 0)
})

test('a loose bank slumps across and along a turn without erasing the packed base', () => {
  for (const w of [new SnowWake(), new SnowWake(1.34, 28)]) {
    const k = w.stride * 12 + 24
    w.data[k + 1] = 225
    w.data[k - 2] = 110
    w.drift({ at: () => 0 }, 1 / 12)
    assert.ok(w.data[k - 1] > 0 && w.data[k + 3] > 0)
    assert.ok(w.data[k + w.stride + 1] > 0)
    assert.equal(w.data[k + 2 * w.stride + 1], 0, 'one row per step')
    w.drift({ at: () => 0 }, 1 / 12)
    assert.ok(w.data[k - w.stride + 1] > 0)
    assert.equal(w.data[k - 2], 110)
    assert.equal(
      w.data.reduce((sum, value) => sum + value, 0),
      335,
    )
  }
})

test('only snowfall buries an isolated cut, at the same rate on different frame clocks', () => {
  function after(seconds: number, fps: number, snow: number) {
    const w = new SnowWake()
    const k = w.stride * 12 + 36
    w.data[k] = 90
    w.changed = false
    for (let t = 0; t < seconds * fps; t++) w.drift({ at: () => 0 }, 1 / fps, snow)
    assert.equal(w.changed, snow > 0)
    return w.data[k]
  }
  assert.equal(after(4, 60, 0), 90)
  assert.equal(after(4, 60, 1), 87)
  for (const fps of [30, 60, 120]) assert.equal(after(4, fps, 4), 42)
  assert.equal(after(8, 60, 4), 0)
})

test('sheltered snow fills faster, and a restart forgets fractional snowfall', () => {
  const w = new SnowWake()
  const k = w.stride * 12 + 24
  const wind = { at: () => 3 }
  w.data[k] = w.data[k + 4] = 12
  w.data[k + 3] = 20
  w.drift(wind, 1 / 12, 4)
  assert.equal(w.data[k], 11)
  assert.equal(w.data[k + 4], 10)
  for (let i = 0; i < 15; i++) w.drift(wind, 1 / 12, 1)
  w.clear()
  w.data[k] = 12
  w.drift(wind, 1 / 12, 1)
  assert.equal(w.data[k], 12)
})

test('gusts preserve loose snow at the moving limits of the active rows', () => {
  for (const direction of [-1, 1]) {
    const w = new SnowWake()
    const field = { at: () => direction * 14 }
    const row = w.stride * 10
    const column = direction > 0 ? w.width - 7 : 6
    for (let i = -3; i <= 3; i++) w.data[row + (column + i) * 2 + 1] = 250
    for (let i = 0; i < 24; i++) w.drift(field, 1 / 12)
    assert.equal(
      w.data.reduce((sum, value) => sum + value, 0),
      1750,
    )
    for (let j = 0; j < w.rows; j++) {
      assert.equal(w.data[j * w.stride + 1], 0)
      assert.equal(w.data[(j + 1) * w.stride - 1], 0)
    }
  }
})
