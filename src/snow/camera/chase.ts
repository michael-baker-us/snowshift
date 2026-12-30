import { raceTangent } from '../prism/route.ts'
import { boostDuration } from '../prism/trial.ts'
import { projectFlow } from './optics.ts'
import { Vector3, type PerspectiveCamera } from 'three/webgpu'
import { approach, clamp, mix, smooth } from '../../shared/math.ts'
import { frameIsometric } from './isometric.ts'
import { height } from '../terrain/heightfield.ts'
import { feature, inPark, parkLength } from '../terrain/park.ts'
import type { Sled } from '../physics/sled.ts'

// Ease into the faster lens over the speeds reached on a normal run. Use
// ground speed so a vertical hop in place doesn't pump the field of view.
export class ChaseLens {
  speed = 0
  rush = 0
  lift = 0
  speedLoad = 0
  fov = 56
  back = 0
  up = 0
  readonly flow = new Vector3()

  reset() {
    this.speed = this.rush = this.lift = this.speedLoad = 0
    this.flow.setScalar(0)
  }

  update(s: Sled, portrait: number, flight: number, reduced: boolean, dt: number) {
    const speed = Math.hypot(s.v, s.vx)
    this.speed = approach(this.speed, speed, s.brake > 0.1 ? 6 : 3.8, dt)
    const t = clamp((this.speed - 2) / 19, 0, 1)
    this.rush = reduced ? 0 : t * (1.65 - 0.65 * t)
    this.lift = approach(this.lift, flight, flight > this.lift ? 6 : 3.5, dt)
    const effort = s.motor ? s.throttle : s.tuck
    // A second, slower change of perspective preserves a difference
    // between cruising and racing even when the wide lens reaches its cap.
    this.speedLoad = reduced ? 0 : smooth((this.speed - 9) / 17)
    const pull = this.rush * (1 - this.lift * 0.55)
    const low = this.speedLoad * (1 - this.lift)
    // Bring foreground snow closer as the lens widens. Give the rider
    // room to rotate in flight and settle back down after touchdown.
    this.back = s.motor ? 6.22 + portrait * 0.68 - pull * 1.68 : 4.85 - pull * 1.48
    this.up = s.motor ? 3.94 + portrait * 0.37 - pull * 0.88 : 3.31 - pull * 0.86 - s.tuck * 0.24
    this.up -= (s.motor ? 0.57 : 0.39) * low
    this.back -= (s.motor ? 0.58 : 0.37) * low
    this.fov = Math.min(
      86,
      56 +
        portrait * 10 +
        this.rush * (17 + effort * 2.4) +
        this.speedLoad * (4.2 - portrait * 2.8),
    )
  }

  // Project the rider's velocity into screen space. Divide by view depth
  // per pixel so nearby trees sweep by while the skyline stays sharp.
  project(camera: PerspectiveCamera, s: Sled) {
    return projectFlow(this.flow, camera, s.vx, s.vy, -s.v, this.rush)
  }
}

export function chaseCamera(camera: PerspectiveCamera) {
  const lens = new ChaseLens()
  const focus = new Vector3()
  let direction = 0,
    lag = 0,
    anchorY = 0,
    lead = 0,
    orbit = 0,
    trickFocus = 0,
    railView = 0,
    look = 0.297,
    camRoll = 0,
    skim = 0,
    touchdown = 0,
    dip = 0,
    shake = 0
  function reset(s: Sled) {
    lens.reset()
    shake = skim = dip = touchdown = lag = lead = orbit = trickFocus = camRoll = 0
    direction = railView = 0
    anchorY = s.y
    look = 0.297
  }

  function impact(force: number, kind: 'brush' | 'collision' | 'landing') {
    if (kind === 'landing') touchdown = Math.max(touchdown, force * force)
    if (kind === 'brush') shake = Math.max(shake, force * 0.38)
    else shake = kind === 'landing' ? force * force * 0.29 : force
  }

  // Keep a diagonal view across the slope. Lead the path of travel, so
  // pivoting into switch or spinning in the air never swings the view.
  function overhead(s: Sled, zoom: number, portrait: number, time: number, reduced: boolean) {
    const heading = reduced ? 0 : direction
    // On a narrow screen, turn farther into a traverse. Keep the rider
    // slightly inside the turn so a right-hand exit stays in frame.
    const yaw = -0.67 + 0.36 * portrait + heading * (0.43 + 0.45 * portrait)
    const aim = yaw + clamp((heading - yaw) * (1 - 0.5 * portrait), 0.06, 1.05)
    // At speed bring the near snow closer and open up the sightline
    // downhill. Leave room for the landing as the rider rises.
    const { rush, speedLoad } = lens
    const lift = reduced ? 0 : lens.lift
    const span =
      ((s.motor ? 23 : 20) + (inPark ? 1.6 : 0) - 2.4 * rush + 2.8 * lift) *
      zoom *
      Math.max(1, 0.7 / camera.aspect)
    const ahead = span * (0.22 + 0.09 * rush - 0.06 * portrait)
    const forward = Math.cos(aim) * ahead
    focus.set(
      s.x + Math.sin(aim) * ahead - 0.5 * lag - 0.24 * skim,
      anchorY + 0.65 - 0.31 * forward - 0.32 * dip,
      -s.d - forward,
    )
    const elevation = 1.02 - 0.12 * speedLoad + 0.08 * lift
    frameIsometric(camera, focus, yaw, elevation, span, 24 + 8 * rush)
    if (reduced) return
    camera.rotateZ(0.36 * camRoll - 0.026 * skim)
    if (shake) {
      camera.translateX(shake * 0.09 * Math.sin(time * 43))
      camera.translateY(shake * 0.12 * Math.cos(time * 57))
    }
  }

  function follow(
    s: Sled,
    motion: number,
    zoom: number,
    portrait: number,
    reduced: boolean,
    time: number,
    dt: number,
    styled = false,
    isometric = false,
  ) {
    const human = !s.motor
    // Follow the path of the mass. A small look into the next turn
    // starts before the traverse ends, without chasing the tips or tricks.
    // On Prism, look down the bend. Only motion across the track should
    // swing the camera sideways when the player changes lanes.
    const lateral = s.trial ? s.vx - s.v * raceTangent(s.d) : s.vx
    const balance = clamp(lateral * 0.031, -0.42, 0.42)
    lag = approach(lag, reduced ? 0 : balance, 9, dt)
    const intent = s.ground && !s.grind ? s.edge * clamp(s.v / 12, 0, 1) : 0
    const anticipation = clamp(lateral * 0.006 + intent * 0.016, -0.087, 0.087) * motion
    lead = approach(lead, reduced ? 0 : anticipation, 9, dt)
    // Swing behind a traverse, independent of any spin or switch stance.
    const bearing = Math.atan2(s.vx, Math.max(4, s.v))
    const heading = s.trial
      ? mix(Math.atan(raceTangent(s.d + 0.16 * s.v)), bearing, 0.21) * (reduced ? 0.6 : 0.94)
      : bearing * (reduced ? 0.3 : 0.57)
    orbit = approach(orbit, heading * motion, 6.2, dt)
    skim = reduced ? 0 : approach(skim, s.passBy, 13, dt)
    // Let the knees take the impact before the camera follows them.
    dip = reduced ? 0 : approach(dip, touchdown, 17, dt)
    touchdown = reduced ? 0 : touchdown * Math.exp(-dt * 9)
    // Let the vehicle move vertically in frame on takeoff and soak up landings.
    const rise = Math.max(0, s.y - height(s.x, s.d))
    const flight = clamp(rise * 0.78, 0, 1)
    anchorY = approach(
      anchorY,
      s.y + 0.054 * s.vy - Math.min(0.74, 0.095 * rise) - 0.26 * s.compression,
      11 - 3 * flight,
      dt,
    )
    lens.update(s, portrait, flight, reduced, dt)
    camRoll = approach(camRoll, reduced ? 0 : -s.edge * (0.032 + lens.rush * 0.021), 5, dt)
    shake = reduced ? 0 : shake * Math.exp(-dt * 8)
    direction = approach(direction, bearing * motion, 3.8, dt)
    // Keep the skier and the converging tracks in the bottom half of a
    // portrait frame. Pull back for landings and aerial rotation.
    const close = styled && human && !inPark ? portrait * (1 - lens.lift) : 0
    // Track the body, never the rotation. Start widening again while
    // the legs extend, before the rider needs to read the landing.
    const show =
      !reduced && human && s.air.jumping && !s.ground && !s.fallen
        ? Math.max(s.grab, s.air.moves.length ? 0.58 : 0) *
          (1 - s.air.extension) *
          clamp((s.air.duration - 0.55) / 0.48, 0, 1) *
          motion
        : 0
    trickFocus = approach(trickFocus, show, show > trickFocus ? 7 : 5, dt)
    // In flight follow the arc gently. Avoid pitching down at the
    // knuckle when the terrain rolls away underneath the rider.
    const ahead = height(s.x + Math.sin(orbit) * 13, s.d + Math.cos(orbit) * 13)
    const gradeLook = s.trial
      ? clamp(Math.atan2(s.y - ahead, 13) + 0.09, 0.21, 0.72)
      : 0.312 + clamp((s.y - ahead - 4) * 0.026, -0.1, 0.16)
    // A steep in-run should open onto the valley. At the apex, look
    // down the flight path so the painted landing comes into view.
    const spot =
      !reduced && inPark && !s.ground
        ? smooth((s.air.duration - 1.4) / 1.3) *
          smooth((s.air.airtime - 0.16) / 0.8) *
          smooth(s.air.remaining / 0.64)
        : 0
    const flightLook = s.trial ? 0.54 : 0.31 - 0.006 * s.vy + spot * 0.135
    look = approach(
      look,
      mix(0.297 - portrait * 0.021, mix(gradeLook, flightLook, flight * 0.84), motion),
      4,
      dt,
    )
    if (isometric) return overhead(s, zoom, portrait, time, reduced)
    // On an aligned approach, look just past the rider's shoulder.
    // Otherwise the entire narrow rail can hide behind a pair of skis.
    let line = 0
    if (human && inPark && !reduced && !s.fallen && Math.abs(s.x) > 7.5) {
      const deck = s.rail.deck ?? feature(Math.floor(s.d / parkLength), Math.sign(s.x))
      line =
        smooth((s.d - deck.start + 14) / 9) *
        smooth((deck.end - s.d + 3) / 5) *
        smooth((2.6 - Math.abs(s.x - deck.x)) / 1.7)
    }
    railView = approach(railView, line, 5.2, dt)
    const framing =
      (s.trial ? 1.24 : inPark ? 1.02 + 0.065 * lens.lift : 1) *
      zoom *
      (1 - close * 0.036 - 0.19 * trickFocus)
    const reach = framing * mix(human ? 4.25 : 5.45 + portrait * 0.93, lens.back, motion)
    const back = reach * Math.cos(orbit)
    const up =
      framing * mix(human ? 2.45 + portrait * 0.16 : 3.23 + portrait * 0.37, lens.up, motion) +
      0.31 * railView * zoom + (s.trial ? 1.45 * motion : 0)
    // A small over-the-shoulder offset keeps both bindings visible on a glide.
    const shoulder =
      -mix(s.board ? 0.84 : 0, 1.31, railView) * motion * zoom +
      (reduced ? 0 : 0.54 * s.fall * s.tumble.side)
    const camX = s.x - lag + shoulder - reach * Math.sin(orbit) - 0.16 * skim
    const camY = Math.max(
      anchorY + up - (human ? 0.19 * dip : 0.16 * touchdown),
      height(camX, s.d - back) + 1.1 - 0.35 * lens.rush,
    )
    camera.position.set(
      camX + shake * (human ? 0.046 * Math.sin(43 * time) : 0.1 * Math.sin(102 * time)),
      camY + shake * (human ? 0.065 * Math.cos(57 * time) : 0.14 * Math.cos(133 * time)),
      -s.d + back,
    )
    camera.rotation.set(
      -look - railView * 0.044 + close * 0.017 - (reduced ? 0 : 0.1 * s.fall),
      -Math.atan2(s.x - camX + shoulder, back) - lead + Math.atan2(shoulder, back) * 0.81,
      camRoll - skim * 0.036,
      'YXZ',
    )
    camera.fov =
      lens.fov - (reduced ? 0 : 5 * s.fall) - close * (3.4 + lens.rush * 11.5) - 4.2 * trickFocus
    if (s.trial && !reduced) {
      const remaining = s.trial.boost
      camera.fov += 6 * smooth(remaining / 0.5) * smooth((boostDuration - remaining) / 0.13)
    }
    camera.updateProjectionMatrix()
  }
  return { lens, reset, impact, follow }
}

// Draw between 120 Hz physics ticks. Project only continuous motion over
// the unconsumed fraction of a tick. Hits and trails stay on the
// simulation clock. The view inherits the live state without per-frame copies.
export function rideView(player: Sled) {
  const view: Sled = Object.create(player)
  return (remainder: number) => {
    view.x = player.x + player.vx * remainder
    view.d = player.d + player.v * remainder
    view.y = player.y + player.vy * remainder
    const rotation = player.turnRate * remainder
    view.contactYaw = player.contactYaw + rotation
    view.yaw = player.motor ? player.yaw + rotation : player.yaw
    return view
  }
}
