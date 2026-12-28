import { Vector3, type PerspectiveCamera } from 'three/webgpu'
import { approach, clamp, type Sled } from './pass.ts'

// Ease into the faster lens over the speeds reached on a normal run. Use
// ground speed so a vertical hop in place doesn't pump the field of view.
export class ChaseLens {
  speed = 0
  rush = 0
  lift = 0
  fov = 56
  back = 0
  up = 0
  readonly flow = new Vector3()

  reset() {
    this.speed = this.rush = this.lift = 0
    this.flow.setScalar(0)
  }

  update(s: Sled, portrait: number, flight: number, reduced: boolean, dt: number) {
    const speed = Math.hypot(s.v, s.vx)
    this.speed = approach(this.speed, speed, s.brake > 0.1 ? 6 : 3.8, dt)
    const t = clamp((this.speed - 2) / 19, 0, 1)
    this.rush = reduced ? 0 : t * (1.65 - 0.65 * t)
    this.lift = approach(this.lift, flight, flight > this.lift ? 6 : 3.5, dt)
    const effort = s.motor ? s.throttle : s.tuck
    const pull = this.rush * (1 - this.lift * 0.55)
    // Bring foreground snow closer as the lens widens. Give the rider
    // room to rotate in flight and settle back down after touchdown.
    this.back = s.motor ? 6.22 + portrait * 0.68 - pull * 1.68 : 4.85 - pull * 1.48
    this.up = s.motor ? 3.94 + portrait * 0.37 - pull * 0.88 : 3.31 - pull * 0.86 - s.tuck * 0.24
    this.fov = 56 + portrait * 10 + this.rush * (17 + effort * 2.4)
  }

  // Project the rider's velocity into screen space. Divide by view depth
  // per pixel so nearby trees sweep by while the skyline stays sharp.
  project(camera: PerspectiveCamera, s: Sled) {
    const flow = this.flow
    if (!this.rush) return flow.setScalar(0)
    const m = camera.matrixWorld.elements
    const x = s.vx,
      y = s.vy,
      z = -s.v
    const focal = 0.5 / Math.tan((camera.fov * Math.PI) / 360)
    return flow
      .set(
        (-(m[0] * x + m[1] * y + m[2] * z) * focal) / camera.aspect,
        (m[4] * x + m[5] * y + m[6] * z) * focal,
        -(m[8] * x + m[9] * y + m[10] * z),
      )
      .multiplyScalar(this.rush)
  }
}
