import { Vector3, type PerspectiveCamera } from 'three/webgpu'
import { approach, clamp, mix } from '../shared/math.ts'
import { height } from './terrain.ts'
import { inPark } from './park.ts'
import type { Sled } from './physics.ts'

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

export function chaseCamera(camera: PerspectiveCamera) {
  const lens = new ChaseLens()
  let anchorX = 0,
    anchorY = 0,
    lead = 0,
    orbit = 0,
    look = 0.297,
    camRoll = 0,
    shake = 0
  function reset(s: Sled) {
    lens.reset()
    shake = anchorX = lead = orbit = camRoll = 0
    anchorY = s.y
    look = 0.297
  }

  function impact(force: number, kind: 'brush' | 'collision' | 'landing') {
    if (kind === 'brush') shake = Math.max(shake, force * 0.38)
    else shake = kind === 'landing' ? force * force * 0.29 : force
  }

  function follow(
    s: Sled,
    motion: number,
    zoom: number,
    portrait: number,
    reduced: boolean,
    time: number,
    dt: number,
  ) {
    const human = !s.motor
    anchorX = approach(anchorX, s.x, reduced ? 12 : 8, dt)
    // Look a little into the actual path, even when the board is sideways.
    const anticipation = clamp(s.vx * 0.011, -0.085, 0.085) * motion
    lead = approach(lead, reduced ? 0 : anticipation, 8, dt)
    // Swing behind a traverse, independent of any spin or switch stance.
    const bearing = Math.atan2(s.vx, Math.max(4, s.v))
    orbit = approach(orbit, bearing * motion * (reduced ? 0.32 : 0.64), 5, dt)
    // Let the vehicle move vertically in frame on takeoff and soak up landings.
    const rise = Math.max(0, s.y - height(s.x, s.d))
    const flight = clamp(rise * 0.78, 0, 1)
    anchorY = approach(
      anchorY,
      s.y + 0.054 * s.vy - Math.min(1.2, 0.13 * rise) - 0.26 * s.compression,
      11 - 3 * flight,
      dt,
    )
    lens.update(s, portrait, flight, reduced, dt)
    const framing = (inPark ? 1.14 : 1) * zoom
    const reach = framing * mix(human ? 4.25 : 5.45 + portrait * 0.93, lens.back, motion)
    const back = reach * Math.cos(orbit)
    const up = framing * mix(human ? 2.45 + portrait * 0.16 : 3.23 + portrait * 0.37, lens.up, motion)
    // A small over-the-shoulder offset keeps both bindings visible on a glide.
    const shoulder = s.board ? -0.84 * motion * zoom : 0
    const camX = mix(anchorX, s.x, 0.57) + shoulder - reach * Math.sin(orbit)
    const camY = Math.max(anchorY + up, height(camX, s.d - back) + 1.1 - 0.35 * lens.rush)
    shake = reduced ? 0 : shake * Math.exp(-dt * 6)
    camera.position.set(
      camX + shake * 0.1 * Math.sin(102 * time),
      camY + shake * 0.14 * Math.cos(133 * time),
      -s.d + back,
    )
    // In flight follow the arc gently. Avoid pitching down at the
    // knuckle when the terrain rolls away underneath the rider.
    const ahead = height(s.x + Math.sin(orbit) * 13, s.d + Math.cos(orbit) * 13)
    const gradeLook = 0.312 + clamp((s.y - ahead - 4) * 0.026, -0.1, 0.16)
    look = approach(
      look,
      mix(0.297 - portrait * 0.021, mix(gradeLook, 0.31 - 0.006 * s.vy, flight * 0.78), motion),
      4,
      dt,
    )
    camRoll = approach(camRoll, reduced ? 0 : -s.edge * (0.044 + lens.rush * 0.027), 6, dt)
    camera.rotation.set(
      -look,
      -Math.atan2(s.x - camX + shoulder, back) - lead + Math.atan2(shoulder, back) * 0.81,
      camRoll,
      'YXZ',
    )
    camera.fov = lens.fov
    camera.updateProjectionMatrix()
  }
  return { lens, reset, impact, follow }
}
