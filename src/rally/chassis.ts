import { Group, Mesh, type Object3D } from 'three/webgpu'
import { modelMesh } from '../shared/models.ts'
import { cars, type Car } from '../game/vehicles.ts'
import { carKits } from '../game/vehicleAssets.ts'
import { clamp } from '../shared/math.ts'
import { axle, position, tyreRadius, wheelMounts } from './stage.ts'
import type { RallyCar } from './drive.ts'

// Keep direct references to the hubs. A light, decal or extra model node
// can then be inserted or reordered without becoming a wheel during replay.
export function chassis(shell: Mesh, wheel: Mesh, tyre: number) {
  const root = new Group()
  const wheels = wheelMounts.map(({ f, side }) => {
    const hub = wheel.clone()
    hub.scale.setScalar(tyre)
    hub.position.set(side, tyreRadius * tyre, -f)
    hub.rotation.set(0, side < 0 ? Math.PI : 0, 0, 'YXZ')
    return hub
  })
  // Preserve the Garage bake's vertex order (left pair, then right pair).
  const [frontLeft, frontRight, rearLeft, rearRight] = wheels
  root.add(shell, frontLeft, rearLeft, frontRight, rearRight)
  return { root, shell, wheels }
}

export function assembleCar(scene: Object3D, model: Car) {
  const shell = modelMesh(scene, carKits[model].mesh)
  return chassis(shell, modelMesh(scene, 'Wheel'), cars[model].tyre)
}

export type Chassis = ReturnType<typeof chassis>

// Hubs travel along the chassis' local up axis, even on a steep side slope.
export function poseCar({ root, wheels }: Chassis, car: RallyCar) {
  const p = position(car.s, car.r)
  root.position.set(p.x, car.y, p.z)
  root.rotation.set(car.pitch, -car.heading, car.roll, 'YXZ')
  const cosPitch = Math.cos(car.pitch)
  const up = Math.max(0.4, cosPitch * Math.cos(car.roll))
  const rise = Math.sin(car.pitch)
  const bank = Math.sin(car.roll) * cosPitch
  const steer = Math.tan(car.wheel)
  for (let i = 0; i < wheels.length; i++) {
    const hub = wheels[i]
    const { f, side, y } = car.contact(i)
    const plane = car.y + f * rise + side * bank
    const travel = clamp((y - plane) / up, -0.108 * car.setup.travel, 0.085 * car.setup.travel)
    hub.position.y = tyreRadius * car.setup.tyre + travel
    // The inside wheel traces a smaller circle at full lock (Ackermann).
    const lock = i < 2 ? Math.atan2(steer, 1 - (side * steer) / (2 * axle)) : 0
    const spin = i < 2 ? car.spin : car.rearSpin
    hub.rotation.set(side < 0 ? spin : -spin, (side < 0 ? Math.PI : 0) - lock, 0, 'YXZ')
  }
}
