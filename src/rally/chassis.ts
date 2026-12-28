import type { Group } from 'three/webgpu'
import { clamp } from '../shared/math.ts'
import { axle, position, tyreRadius } from './stage.ts'
import type { RallyCar } from './drive.ts'

// Shared by the live car, recorded rival and replay. The shell is child zero.
// Hubs travel along the chassis' local up axis, even on a steep side slope.
export function poseCar(root: Group, car: RallyCar) {
  const p = position(car.s, car.r)
  root.position.set(p.x, car.y, p.z)
  root.rotation.set(car.pitch, -car.heading, car.roll, 'YXZ')
  const cosPitch = Math.cos(car.pitch)
  const up = Math.max(0.4, cosPitch * Math.cos(car.roll))
  const rise = Math.sin(car.pitch)
  const bank = Math.sin(car.roll) * cosPitch
  const steer = Math.tan(car.wheel)
  for (let i = 0; i < 4; i++) {
    const hub = root.children[i + 1]
    const { f, side, y } = car.contact(i)
    const plane = car.y + f * rise + side * bank
    const travel = clamp((y - plane) / up, -0.108 * car.setup.travel, 0.085 * car.setup.travel)
    hub.scale.setScalar(car.setup.tyre)
    hub.position.set(side, tyreRadius * car.setup.tyre + travel, -f)
    // The inside wheel traces a smaller circle at full lock (Ackermann).
    const lock = i < 2 ? Math.atan2(steer, 1 - (side * steer) / (2 * axle)) : 0
    const spin = i < 2 ? car.spin : car.rearSpin
    hub.rotation.set(side < 0 ? spin : -spin, (side < 0 ? Math.PI : 0) - lock, 0, 'YXZ')
  }
}
