import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three/webgpu'
import { cloudSample, sunlight, sunDirection } from '../src/sky.js'
import { weather } from '../src/weather.js'

const volume = await readFile(new URL('../src/clouds.bin', import.meta.url))
const sheet = await readFile(new URL('../src/cirrus.bin', import.meta.url))

test('the sunlight probe filters seamlessly on all three axes of the Blender field', () => {
  assert.equal(volume.length, 72 ** 3)
  assert.equal(sheet.length, 768 ** 2)
  assert.equal(cloudSample(volume, 0.5 / 72, 0.5 / 72, 0.5 / 72), volume[0] / 255)
  for (const axis of [0, 1, 2]) {
    const p = [0.27, 0.42, 0.91]
    p[axis] = -0.000001
    const a = cloudSample(volume, ...p)
    p[axis] = 1.000001
    assert.ok(Math.abs(cloudSample(volume, ...p) - a) < 0.001)
  }
})

test('moving cloud banks modulate direct light in both orientations and far down the pass', () => {
  for (const narrow of [0, 1]) {
    const sun = sunDirection(narrow)
    assert.ok(Math.abs(sun.length() - 1) < 1e-6)
    for (const d of [0, 9400]) {
      const camera = new T.Vector3(0, 5 - d * 0.315, 6 - d)
      const light = (wind) => sunlight(volume, sheet, camera, sun, wind)
      const samples = Array.from({ length: 200 }, (_, i) => light(i - 100))
      assert.ok(samples.every((v) => v >= 0 && v <= 1))
      assert.ok(Math.max(...samples) - Math.min(...samples) > 0.25)
      assert.equal(light(0), samples[100])
    }
  }
})

test('cloud travel holds in calm conditions, reverses continuously and resets', () => {
  const air = weather()
  const camera = new T.PerspectiveCamera()
  const sky = { update: () => 0.5, sun: { value: sunDirection(0) } }
  let time = 0
  const car = new T.Object3D()
  function step(mode) {
    air.flow.condition = mode
    air.update((time += 0.1), { brake: 0 }, car, camera, sky, 0.1)
    return air.wind.value
  }
  step('right')
  const first = step('right')
  assert.ok(first > 0)
  assert.equal(step('calm'), first)
  assert.equal(step('left'), first / 2)
  time = 0
  assert.equal(step('calm'), 0)
})
