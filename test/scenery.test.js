import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { cableY, lift } from '../src/lift.js'
import { detailMap } from '../src/materials.js'

test('the Blender export carries the surface tags and baked colours used by the scenery shaders', async () => {
  const data = await readFile(new URL('../src/alpine.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.length),
    '',
  )
  const tags = {
    Lift: [2, 3, 4, 6],
    Tower: [3],
    Flag: [3, 6, 8],
    Fence: [1, 2, 3, 6],
    Lodge: [1, 2, 3, 5, 7],
    Trunk: [1, 2],
    Scrub: [1, 2],
    Rock0: [7],
    Rock1: [7],
    Rock2: [7],
  }
  for (const [name, expected] of Object.entries(tags)) {
    const { uv, position, color } = scene.getObjectByName(name).geometry.attributes
    assert.equal(color.count, position.count, name)
    assert.equal(uv.count, position.count, name)
    const actual = new Set()
    for (let i = 0; i < uv.count; i++) actual.add(uv.getX(i))
    assert.deepEqual(actual, new Set(expected), name)
  }
})

test('each moving gondola hangs on the correct cable through the sag and over the towers', () => {
  const mid = (cableY(-19) + cableY(19)) / 2
  assert.ok(Math.abs(mid - cableY(0) - 0.52) < 1e-8)
  for (const time of [0, 3, 6.1, 10.56, 83.9]) {
    const batch = []
    lift((name, x, y, d) => batch.push({ name, x, y, d }), 3, time, 11)
    const wires = batch.filter((p) => p.name === 'Cable')
    const cabins = batch.filter((p) => p.name === 'Lift')
    assert.equal(wires.length, 2)
    assert.equal(cabins.length, 8)
    for (const cabin of cabins) {
      const wire = wires.find((w) => w.d === cabin.d)
      assert.ok(Math.abs(cabin.y - wire.y - cableY(cabin.x - wire.x)) < 1e-8)
    }
  }
})

test('the shared detail tile repeats deterministically with mipmaps and two independent slopes', () => {
  const a = detailMap(),
    b = detailMap()
  assert.deepEqual(a.image.data, b.image.data)
  assert.ok(a.generateMipmaps)
  const values = a.image.data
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
