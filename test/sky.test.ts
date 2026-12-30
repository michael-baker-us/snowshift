import { cloudTextures } from '../src/snow/atmosphere/clouds.ts'
import type { WindMode } from '../src/snow/types.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three/webgpu'
import { atmosphere } from '../src/snow/atmosphere/sky.ts'
import {
  bakeShadow,
  cloudSample,
  sunlight,
  sunDirection,
  shadowCache,
  shadowSize,
} from '../src/snow/atmosphere/cloudShadows.ts'
import { advanceHour, clockLabel, dayLengths, dayRate, lightPeriod, nextPeriod, startHours } from '../src/snow/atmosphere/day.ts'
import { weather } from '../src/snow/atmosphere/weather.ts'
import { lightAt, skyColors } from '../src/snow/atmosphere/skyLight.ts'
import { mountainGrade } from '../src/snow/atmosphere/conditions.ts'
import { landscape } from '../src/snow/atmosphere/landscape.ts'

const volume = await readFile(new URL('../src/assets/clouds.bin', import.meta.url))
const sheet = await readFile(new URL('../src/assets/cirrus.bin', import.meta.url))

test('a frozen clock resumes projected shadows when the weather opens up', () => {
  const air = weather()
  const camera = new T.PerspectiveCamera()
  const sky = atmosphere(new T.Texture(), air, volume, sheet, new T.Texture(), {
    terrain: landscape('cinder', 'original'),
    mobile: true,
    gpu: true,
  })
  sky.resize(1)
  const set = (mode: 'clear' | 'flurry' | 'blizzard') => {
    air.conditions.reset()
    air.setConditions(mode, 0, false)
    sky.setLighting(startHours.golden)
    return sky.update(camera)
  }
  camera.position.set(0, 5 - mountainGrade * 5400, -5400)
  assert.equal(set('clear'), 1)
  set('flurry')
  const probe = () => Array.from({ length: 36 }, (_, i) => {
    air.wind.value = i * 25
    return sky.update(camera)
  })
  const first = probe()
  assert.ok(Math.max(...first) - Math.min(...first) > 0.2)
  assert.equal(set('blizzard'), 0)
  set('flurry')
  assert.deepEqual(probe(), first)
})

test('morning, evening and midnight have distinct light with a continuous daily wrap', () => {
  const colors = skyColors()
  const sample = (hour: number) => {
    lightAt(hour, colors)
    return Object.values(colors).flatMap((node) => node.value.toArray())
  }
  assert.notDeepEqual(sample(startHours.golden), sample(startHours.sunset))
  assert.notDeepEqual(sample(startHours.dawn), sample(24 - startHours.dawn))
  assert.notDeepEqual(sample(startHours.night), sample(startHours.midnight))
  const start = sample(0)
  let last = start
  for (let i = 1; i <= 1440; i++) {
    const light = sample(i / 60)
    assert.ok(light.every((v, j) => v >= 0 && Math.abs(v - last[j]) < 0.25))
    last = light
  }
  assert.ok(last.every((v, i) => Math.abs(v - start[i]) < 1e-8))
})

test('a live art change preserves cloud displacement, inertia and light adaptation', () => {
  const a = weather()
  const b = weather()
  const camera = new T.PerspectiveCamera()
  const machine = new T.Object3D()
  const sky = { update: () => 0.5, sun: { value: sunDirection(0) } }
  const tick = (air: ReturnType<typeof weather>, t: number) =>
    air.update(t, { brake: 0 }, machine, camera, sky, 0.05)
  for (let i = 1; i <= 80; i++) tick(a, i * 0.05)
  b.cloudMotion = a.cloudMotion
  tick(a, 4.05)
  tick(b, 4.05)
  assert.deepEqual(b.cloudMotion, a.cloudMotion)
})

test('both skies receive tileable textures and reject incomplete cloud data', () => {
  const { field, cirrus } = cloudTextures(volume, sheet)
  assert.equal(field.image.data, volume)
  assert.equal(field.wrapR, T.RepeatWrapping)
  assert.equal(cirrus.image.data, sheet)
  for (const texture of [field, cirrus]) {
    assert.equal(texture.wrapS, T.RepeatWrapping)
    assert.equal(texture.wrapT, T.RepeatWrapping)
    assert.equal(texture.format, T.RedFormat)
    assert.equal(texture.magFilter, T.LinearFilter)
  }
  assert.throws(() => cloudTextures(volume.subarray(1), sheet), /cloud volume/)
  assert.throws(() => cloudTextures(volume, sheet.subarray(1)), /upper cloud field/)
})

test('the sunlight probe filters seamlessly on all three axes of the Blender field', () => {
  assert.equal(volume.length, 72 ** 3)
  assert.equal(sheet.length, 768 ** 2)
  assert.equal(cloudSample(volume, 0.5 / 72, 0.5 / 72, 0.5 / 72), volume[0] / 255)
  for (const axis of [0, 1, 2]) {
    const p: [number, number, number] = [0.27, 0.42, 0.91]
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
      const light = (wind: number) => sunlight(volume, sheet, camera, sun, wind)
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
  const machine = new T.Object3D()
  function step(mode: WindMode) {
    air.flow.condition = mode
    air.update((time += 0.1), { brake: 0 }, machine, camera, sky, 0.1)
    return air.wind.value
  }
  step('right')
  const first = step('right')
  assert.ok(first > 0)
  assert.equal(step('calm'), first)
  const reversed = step('left')
  assert.ok(reversed < first && reversed > first / 2)
  for (let i = 0; i < 25; i++) step('left')
  assert.ok(air.wind.value < 0)
  air.cloudSpeed = 0
  const stopped = air.wind.value
  assert.equal(step('right'), stopped)
  air.cloudSpeed = 1
  time = 0
  assert.equal(step('calm'), 0)
})

test('changing cloud speed scales subsequent travel and leaves ground wind intact', () => {
  const air = weather()
  air.flow.condition = 'right'
  const camera = new T.PerspectiveCamera()
  const sky = { update: () => 0.5, sun: { value: sunDirection(0) } }
  const machine = new T.Object3D()
  let time = 0
  const tick = (speed: number) => {
    air.cloudSpeed = speed
    air.update((time += 0.1), { brake: 0 }, machine, camera, sky, 0.1)
    return air.wind.value
  }
  const offset = tick(1)
  assert.equal(tick(0), offset)
  assert.equal(air.flow.condition, 'right')
  assert.ok(Math.abs(tick(3) - 4 * offset) < 1e-6)
})

test('projected cloud shadows track direct volume samples at every starting time', () => {
  for (const narrow of [0, 1]) {
    assert.ok(sunDirection(narrow, startHours.day).y > sunDirection(narrow).y)
    assert.ok(sunDirection(narrow).y > sunDirection(narrow, startHours.alpine).y)
    for (const hour of Object.values(startHours)) {
      const sun = sunDirection(narrow, hour)
      const tile = bakeShadow(volume, sun)
      let error = 0
      for (let d = 0; d < 3100; d += 10) {
        const camera = new T.Vector3(Math.sin(d * 0.1) * 25, 4 - 0.315 * d, 6 - d)
        const args = [volume, sheet, camera, sun, d * 0.29] as const
        error += Math.abs(sunlight(...args) - sunlight(...args, tile))
      }
      assert.ok(error / 310 < 0.03)
    }
  }
})

test('live time presets follow the moving sky through sunset and midnight', () => {
  for (const [name, hour] of Object.entries(startHours)) assert.equal(lightPeriod(hour), name)
  assert.deepEqual(Object.values(startHours).map(nextPeriod), [
    'golden', 'day', 'sunset', 'alpine', 'night', 'midnight', 'dawn',
  ])
  assert.equal(nextPeriod(23.8), 'dawn')
  assert.equal(lightPeriod(advanceHour(12, 2.5, dayLengths.indexOf(30))), 'day')
  assert.equal(lightPeriod(advanceHour(12, 6.75, dayLengths.indexOf(30))), 'sunset')
  assert.equal(lightPeriod(advanceHour(23.5, 1.25, dayLengths.indexOf(30))), 'midnight')
})

test('new days last three minutes and saved durations survive changes to the slider', () => {
  assert.equal(advanceHour(6, 45, dayRate(null, null)), 12)
  assert.equal(dayLengths[dayRate('120', '8')], 120)
  assert.equal(dayLengths[dayRate('0', '7')], 0)
  assert.equal(dayLengths[dayRate('invalid', null)], 180)
  for (const [index, seconds] of [0, 86400, 3600, 1800, 600, 300, 120, 60, 30].entries()) {
    assert.equal(dayLengths[dayRate(null, String(index))], seconds)
  }
})

test('the game clock freezes, changes speed without jumping, and wraps at midnight', () => {
  assert.equal(advanceHour(7, 90, 0), 7)
  assert.equal(advanceHour(7, 3600, 1), 8)
  assert.equal(advanceHour(7, 25, 4), 8)
  assert.equal(advanceHour(8, 5, dayLengths.indexOf(30)), 12)
  assert.equal(clockLabel(advanceHour(23.5, 1.25, dayLengths.indexOf(30))), '00:30')
  assert.equal(clockLabel(startHours.golden), '06:24')
  for (let i = 1; i < dayLengths.length; i++) {
    assert.ok(Math.abs(advanceHour(5, dayLengths[i], i) - 5) < 1e-8)
  }
})

test('the sun crosses the visible pass and the night arc wraps smoothly', () => {
  for (const narrow of [0, 1]) {
    assert.ok(sunDirection(narrow, 6).x < 0)
    assert.ok(sunDirection(narrow, 18).x > 0)
    assert.ok(sunDirection(narrow, 12).y > sunDirection(narrow, 8).y)
    assert.ok(sunDirection(narrow, 0).distanceTo(sunDirection(narrow, 24)) < 1e-8)
    let previous = sunDirection(narrow, 0)
    for (let i = 1; i <= 1440; i++) {
      const dir = sunDirection(narrow, i / 60)
      assert.ok(dir.distanceTo(previous) < 0.018)
      assert.ok(dir.y - 0.315 * dir.z > 0.14)
      previous = dir
    }
  }
})

test('incremental shadow slices match a full bake across jumps and different projections', () => {
  const sun = sunDirection(1.23, 6.4, undefined, -0.31, 0.033)
  const tile = new Uint8Array(shadowSize ** 2)
  const other = sunDirection(0, 17.6)
  for (let y = 0; y < shadowSize; y += 7) {
    const end = Math.min(shadowSize, y + 7)
    bakeShadow(volume, sun, tile, y, end)
    bakeShadow(volume, other, undefined, y, end)
  }
  assert.deepEqual(tile, bakeShadow(volume, sun))
  const cache = shadowCache(volume)
  for (let i = 0; i < 55; i++) cache(8 + i / 200, 0)
  const afternoon = cache(startHours.sunset, 0)
  assert.deepEqual(afternoon.a, bakeShadow(volume, sunDirection(0, 17.5)))
  assert.deepEqual(afternoon.b, bakeShadow(volume, sunDirection(0, 18)))
})

test('cloud lighting interpolates across midnight, fills in stages and resets on rotation', () => {
  const cache = shadowCache(volume)
  const last = cache(23.75, 0)
  assert.equal(last.mix, 0.5)
  for (let i = 0; i < 25; i++) cache(23.78 + i / 120, 0)
  const next = cache(0, 0)
  assert.equal(next.a, last.b)
  assert.deepEqual(next.b, bakeShadow(volume, sunDirection(0, 0.5)))
  const portrait = cache(0, 1)
  assert.notEqual(portrait.a, next.a)
  assert.deepEqual(portrait.b, bakeShadow(volume, sunDirection(1, 0.5)))
})

test('compact cloud maps match GPU and CPU sampling and cast varying shadows', async () => {
  const small = await readFile(new URL('../src/assets/mobile/clouds.bin', import.meta.url))
  const upper = await readFile(new URL('../src/assets/mobile/cirrus.bin', import.meta.url))
  const { field, cirrus } = cloudTextures(small, upper)
  assert.equal(field.image.width, 48)
  assert.equal(cirrus.image.width, 384)
  assert.equal(cloudSample(small, 0.5 / 48, 0.5 / 48, 0.5 / 48), small[0] / 255)
  const shadows = bakeShadow(small, sunDirection(12))
  assert.ok(Math.max(...shadows) - Math.min(...shadows) > 40)
})
