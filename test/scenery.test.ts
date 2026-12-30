import { snowKits, mobileAlpine } from '../src/snow/rendering/kits.ts'
import { modelMesh } from '../src/snow/rendering/models.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readModel } from '../scripts/readModel.ts'
import { end as cableEnd, cableGeometry, cableY, lift, liftProfile } from '../src/snow/scenery/lift.ts'
import { deck, deckHalfWidth, deckInset, deckThickness, pierX, pierZ, trussHeight } from '../src/snow/scenery/liftTerminal.ts'
import { flagMotion } from '../src/snow/scenery/gates.ts'
import { detailMap } from '../src/snow/scenery/materials.ts'
import { piste } from '../src/snow/surface/piste.ts'
import { center, height } from '../src/snow/terrain/heightfield.ts'
import { length, liftOffset, section } from '../src/snow/terrain/course.ts'

test('the Blender export carries the surface tags and baked colours used by the scenery shaders', async () => {
  const scene = await readModel(snowKits.alpine)
  const tags = {
    Lift: [2, 3, 6],
    Glazing: [4],
    Basket: [3, 6],
    Tower: [2, 3],
    Flag: [3, 6, 8],
    Fence: [1, 2, 3, 6],
    Lodge: [1, 2, 3, 5, 7],
    Trunk: [1, 2],
    Scrub: [1, 2],
    Birch: [1, 2],
    Snag: [1, 2],
  }
  for (const name of ['Rock0', 'Rock1', 'Rock2'] as const) {
    const { color, position, uv } = modelMesh(scene, name).geometry.attributes
    assert.equal(position.count, color.count)
    assert.equal(uv.count, position.count)
    const cover = new Set()
    for (let i = 0; i < position.count; i++) {
      cover.add(color.getX(i))
      assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1)
    }
    assert.ok(cover.has(0) && cover.has(1) && cover.size > 16)
    const rocks = section(1).filter((p) => p.rock && 'Rock' + p.rock.variant === name)
    assert.ok(rocks.length > 0)
    const top = modelMesh(scene, name).geometry.boundingBox!.max.y
    for (const p of rocks) {
      assert.ok(p.rock)
      assert.ok(Math.abs(p.rock.top / p.rock.rise - top) < 0.01)
      const bank = Math.abs(p.x - center(p.d))
      if (bank > 9.5 && bank < 14) assert.ok(p.rock.top <= 1.45)
    }
  }
  for (const [name, expected] of Object.entries(tags)) {
    const { uv, position, color } = modelMesh(scene, name).geometry.attributes
    assert.equal(color.count, position.count, name)
    assert.equal(uv.count, position.count, name)
    const actual = new Set()
    for (let i = 0; i < uv.count; i++) actual.add(uv.getX(i))
    assert.deepEqual(actual, new Set(expected), name)
  }
})

test('the miniature chalet and gondola fit the shared atlas and surveyed clearance', async () => {
  const scene = await readModel(new URL('../src/assets/miniature.glb', import.meta.url))
  for (const name of ['DioramaLift', 'DioramaLodge']) {
    const geo = modelMesh(scene, name).geometry
    geo.computeBoundingBox()
    const { uv, position } = geo.attributes
    const lift = name === 'DioramaLift'
    assert.equal(uv.count, position.count)
    for (let i = 0; i < position.count; i++) {
      assert.ok(uv.getX(i) > 0.62 && uv.getX(i) < 1)
      assert.ok(lift ? uv.getY(i) < 0.48 : uv.getY(i) > 0.48)
    }
    const bounds = geo.boundingBox!
    if (lift) {
      assert.ok(bounds.min.y >= -4.4 && bounds.min.y <= -3.95)
      assert.ok(bounds.max.y < 0.16 && bounds.max.y > 0)
    } else assert.ok(bounds.max.y > 7.7)
  }
})

test('each moving gondola hangs on the correct cable through the sag and over the towers', () => {
  const profile = liftProfile(3)
  const mid = (cableY(-19, profile) + cableY(19, profile)) / 2
  assert.ok(Math.abs(mid - cableY(0, profile) - 0.52) < 1e-8)
  for (const time of [0, 3, 6.1, 10.56, 83.9]) {
    const batch: { name: string; x: number; y: number; d: number }[] = []
    lift((name, x, y, d) => batch.push({ name, x, y, d }), profile, time, 11)
    const wires = batch.filter((p) => p.name === 'Cable')
    const cabins = batch.filter((p) => p.name === 'Lift')
    assert.equal(wires.length, 2)
    assert.equal(cabins.length, 8)
    const panes = batch.filter((p) => p.name === 'Glazing')
    assert.deepEqual(
      panes.map(({ x, y, d }) => [x, y, d]),
      cabins.map(({ x, y, d }) => [x, y, d]),
    )
    for (const cabin of cabins) {
      const wire = wires.find((w) => w.d === cabin.d)
      assert.ok(wire)
      assert.ok(Math.abs(cabin.y - wire.y - cableY(cabin.x - wire.x, profile)) < 1e-8)
    }
  }
})

test('the rendered cable follows the hanger curve on both rising banks', () => {
  const tube = cableGeometry()
  const { position, cableRun } = tube.attributes
  for (const profile of [liftProfile(0), liftProfile(3), liftProfile(15)]) {
    const grade = profile.grade
    for (let i = 0; i < position.count; i++) {
      const climb = cableRun.getX(i) * grade.x + cableRun.getY(i) * grade.y + cableRun.getZ(i) * grade.z
      const offset = position.getY(i) + climb - cableY(position.getX(i), profile)
      assert.ok(Math.abs(offset) <= 0.03401)
    }
  }
  tube.dispose()
})

test('each cable reaches two grounded return bays in both one and two lane layouts', () => {
  for (const [single, miniature] of [
    [false, false],
    [true, false],
    [true, true],
  ]) {
    for (let index = 0; index < 300; index += 3) {
      const profile = liftProfile(index, miniature)
      const { a, y, d } = profile
      const parts: { name: string; x: number; y: number; yaw: number; sy: number }[] = []
      lift(
        (name, x, y, depth, yaw, _sx, sy, _sz, _rz, _rx, weight) => {
          if (name === 'Lift' || name === 'Glazing' || name === 'Basket') return
          assert.equal(weight, 0.63)
          if (name === 'Cable') assert.equal(Math.abs(depth - d), 2)
          else assert.equal(depth, d)
          parts.push({ name, x, y, yaw, sy })
        },
        profile,
        4,
        0,
        0.63,
        single,
      )
      assert.equal(parts.filter((p) => p.name === 'Cable').length, single ? 1 : 2)
      for (const side of [-1, 1]) {
        const end = parts.find((p) => p.name === 'Terminal' && p.x === a + side * cableEnd)!
        assert.ok(end)
        assert.equal(end.y, y + cableY(side * cableEnd, profile))
        assert.equal(Math.cos(end.yaw), side)
        const floor = end.y - (deck - deckThickness / 2) * end.sy
        const approach = cableEnd - deckInset - deckHalfWidth - 2.2
        assert.ok(y + cableY(side * approach, profile) - 4.4 > floor)
        const base = end.x - side * deckInset
        const legs = parts.filter((p) => p.name === 'Trestle' && p.x === base)
        assert.ok(legs.length)
        let bottom = end.y - deck * end.sy
        for (const leg of legs) {
          assert.ok(Math.abs(leg.y - bottom) < 1e-8)
          bottom -= trussHeight
        }
        for (const dx of [-pierX, pierX])
          for (const dz of [-pierZ, pierZ]) assert.ok(bottom < height(base + dx, d + dz))
      }
    }
  }
})

test('swaying cabins clear the snow mesh on both lanes and tower bases stay buried', () => {
  for (let index = 0; index < 300; index += 3) {
    const d = index * length + liftOffset
    const snow = piste(undefined, d - 4, d + 4, section(index))
    const pos = snow.geometry.attributes.position
    for (const profile of [liftProfile(index), liftProfile(index, true)]) {
      const { a, y } = profile
      for (let i = 0; i < pos.count; i++) {
        // An uphill corner can be higher above the valley than the grip.
        const u = pos.getX(i) - a
        for (const offset of [-2.2, 0, 2.2]) {
          if (Math.abs(u + offset) > cableEnd) continue
          const floor = y + cableY(u + offset, profile) - 4.4
          assert.ok(floor - pos.getY(i) > 2, 'low gondola in section ' + index)
        }
      }
      for (const post of profile.supports)
        if (post.sections === undefined) assert.ok(post.y - 18 * post.scale < height(post.x, d))
    }
    snow.geometry.dispose()
  }
})

test('the shared detail tile repeats deterministically with mipmaps and two independent slopes', () => {
  const a = detailMap(),
    b = detailMap()
  assert.notEqual(a, b)
  assert.equal(a.image.data, b.image.data)
  a.anisotropy = 8
  assert.notEqual(a.anisotropy, b.anisotropy)
  assert.ok(a.generateMipmaps)
  const values = a.image.data
  assert.ok(values)
  for (const channel of [1, 2]) {
    let sum = 0,
      spread = 0
    for (let i = channel; i < values.length; i += 4) {
      sum += values[i] - 128
      spread += Math.abs(values[i] - 128)
    }
    assert.ok(Math.abs(sum) < values.length / 4)
    assert.ok(spread > values.length)
  }
  a.dispose()
  b.dispose()
})

test('both sides of a gate stream downwind, lag a reversal and settle in calm air', () => {
  for (const yaw of [0, Math.PI]) {
    const pole: Parameters<typeof flagMotion>[0] = { yaw, d: 7, x: -5.7 * Math.cos(yaw) }
    const tick = (wind: number) => flagMotion(pole, wind, 1 / 60)
    for (let i = 0; i < 60; i++) tick(8)
    assert.ok(Math.cos(pole.angle!) * Math.cos(yaw) > 0.9)
    const before = pole.angle!
    tick(-8)
    assert.ok(Math.abs(pole.angle! - before) < 0.36)
    for (let i = 0; i < 60; i++) tick(-8)
    assert.ok(Math.cos(pole.angle!) * Math.cos(yaw) < -0.9)
    assert.ok(pole.tension! > 0.9)
    for (let i = 0; i < 60; i++) tick(0)
    assert.ok(pole.tension! < 0.01)
  }
})

test('mixed stands stay off the racing line and under the lift clearance', () => {
  const stands = Array.from({ length: 18 }, (_, i) => section(i))
  const trees = stands.flat().filter((p) => ['Birch', 'Snag', 'Spruce'].includes(p.type))
  assert.ok(trees.some((p) => p.type === 'Birch'))
  assert.ok(trees.some((p) => p.type === 'Snag'))
  for (const p of trees) {
    const bank = Math.abs(p.x - center(p.d))
    if (p.type !== 'Spruce') assert.ok(bank > 9.5)
    if (Math.abs((p.d % (3 * length)) - liftOffset) < 5.5) {
      assert.equal(p.type, 'Spruce')
      assert.ok(p.scale < 0.42)
    }
    if (bank < 9.5) assert.ok(p.form!.skirt <= 0.115)
  }
  const profiles = trees.filter((p) => p.form).map((p) => p.form!)
  assert.ok(profiles.some((f) => f.width < 0.7 && f.skirt > 0.15))
  assert.ok(profiles.some((f) => f.width > 1.18 && f.skirt < 0.1))
  assert.ok(profiles.some((f) => f.frost > 0.9))
  assert.ok(profiles.some((f) => f.frost < 0.1))
  assert.deepEqual(section(0), stands[0])
})

test('compact scenery retains each model, surface tags, geometry bounds and valid indices', async () => {
  const [full, compact] = await Promise.all([readModel(snowKits.alpine), readModel(mobileAlpine)])
  let before = 0,
    after = 0
  for (const name of [
    'Rock0',
    'Rock1',
    'Rock2',
    'Birch',
    'Snag',
    'Scrub',
    'Trunk',
    'Lodge',
    'Lift',
    'Tower',
    'Flag',
    'Basket',
    'Fence',
    'Glazing',
    'Spokes',
    'TrackLug',
  ]) {
    const original = modelMesh(full, name).geometry
    const small = modelMesh(compact, name).geometry
    before += original.index!.count
    after += small.index!.count
    const count = small.attributes.position.count
    assert.ok(
      small.index!.array.every((i) => i < count),
      name,
    )
    assert.ok(new Set(small.index!.array).size === count, name)
    for (const attribute of Object.values(small.attributes))
      assert.equal(attribute.count, count, name)
    for (const corner of ['min', 'max'] as const) {
      assert.ok(small.boundingBox![corner].distanceTo(original.boundingBox![corner]) < 0.001, name)
    }
    if (name.startsWith('Rock')) {
      assert.ok(small.index!.count > 900 * 3, name)
      assert.ok(Math.abs(small.boundingBox!.max.y - original.boundingBox!.max.y) < 0.01, name)
    } else if (original.attributes.uv) {
      const tags = (attr: typeof original.attributes.uv) =>
        new Set(Array.from({ length: attr.count }, (_, i) => attr.getX(i)))
      assert.deepEqual(tags(small.attributes.uv), tags(original.attributes.uv), name)
    }
  }
  assert.ok(after < before * 0.6)
})
