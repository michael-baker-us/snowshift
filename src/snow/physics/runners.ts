import { roofGrade, roofHeight } from '../crown/contact.ts'
import { approach, clamp, mix, smooth } from '../../shared/math.ts'
import { spotsRail } from './grind.ts'
import { inPark, railSlope } from '../terrain/park.ts'
import { grade, height, powderDepth } from '../terrain/heightfield.ts'
import { tick } from './physicsClock.ts'
import type { Contact } from './contact.ts'
import type { Sled } from './sled.ts'

export function alignToTerrain(sled: Sled, { cosine, sine }: Contact) {
  sled.travel += tick * Math.hypot(sled.v, sled.vx, sled.vy)
  if (sled.motor) {
    const forward = sled.v * cosine - sled.vx * sine
    const rolling = forward * (1 - 0.83 * sled.brake)
    sled.trackDistance += tick * (rolling + sled.throttle * (sled.ground ? 2.1 : 3.6))
  }
  // Start an airborne pose from the same plane as the planted gear,
  // including a steep takeoff or a turn on a bank.
  if (!sled.motor && !sled.ground && !sled.fallen && sled.air.airtime <= tick) {
    const [gx, gd] =
      sled.slope === railSlope
        ? railSlope
        : inPark
          ? grade(sled.x - sled.vx * tick, sled.d - sled.v * tick, true)
          : sled.slope!
    const c = Math.cos(sled.contactYaw),
      t = Math.sin(sled.contactYaw)
    sled.pitch = Math.atan(gd * c - gx * t)
    sled.roll = Math.atan((gx * c + gd * t) * Math.cos(sled.pitch)) - sled.edge * 0.084
    return
  }
  if (!sled.motor && sled.ground) return
  const yaw = sled.yaw
  // Spot the landing. During flight, the base follows the trajectory
  // and then lines up with the approaching snow before it touches.
  const reach = Math.min(0.31, sled.air.remaining)
  const [bank, fall] = sled.ground
    ? sled.slope!
    : inPark && !sled.motor && !sled.fallen && spotsRail(sled, reach)
      ? railSlope
      : (sled.roof ? roofGrade : grade)(sled.x + reach * sled.vx, sled.d + reach * sled.v)
  const surfacePitch = Math.atan(fall * Math.cos(yaw) - bank * Math.sin(yaw))
  const ballistic = Math.atan2(sled.vy, Math.max(4, sled.v))
  // Cancelling a trick clears its landing prediction. Use the actual
  // gap so a rider in free fall does not trace bumps in the slope below.
  const align = sled.ground
    ? 1
    : sled.fallen
      ? smooth(1 - (sled.y - (sled.roof ? roofHeight : height)(sled.x, sled.d)) / 1.6)
      : 1 - clamp((sled.air.remaining - 0.05) / 0.31, 0, 1)
  sled.pitch = approach(sled.pitch, mix(ballistic, surfacePitch, align), 5 + align * 14, tick)
  sled.roll = approach(
    sled.roll,
    Math.atan(bank * Math.cos(yaw) + fall * Math.sin(yaw)) * align - sled.edge * 0.084,
    8 + align * 6,
    tick,
  )
}

export function updateRunners(
  sled: Sled,
  { cosine, sine, left, right, sideSlip, engaged }: Contact,
) {
  const ride = sled.ride
  for (const blade of sled.runners) {
    blade.x = sled.x + blade.side * (sled.spacing * cosine + sled.stagger * sine)
    blade.d = sled.d + blade.side * (sled.spacing * sine - sled.stagger * cosine)
    if (sled.motor) {
      blade.x -= ride.axle * sine
      blade.d += ride.axle * cosine
    }
    blade.depth = sled.roof
      ? 0.065
      : sled.motor
        ? powderDepth(blade.x, blade.d)
        : blade.side < 0
          ? left
          : right
    // Tail slip includes the sideways sweep behind the centre of mass.
    blade.yaw = sled.gearYaw + blade.side * sled.wedge + sled.steering
    blade.slip = sideSlip + sled.turnRate * ride.reach * 0.615 + blade.side * sled.v * sled.wedge
    blade.load = sled.ground
      ? 1 + (sled.board ? 1 : -1) * blade.side * sled.edge * 0.53 + sled.compression * 0.69
      : 0
    // The downhill ski carries most of a hockey stop. On a board,
    // the uphill steel edge cuts and the downhill edge clears the snow.
    if (sled.ground && sled.brakeEdge) {
      const bias = sled.board ? -0.93 : 0.54
      const support = 1 + bias * blade.side * Math.sign(sled.brakeEdge) + sled.compression * 0.69
      blade.load = mix(blade.load, support, Math.abs(sled.brakeEdge))
    }
    if (sled.stride.boardContact) {
      blade.x += sled.stride.boardContact * sine
      blade.d -= sled.stride.boardContact * cosine
      blade.yaw += sled.stride.boardYaw
    } else if (sled.skiing && sled.stride.effort) {
      const side = blade.side
      const back = sled.stride.skateBack(side)
      const across = side * sled.stride.spread(side)
      blade.x += across * cosine + back * sine
      blade.d += across * sine - back * cosine
      blade.yaw += sled.stride.skateYaw(side)
      blade.load *=
        (1 - 0.56 * side * sled.stride.swing) * smooth(1 - sled.stride.lift(side) / 0.04)
    }
    blade.load *= 1 - 0.38 * sled.revert.release
    const digging =
      0.38 * sled.slash +
      0.51 * sled.skid +
      0.24 * Math.abs(sled.edge) +
      0.44 * sled.brake +
      0.24 * blade.depth
    blade.churn = clamp(
      (digging + 0.42 * sled.compression) * blade.load * engaged * (1 - sled.ice),
      0,
      1,
    )
  }
  if (sled.motor) {
    const track = sled.track
    track.x = sled.x + 0.575 * sine
    track.d = sled.d - 0.575 * cosine
    track.yaw = sled.yaw
    track.depth = sled.roof ? 0.065 : powderDepth(track.x, track.d)
    track.load = sled.ground ? 1.29 + sled.compression * 0.6 : 0
    track.slip = sideSlip + 0.575 * sled.turnRate
    track.churn = clamp(
      (0.12 +
        0.36 * sled.skid +
        0.34 * sled.throttle +
        0.41 * sled.brake +
        0.22 * track.depth +
        0.4 * sled.compression) *
        engaged *
        (1 - sled.ice),
      0,
      1,
    )
  }
}
