import { roofHeight, roofGrade, landingHeight } from '../crown/contact.ts'
import { crossing, lipWidth } from '../prism/route.ts'
import { landingSurface } from './grind.ts'
import { airCoast, gravityAcceleration } from './integration.ts'
import { approach, clamp } from '../../shared/math.ts'
import type { DriveCommand } from '../types.ts'
import { inPark, inPrism, parkGrade, parkHeight, pastLip } from '../terrain/park.ts'
import { height, grade } from '../terrain/heightfield.ts'
import { tick } from './physicsClock.ts'
import type { Sled } from './sled.ts'

export function prepareTakeoff(sled: Sled, input: DriveCommand, slope: number[]) {
  const [gx, gd] = slope
  const gap = inPrism && crossing(sled.d)
  const lipDistance = gap ? gap.lip - sled.d : inPark ? -pastLip(sled.d) : Infinity
  // Don't catch a jump press in a bypass lane just because a ramp is
  // alongside. Only preload near the edge of the actual takeoff.
  const onRamp =
    lipDistance > 0 &&
    sled.v > 3 &&
    lipDistance < sled.v * 0.37 &&
    (gap
      ? Math.abs(sled.x - gap.x) < lipWidth
      : parkHeight(sled.x, sled.d + lipDistance) + parkGrade * (sled.d + lipDistance) > 1)
  const toLip = onRamp ? lipDistance / sled.v : Infinity
  if (sled.air.prepare(sled, input, tick, toLip)) {
    sled.ground = false
    sled.unload = 0
    sled.vy = gx * sled.vx + gd * sled.v
    sled.air.push(sled, gx, gd, false)
  }
  const bend = sled.ground ? Math.max(sled.air.preload, clamp(1 - toLip / 0.37, 0, 1) * 0.7) : 0
  sled.coil = approach(sled.coil, bend, bend > sled.coil ? 26 : 20, tick)
  // The knees or suspension follow small ripples. At a convex crest
  // accumulate only the drop in terrain velocity that gravity can't follow.
  if (sled.ground && sled.slope && !sled.grind) {
    const drop = (sled.slope[0] - gx) * sled.vx + (sled.slope[1] - gd) * sled.v
    const previousUnload = sled.unload
    sled.unload = Math.max(0, previousUnload + drop - gravityAcceleration * tick)
    const runIn = lipDistance > 0 && lipDistance <= 1
    if (sled.unload > 1.45 && !runIn && !sled.fallen) {
      sled.ground = false
      sled.vy = gx * sled.vx + gd * sled.v + sled.unload
      sled.unload = 0
    } else {
      // Project the previous tangent onto the new surface. On the
      // uphill side of a roller this trades forward speed for lift.
      const change = (drop + previousUnload - sled.unload) / (1 + gx * gx + gd * gd)
      sled.vx += gx * change
      sled.v = sled.v + gd * change
    }
  }
  sled.slope = slope
}

export function updateGrab(sled: Sled, input: DriveCommand) {
  // Release the grab in time to extend the legs before touchdown.
  const grabbing =
    !sled.motor &&
    !sled.fallen &&
    !sled.ground &&
    sled.air.jumping &&
    sled.air.airtime > 0.067 &&
    sled.air.remaining > 0.222 &&
    (input.jumpHeld || input.grab)
  if (grabbing && !sled.grab && !sled.grabTime) {
    // Take the leading hand into a left rotation, trailing into a right.
    // Lock it until release, including counter-steering through switch.
    const turn = sled.air.spinMove
    sled.grabSide = (turn ? turn.sign > 0 : sled.steer < -0.24) ? -1 : 1
  }
  sled.grab = clamp(sled.grab + tick * (grabbing ? 4.25 : -4.9), 0, 1)
  if (!sled.fallen && !sled.ground && sled.grab > 0.85) sled.grabTime += tick
}

export function updateFlight(sled: Sled, gx: number, input: DriveCommand) {
  const floor = (sled.roof ? roofHeight : height)(sled.x, sled.d)
  // A cut lip ends contact at the edge. Sample the last length
  // of the takeoff only, excluding the drop behind the deck.
  if ((inPark || inPrism) && sled.ground && !sled.fallen && sled.v > 3) {
    const gap = inPrism && crossing(sled.d)
    const past = gap ? sled.d - gap.lip : pastLip(sled.d)
    if (past >= 0 && past < tick * sled.v) {
      const k = sled.vx / sled.v
      const x = sled.x - k * past,
        d = sled.d - past
      const reach = sled.motor ? 2.65 : sled.board ? 1.74 : 1.92
      const slope = (height(x, d) - height(x - reach * k, d - reach)) / reach
      if (slope > -0.17 && (!gap || Math.abs(x - gap.x) <= lipWidth)) {
        sled.ground = false
        sled.unload = 0
        const along = Math.hypot(sled.v, sled.vy) / Math.hypot(1, slope)
        sled.v = along
        sled.vy = slope * along
        if (sled.air.pop > 0 || sled.air.preload > 0) sled.air.push(sled, gx, slope - gx * k, true)
        sled.y = Math.max(floor + 0.001, height(x, d) + past * slope)
      }
    }
  }
  let landed = false
  if (sled.ground || sled.y <= floor) {
    if (!sled.ground) {
      // Lose the component into the snow, keeping momentum along the
      // actual landing slope. The normal is (-gx, -gd, 1).
      const contact = (sled.roof ? roofGrade : grade)(sled.x, sled.d)
      sled.slope = contact
      const [nx, nd] = contact
      const normal2 = 1 + nx * nx + nd * nd
      const closing = Math.max(0, nx * sled.vx + nd * sled.v - sled.vy)
      const impulse = closing / normal2
      sled.vx -= nx * impulse
      sled.v = sled.v - nd * impulse
      sled.vy = nx * sled.vx + nd * sled.v
      const landing = closing / Math.sqrt(normal2)
      if (landing > 1.4) {
        sled.compression = clamp((landing - 0.85) * 0.12, 0, 1)
        landed = true
      }
      if (sled.air.airtime) sled.air.land(sled, landing)
      if (!sled.fallen) sled.grab = 0
    }
    sled.ground = true
    sled.y = floor
  }
  if (!sled.ground && !sled.fallen) {
    if (!sled.air.airtime) {
      sled.grabTime = 0
      const surface = inPark ? landingSurface(sled) : sled.roof ? landingHeight : height
      sled.air.start(sled, surface, airCoast, tick)
      if (inPark) sled.rail.leaveToAir(sled)
    }
    sled.air.fly(sled, tick, input)
  }
  return landed
}
