import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Plane, Ray, Vector3 } from 'three/webgpu'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { chaseCamera, ChaseLens, rideView } from '../src/snow/camera/chase.ts'

// Track one snow patch from the same point near the bottom of the screen
// over 1/60 second of downhill travel, in portrait screen pixels.
function foregroundTravel(lens: Pick<ChaseLens, 'fov' | 'up' | 'back'>, speed: number) {
  const slope = 0.315
  const camera = new PerspectiveCamera(lens.fov, 402 / 780)
  camera.position.set(0, lens.up, lens.back)
  camera.rotation.x = -Math.atan(slope)
  camera.updateMatrixWorld()
  const patch = new Vector3(0, -0.8, 0).unproject(camera)
  const ray = new Ray(camera.position, patch.clone().sub(camera.position).normalize())
  const snow = new Plane(new Vector3(0, 1, -slope).normalize())
  assert.ok(ray.intersectPlane(snow, patch))
  camera.position.z -= speed / 60
  camera.position.y -= (slope * speed) / 60
  camera.updateMatrixWorld()
  return (-0.8 - patch.project(camera).y) * (780 / 2)
}

test('at cruising speed the foreground sweeps past faster with the chase lens', () => {
  for (const rider of ['snowboarder', 'skier', 'snowmobile'] as const) {
    const s = new Sled()
    s.setRider(rider)
    const lens = new ChaseLens()
    s.v = 16
    if (s.motor) s.throttle = 1
    else s.tuck = 1
    // Previous portrait camera at 16 m/s with forward held.
    const previous = s.motor
      ? { fov: 68.5, back: 7.425, up: 4.465 }
      : { fov: 70.5, back: 5.185, up: 3.055 }
    const baseline = foregroundTravel(previous, s.v)
    assert.ok(baseline > 0)
    lens.update(s, 1, 0, false, 2)
    assert.ok(foregroundTravel(lens, s.v) > 1.5 * baseline, rider)
    const { back, up, fov } = lens
    lens.update(s, 1, 1, false, 0.5)
    assert.ok(lens.back > back && lens.up > up)
    assert.ok(Math.abs(lens.fov - fov) < 0.1)
    s.v = 40
    lens.update(s, 1, 0, false, 2)
    assert.ok(lens.fov <= 86)
  }
})

test('the lens responds consistently to speed at different refresh rates and settles under braking', () => {
  const s = new Sled()
  s.v = 18
  const a = new ChaseLens(),
    b = new ChaseLens()
  for (let i = 0; i < 10; i++) a.update(s, 0, 0, false, 1 / 30)
  for (let i = 0; i < 40; i++) b.update(s, 0, 0, false, 1 / 120)
  assert.ok(Math.abs(a.fov - b.fov) < 1e-6)
  assert.ok(a.fov > 65)
  s.brake = 1
  s.v = 0
  for (let i = 0; i < 15; i++) a.update(s, 0, 0, false, 1 / 30)
  assert.equal(a.rush, 0)
  assert.equal(a.fov, 56)
})

test('flow follows camera direction and resets for a restart, a vertical hop or reduced motion', () => {
  const s = new Sled()
  const lens = new ChaseLens()
  const camera = new PerspectiveCamera(70, 1)
  s.v = 23
  lens.update(s, 1, 0, false, 2)
  lens.project(camera, s)
  assert.ok(Math.abs(lens.flow.z - 23) < 1e-6)
  camera.rotation.y = Math.PI / 2
  camera.updateMatrixWorld()
  lens.project(camera, s)
  assert.ok(lens.flow.x < 0 && Math.abs(lens.flow.z) < 1e-6)
  lens.update(s, 1, 0, true, 1 / 60)
  lens.project(camera, s)
  assert.equal(lens.flow.length(), 0)
  assert.equal(lens.fov, 66)
  lens.reset()
  s.v = 0
  s.vy = 12
  lens.update(s, 1, 1, false, 1 / 60)
  assert.equal(lens.rush, 0)
  assert.equal(lens.fov, 66)
})

test('the visual rider follows uneven frame times without moving contacts or the simulation clock', () => {
  const s = new Sled()
  s.setRider('skier')
  const view = rideView(s)
  Object.assign(s, { v: 18, vx: 4, vy: -6, turnRate: 2 })
  let time = 0,
    accum = 0
  for (const ms of [16, 17, 17, 8, 9, 8, 8, 14, 23, 9, 1]) {
    time += ms / 1000
    accum += ms / 1000
    while (accum >= tick) {
      s.x += s.vx * tick
      s.d += s.v * tick
      s.y += s.vy * tick
      s.contactYaw += s.turnRate * tick
      accum -= tick
    }
    const before = [s.x, s.y, s.d, s.contactYaw, s.travel]
    const visible = view(accum)
    assert.ok(Math.abs(visible.d - 18 * time) < 1e-9 && Math.abs(visible.x - 4 * time) < 1e-9)
    assert.ok(Math.abs(visible.contactYaw - 2 * time) < 1e-9)
    assert.deepEqual([s.x, s.y, s.d, s.contactYaw, s.travel], before)
    assert.ok(visible.skiing && visible.air === s.air)
  }
})

test('the lens still lowers above cruising speed and reduced motion disables the extra movement', () => {
  const s = new Sled()
  s.setRider('skier')
  const lens = new ChaseLens()
  s.v = 21
  lens.update(s, 0, 0, false, 2)
  const height = lens.up
  s.v = 28
  lens.update(s, 0, 0, false, 2)
  assert.ok(lens.up < height - 0.07)
  lens.update(s, 0, 0, true, 1 / 60)
  assert.equal(lens.speedLoad, 0)
  assert.equal(lens.up, 3.31)
})

test('isometric keeps the turn exit and the trail on screen at speed', () => {
  for (const aspect of [440 / 956, 1, 16 / 9]) {
    const camera = new PerspectiveCamera(54, aspect)
    const rig = chaseCamera(camera)
    const s = new Sled()
    const portrait = Math.min(1, Math.max(0, (1.2 - aspect) * 1.33))
    for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
      s.setRider(rider)
      for (const angle of [-0.8, 0, 0.8]) {
        rig.reset(s)
        const line = new Vector3(Math.sin(angle), -0.31 * Math.cos(angle), -Math.cos(angle))
        const point = (distance: number) =>
          new Vector3(s.x, s.y, -s.d).addScaledVector(line, distance).project(camera)
        s.v = 21 * Math.cos(angle)
        s.vx = 21 * Math.sin(angle)
        rig.follow(s, 1, 1, portrait, false, 1, 2, false, true)
        camera.updateMatrixWorld()
        const feet = point(0)
        assert.ok(feet.y < -0.1 && feet.y > -0.6 && Math.abs(feet.x) < 0.5)
        for (const d of [-4, 15]) {
          const p = point(d)
          assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1)
        }
        // Check the rate at which a fixed patch of snow crosses the
        // foreground, in fractions of screen height per second.
        const delta = point(-3).sub(point(-3 - 21 / 60))
        assert.ok(Math.hypot(delta.x * aspect, delta.y) * 30 > 0.52)
      }
    }
  }
})

test('isometric follows travel through a spin and respects reduced motion', () => {
  const camera = new PerspectiveCamera(54, 0.5)
  const rig = chaseCamera(camera)
  const s = new Sled()
  s.setRider('snowboarder')
  s.v = 22
  rig.reset(s)
  const frame = (reduced: boolean) => {
    rig.follow(s, 1, 1, 1, reduced, 1, 1 / 60, false, true)
    camera.updateMatrixWorld()
    return camera.matrixWorld.clone()
  }
  const fast = frame(false)
  s.yaw = s.contactYaw = Math.PI
  s.air.switchStance = true
  rig.reset(s)
  assert.deepEqual(frame(false), fast)
  s.passBy = 1
  assert.notDeepEqual(frame(false), fast)
  const steady = frame(true)
  rig.impact(1, 'collision')
  s.passBy = -1
  assert.deepEqual(frame(true), steady)
  assert.equal(camera.fov, 24)
})
