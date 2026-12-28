import { readModel } from '../scripts/readModel.ts'
import { carKits } from '../src/game/vehicleAssets.ts'
import type { Car } from '../src/game/vehicles.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Object3D, Vector3 } from 'three/webgpu'
import { RallyControls } from '../src/rally/controls.ts'
import { RallyCar, step } from '../src/rally/drive.ts'
import { axle, ground, track, tyreRadius } from '../src/rally/stage.ts'
import { assembleCar, poseCar } from '../src/rally/chassis.ts'
import { capture, playback, type Tape } from '../src/rally/recording.ts'

function drive(car: RallyCar, controls: RallyControls, seconds: number) {
  for (let i = 0; i < Math.round(seconds / step); i++)
    car.advance(controls.read(car.speed, car.yawRate, false))
}

test('a quick correction stays precise at 133 km/h and settles before the next input', () => {
  const controls = new RallyControls()
  const car = new RallyCar()
  car.speed = 37
  controls.keyDown('KeyD')
  drive(car, controls, 0.15)
  assert.ok(car.steering > 0.18 && car.steering < 0.5)
  controls.keyUp('KeyD')
  drive(car, controls, 0.25)
  assert.ok(Math.abs(car.yawRate) < 0.05 && Math.abs(car.slide) < 0.25)
  drive(car, controls, 0.56)
  assert.ok(car.r > 0.35 && car.r < 1)
  assert.ok(car.heading > 0.01, 'releasing the wheel must not steer back towards the course')
})

test('sensitivity scales corrections, keeps full lock and preserves taps between frames', () => {
  const controls = new RallyControls()
  controls.keyDown('ArrowLeft')
  controls.keyUp('ArrowLeft')
  assert.ok(controls.read(23, 0, false).steer < 0)
  controls.reset()
  assert.equal(controls.read(23, 0, false).steer, 0)
  controls.keyDown('ArrowRight')
  controls.sensitivity = 0.6
  const gentle = controls.read(30, 0, false).steer
  for (let i = 0; i < 95; i++) controls.read(30, 0, false)
  assert.equal(controls.read(30, 0, false).steer, 1)
  controls.reset()
  controls.sensitivity = 1.5
  controls.keyDown('KeyD')
  assert.ok(controls.read(30, 0, false).steer > gentle * 2)
  controls.keyDown('KeyA')
  assert.equal(controls.read(30, 0, false).steer, 0)
})

test('touch has a quiet centre, one-finger throttle and independent brake and drift', () => {
  const controls = new RallyControls()
  const read = () => controls.read(27, 0, true)
  controls.press(1, 100, 500, 430, 932)
  assert.equal(controls.press(2, 250, 600, 430, 932), false)
  controls.move(1, 103, 508)
  assert.deepEqual(read(), { gas: 1, steer: 0, brake: 0, hand: false })
  controls.move(1, 100, 546)
  assert.ok(read().gas < 0.5 && read().gas > 0 && !read().brake)
  controls.move(1, 100, 598)
  assert.ok(read().gas === 0 && read().brake > 0.4 && read().brake < 1)
  controls.move(1, 285, 500)
  assert.equal(read().steer, 1)
  assert.ok(read().gas > 0 && read().gas < 0.4)
  controls.move(1, 263, 500)
  assert.ok(read().steer < 0.8)
  controls.brake = controls.hand = true
  controls.release(2)
  assert.ok(read().steer > 0 && read().hand && read().brake === 1 && read().gas === 0)
  controls.reset()
  assert.deepEqual(read(), { gas: 1, steer: 0, brake: 0, hand: false })
})

test('direct pad and edge drags can steer both ways without lifting the thumb', () => {
  const controls = new RallyControls()
  const read = () => controls.read(18, 0, true)
  controls.press(1, 25, 800, 430, 932, { left: 18, width: 86 })
  assert.equal(read().steer, -1)
  controls.move(1, 61, 862)
  assert.equal(read().steer, 0)
  assert.equal(read().gas, 1)
  controls.move(1, 96, 800)
  assert.equal(read().steer, 1)
  controls.release(1)
  controls.press(3, 395, 650, 430, 932)
  controls.move(3, 426, 651)
  assert.equal(read().steer, 1)
})

test('steering at rest cannot creep sideways and the handbrake only locks the rear wheels', () => {
  const car = new RallyCar()
  const controls = new RallyControls()
  controls.keyDown('KeyA')
  controls.brake = true
  drive(car, controls, 1)
  assert.equal(car.r, 0)
  assert.equal(car.yaw, 0)
  controls.reset()
  controls.keyDown('KeyW')
  drive(car, controls, 2.9)
  controls.hand = true
  controls.keyDown('KeyD')
  drive(car, controls, 0.22)
  const { spin, rearSpin } = car
  drive(car, controls, 0.19)
  assert.ok(car.spin - spin > 8 && car.rearSpin - rearSpin < 0.1)
  assert.ok(car.slide < -1.35)
  controls.reset()
  drive(car, controls, 0.46)
  assert.ok(Math.abs(car.slide) < 0.45)
  car.recover()
  assert.equal(car.spin + car.rearSpin + car.throttle + car.handbrake, 0)
})

for (const model of Object.keys(carKits) as Car[])
  test(
    model + ' wheel centres stay inside the four arches on steep banks, in flight and during replay',
    async () => {
      const car = new RallyCar(model)
      const rig = assembleCar(await readModel(carKits[model].file), model)
      const wheel = rig.wheels[0].geometry
      wheel.computeBoundingBox()
      assert.ok(Math.abs(wheel.boundingBox!.max.y - tyreRadius) < 0.02)
      assert.equal(new Set(rig.wheels).size, 4)
      assert.ok(rig.wheels.every((hub) => hub.geometry === wheel))
      rig.root.add(new Object3D())
      rig.root.children.reverse()
      const tape: Tape = []
      for (const sign of [-1, 1]) {
        Object.assign(car, {
          time: car.time + 1,
          s: 120,
          r: sign * 7,
          yaw: -0.2,
          y: ground(120, sign * 7) + 1,
          roll: sign * 1.13,
          pitch: -0.42,
          wheel: 0.31,
          spin: 92,
          rearSpin: 81,
        })
        capture(tape, car)
        const replay = new RallyCar(model)
        assert.ok(playback(tape, car.time, replay))
        assert.equal(replay.rearSpin, 81)
        poseCar(rig, replay)
        rig.root.updateMatrixWorld()
        const { shell } = rig
        for (let i = 0; i < 4; i++) {
          const wheel = rig.wheels[i]
          const hub = shell.worldToLocal(wheel.getWorldPosition(new Vector3()))
          assert.ok(Math.abs(hub.x - (i % 2 ? track : -track)) < 1e-6)
          assert.ok(Math.abs(hub.z - (i < 2 ? -axle : axle)) < 1e-6)
          assert.equal(wheel.scale.x, car.setup.tyre)
          assert.ok(Math.abs(hub.y - tyreRadius * car.setup.tyre) < 0.11 * car.setup.travel)
          const axis = new Vector3(1, 0, 0).transformDirection(wheel.matrixWorld)
          assert.ok(
            Math.abs(axis.dot(new Vector3(0, 1, 0).transformDirection(shell.matrixWorld))) < 1e-6,
          )
        }
      }
      const old = tape.map((row) => row.slice(0, -1))
      assert.ok(playback(old, car.time, car))
      assert.equal(car.rearSpin, car.spin)
    },
  )
