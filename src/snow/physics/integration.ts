import { mountainLimit } from '../terrain/trails.ts'
import { approach, clamp, mix, smooth, sq } from '../../shared/math.ts'
import type { DriveCommand } from '../types.ts'
import { mountain, inPark } from '../terrain/park.ts'
import { center } from '../terrain/heightfield.ts'
import { tick } from './physicsClock.ts'
import type { Contact } from './contact.ts'
import type { Sled } from './sled.ts'

export const gravityAcceleration = 9.81

export function airCoast(speed: number, h: number) {
  return inPark
    ? Math.exp(-0.0021 * speed * h)
    : 1 - (0.017 * sq(Math.max(0, speed - 19)) * h) / Math.max(1, speed)
}

// The trial uses direct steering. Turn the available momentum instead
// of adding lateral speed on top of the full downhill speed.
function steerTrial(s: Sled, gx: number, speed: number, turn: number, straighten: boolean) {
  const carve = s.fallen || straighten ? 0 : mix(s.steer, turn, 0.22) * (1 + s.slash * 0.28)
  const uphill =
    s.x * carve > 0 && Math.abs(s.x) > 128
      ? Math.max(smooth((Math.abs(s.x) - 128) / 43), smooth((gx * Math.sign(carve) - 0.3) / 0.8))
      : 0
  const angle = carve * 0.66 * (1 - uphill)
  const lateral = approach(s.vx, speed * Math.sin(angle), straighten ? 24 : turn ? 14 : 19, tick)
  s.vx = clamp(lateral, -speed, speed)
  s.v = Math.sqrt(Math.max(0, speed * speed - s.vx * s.vx))
}

export function integrate(sled: Sled, [gx, gd]: number[], contact: Contact, input: DriveCommand) {
  const ride = sled.ride
  const { speed, engaged, pressure, bearing, highSpeedDrag, sideSlip } = contact
  sled.drag = 0
  if (sled.ground) {
    const slip = sled.vx * Math.cos(sled.yaw) + sled.v * Math.sin(sled.yaw)
    const gravity = gravityAcceleration / (1 + gx * gx + gd * gd)
    const load = 1 - 0.25 * Math.min(1.45, sled.unload) + 0.12 * sled.compression
    // Loose snow on a steep cross-slope cannot hold a full edge.
    const margin = (mountain ? mountainLimit : 119) - Math.abs(sled.x - center(sled.d))
    const support = inPark ? 1 : 1 - 0.91 * clamp(((mountain ? 31 : 21) - margin) / 10, 0, 1)
    // On polished ice a flat base drifts. Rolling up on the steel
    // edge restores some bite without redirecting momentum instantly.
    const weight = Math.abs(sled.steer)
    const biteOnIce = 1 - sled.ice * (0.61 - 0.21 * weight)
    const traction = (1 - 0.26 * sled.brake) * load * support * biteOnIce
    const cap =
      (ride.cap - 6 * sled.powder) * traction * (1 + sled.slash * (sled.motor ? 0.22 : 0.38))
    // Pressure steers the actual travel direction, even while the upper
    // body is catching up. Ease off as the skis turn up the mountain.
    const sideAngle = Math.sign(sled.steer) * bearing
    const across = smooth((sideAngle - (inPark ? 0.76 : 1.12)) / 0.63)
    // Releasing pressure ends the cut before the rider finishes standing up.
    const straighten = input.straighten && !input.turn
    const turn = input.turn ?? 0
    const pressureOnEdge = sled.motor
      ? mix(0.38, 1, smooth(Math.abs(turn) * 5))
      : turn * sled.steer < 0
        ? 0.12
        : mix(0.54, 1, smooth(Math.abs(turn) * 4))
    const edgeSet = Math.abs(sled.brakeEdge)
    const bite =
      (1 - sled.revert.release) *
      sled.steer *
      pressureOnEdge *
      (0.85 + 0.15 * weight) *
      (1 - across) *
      (1 - 0.92 * edgeSet)
    // Neutral means glide along the current velocity. Resist gravity
    // across the runners while allowing full acceleration along them.
    // Steep banks, powder and near-stalls still wash the edge downhill.
    const traverse = smooth((Math.abs(bearing) - 0.64) / 0.78)
    const hold = smooth((speed - 3) / 6) * (1 - traverse) * traction * (1 - 0.46 * sled.powder)
    const crossSlope = (gravity * (gx * sled.v - gd * sled.vx)) / Math.max(1, speed)
    // Near straight, damp small lateral drift. At low speeds a loaded
    // edge skids more readily than a flat ski.
    const carry = smooth((speed - 3 - 9 * weight) / 6) * smooth(Math.abs(sled.vx) / 1.2)
    const resistance = mix(1.32, 0.09 + 0.16 * sled.powder + 0.88 * traverse, carry)
    const scrub =
      sled.vx *
      biteOnIce *
      (straighten
        ? 5 + 1.25 * smooth((speed - 12) / 8)
        : resistance * (1 - weight) + 1.32 * sled.brake)
    const supportForce = crossSlope * hold * (1 - weight) * 0.9
    // Setting the opposite edge builds a bank of loose snow to push
    // against. Keep the same load and slope limits on the extra support.
    const bankForce = 5 * sled.powder * traction
    // Reward an intentional edge change across a fast traverse. Fade
    // out as the line straightens and keep the same traction ceiling.
    const counter = smooth(-bearing * sled.steer * 1.6)
    const redirect =
      !sled.motor && turn * sled.steer > 0
        ? smooth(-bearing * turn * 3) * smooth((speed - 6) / 10)
        : 0
    const force =
      (cap + bankForce) *
        bite *
        (1 + 0.19 * redirect * biteOnIce) *
        clamp(speed / (11 - 2 * weight), 0, 1) +
      supportForce -
      scrub
    const available = cap + counter * bankForce
    const grip = sled.fallen ? 0 : clamp(force, -available, available)
    // Only a turn or an explicit correction rolls the rider onto an edge.
    const bank = (grip / available) * (straighten ? 0.64 : smooth(weight * 4))
    sled.edge = approach(sled.edge, bank, sled.motor ? 20 : 13, tick)
    sled.skid = approach(sled.skid, sled.fallen ? 1 : clamp(Math.abs(sideSlip) / 4, 0, 1), 16, tick)
    // Rotate momentum with a bounded edge force. Scrubbing across the
    // runner and pushing loose snow both dissipate energy.
    // Freshly displaced volume per metre from the preceding contact step.
    const plow = (sled.runners[0].plow + sled.runners[1].plow) * 0.5 + sled.track.plow * 0.4
    const tuck = pressure ? 0 : sled.tuck
    // Once the bases are across the slope, increasing edge angle
    // converts the sideslip into a stop. A wedge scrubs more gently.
    const braking =
      ride.brake *
      (1 - sled.ice * 0.49) *
      (sled.motor ? 1 : sled.board ? 0.67 + 0.51 * edgeSet : 0.77 + 0.55 * edgeSet)
    const drag =
      (sled.fallen ? 4.2 + 3.7 * sled.powder + speed * (0.27 + 0.19 * sled.fall) : 0.047) *
        (1 - 0.48 * sled.ice) +
      highSpeedDrag +
      0.00215 * speed * speed * (1 - 0.58 * tuck) +
      sled.powder * (0.22 + 0.009 * speed * speed) +
      plow * (0.46 + 0.005 * speed * speed) +
      0.09 * Math.abs(grip) * sq(sled.steer) +
      (Math.abs(grip * slip) * (0.51 - 0.23 * sled.slash)) / Math.max(3, speed) +
      sled.slash * (0.4 + 0.065 * speed) * biteOnIce +
      sled.revert.release * Math.abs(sideSlip) * (0.29 + 0.38 * sled.powder) * biteOnIce +
      sled.brake * braking
    sled.drag = drag
    // Model a rider pushing into the descent at low speed. This fades
    // into the aerodynamic gain and cannot add thrust on flats or in flight.
    const push =
      tuck *
      clamp(-gd * gravity * 0.34, 0, 1.1) *
      clamp(1 - speed / 21, 0, 1) *
      (1 - 0.72 * sled.powder)
    // The belt drives only in contact. Traction falls in powder, when
    // skidding sideways and near the top of the drive's speed range.
    const drive = pressure
      ? 0
      : sled.throttle *
        6.8 *
        clamp(1 - speed / (inPark ? 26 : 34), 0, 1) *
        (1 - 0.41 * sled.powder - 0.25 * sled.skid) *
        (1 - sled.ice * 0.42)
    const along = Math.max(0, speed + (push + drive - drag) * tick)
    if (sled.trial) {
      // Use the slope along the actual line. A traverse across a steep
      // face gains less speed than pointing straight down the fall line.
      const grade = speed > 0 ? (gx * sled.vx + gd * sled.v) / speed : gd
      const glide = along - grade * gravity * tick
      const minimum = pressure || sled.fallen || speed >= 2 ? 0 : speed + tick * (2 - speed)
      steerTrial(sled, gx, Math.max(minimum, glide), turn, !!straighten)
    } else {
      // A runner entering loose snow slows first. Turn towards it without
      // adding energy or pulling a stationary rider downhill. Edging
      // deliberately across a drift resists the yaw.
      const split = contact.right - contact.left
      const pull = split * Math.min(4.5, 0.012 * speed * speed) * (1 - 0.7 * weight)
      const heading = bearing + ((grip + (sled.fallen ? 0 : pull)) * tick) / Math.max(speed, 1)
      const glide = along * Math.cos(heading) - gd * gravity * tick
      sled.v = Math.max(
        inPark ? 0 : -speed,
        pressure || sled.fallen || speed >= 2
          ? glide
          : Math.max(glide, sled.v + tick * (2 - sled.v)),
      )
      sled.vx = along * Math.sin(heading) - gx * gravity * tick * engaged
    }
    if ((sled.fallen || (pressure > 0 && pressure * braking > -gd * gravity)) && speed < 0.12)
      sled.v = sled.vx = 0
    sled.vy = gx * sled.vx + gd * sled.v
  } else {
    const coast = airCoast(speed, tick)
    sled.v *= coast
    sled.vx *= coast
    sled.vy -= tick * gravityAcceleration
    sled.edge = approach(sled.edge, 0, 7, tick)
    sled.skid = 0
  }
  // Edge grip resists the crosswind. Airborne the entire sled can drift.
  const cross = sled.wind - sled.vx
  const exposure = sled.ground ? 1 - 0.46 * sled.tuck - 0.32 * Math.abs(sled.edge) : 1
  // Airflow is sheltered by the banks of the park. Over a long jump
  // a strong crosswind can still drift the rider out of the landing.
  const windDrag = sled.ground ? 0.0021 * exposure : 0.009
  if (!sled.trial)
    sled.vx += tick * engaged * cross * Math.abs(cross) * windDrag * (inPark ? 0.34 : 1)
  sled.d += tick * sled.v
  sled.x += tick * sled.vx
  sled.y += tick * sled.vy
  if (!inPark && !sled.trial) {
    const u = sled.x - center(sled.d)
    const limit = mountain ? mountainLimit : 119
    if (Math.abs(u) > limit) {
      sled.x = center(sled.d) + limit * Math.sign(u)
      sled.vx = -sled.vx * 0.15
    }
  }
}
