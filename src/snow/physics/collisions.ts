import { roofHeight } from '../crown/contact.ts'
import { clamp, mix, smooth, sq } from '../../shared/math.ts'
import type { Prop, Impact } from '../types.ts'
import { inPark, parkFence } from '../terrain/park.ts'
import { height } from '../terrain/heightfield.ts'
import { solidRadius } from '../terrain/course.ts'
import { tick } from './physicsClock.ts'
import type { Contact } from './contact.ts'
import type { Sled } from './sled.ts'

export function checkFence(sled: Sled, impact: Impact) {
  const ride = sled.ride
  if (inPark && sled.ground && !sled.fallen) {
    // The six-metre mesh panels cause a repeating pulse close to the net.
    const edge = smooth((Math.abs(sled.x) - parkFence + 4) / 3.5)
    sled.passBy =
      Math.sign(sled.x) *
      edge *
      smooth((sled.v - 6) / 14) *
      (0.73 + 0.27 * Math.cos((sled.d * Math.PI) / 3))
  }
  // Only the park is fenced. The pass continues through the trees.
  if (inPark && Math.abs(sled.x) > parkFence - ride.radius) {
    const side = Math.sign(sled.x)
    const closing = Math.max(0, sled.vx * side)
    sled.x = side * (parkFence - ride.radius)
    if (closing > 6) {
      sled.crash('Safety net', side, closing)
      sled.v *= 0.56
      impact(null, clamp(closing / 10, 0, 1))
    }
    sled.vx -= side * closing * 1.24
  }
}

export function collide(
  sled: Sled,
  props: Prop[],
  impact: Impact,
  [gx, gd]: number[],
  { speed, pressure }: Contact,
) {
  const ride = sled.ride
  // Landing partway over a rock can leave a deep overlap. Resolve the
  // velocity immediately, then ease out along the contact normal with
  // one separation budget per step, even between several obstacles.
  let separation = 6 * tick
  for (const p of props) {
    if (p.broken || Math.abs(p.d - sled.d) > 6) continue
    const dx = sled.x - p.x,
      dd = p.d - sled.d
    const fence = p.type === 'Fence' || p.type === 'Flag'
    // Weight the closest side of the rider by clearance from the
    // obstacle, not the distance to the centre of a large boulder.
    const radius = fence ? (p.type === 'Flag' ? 0.07 : 1.55) : solidRadius(p)
    const r = radius + ride.radius
    if (
      speed > 7 &&
      !sled.fallen &&
      Math.abs(dx) < r + 3.6 &&
      sled.y + 1.8 > p.y &&
      sled.y <
        p.y + (fence ? 1.6 : p.type === 'Rock' ? (p.rock?.top ?? 1.06 * p.scale) : 6 * p.scale)
    ) {
      const range = Math.hypot(dx, dd) - r
      const intensity = smooth((speed - 7) / 15) * smooth(1 - range / 3.6)
      if (intensity > Math.abs(sled.passBy)) sled.passBy = -Math.sign(dx) * intensity
    }
    if (fence) {
      if (Math.abs(dx) < r && Math.abs(dd) < ride.reach * 0.86 && sled.y < p.y + 1.48) {
        p.broken = true
        sled.v *= 0.94
        impact(p, 0.44)
      }
      continue
    }
    const stone = p.type === 'Rock',
      lodge = p.type === 'Lodge'
    const distance2 = sq(dx) + sq(dd)
    if (
      p.type === 'Spruce' &&
      !p.brushed &&
      !p.struck &&
      speed > 0.6 &&
      dd >= 0 &&
      distance2 > r * r &&
      distance2 < sq(ride.radius + 0.01 + 2.19 * p.scale) &&
      sled.y - p.y < 4.4 * p.scale &&
      sled.y + 1.35 > p.y
    ) {
      p.brushed = true
      // Measure the nearest pass along the incoming path, not just
      // penetration on the first frame inside the canopy.
      const miss = Math.abs(dx * sled.v + dd * sled.vx) / speed
      const reach = clamp((ride.radius + 2.19 * p.scale - miss) / (1.75 * p.scale), 0, 1)
      const force = clamp(speed / 26, 0.12, 0.62) * (0.42 + 0.58 * reach)
      sled.brush = force
      sled.brushSide = -Math.sign(dx)
      sled.v *= 1 - 0.078 * force
      // A brush cannot steer the player clear of a trunk impact.
      if (miss > r) sled.vx -= sled.brushSide * force * Math.min(1.25, speed * 0.08)
      impact(p, force, 'brush')
    }
    if (distance2 > r * r || (stone && sled.y > p.y + (p.rock?.top ?? 1.06 * p.scale))) continue
    // Resolve against the actual contact normal. Preserve tangential
    // motion, even if the chosen route passes outside the obstacle.
    const distance = Math.sqrt(distance2)
    const nx = distance ? dx / distance : 0
    const nd = distance ? -dd / distance : -1
    const overlap = Math.min(separation, (r - distance) * 0.45)
    separation -= overlap
    sled.x += nx * overlap
    sled.d += nd * overlap
    sled.y = Math.max(sled.y, (sled.roof ? roofHeight : height)(sled.x, sled.d))
    const closing = -(nx * sled.vx + nd * sled.v)
    // At walking pace step sideways or walk the track around the
    // obstruction. Holding the other edge chooses the exit side.
    if (nd < 0 && !sled.fallen && speed < 1.6 && !pressure) {
      const side =
        Math.abs(nx) < 0.35 && Math.abs(sled.steer) > 0.1
          ? Math.sign(sled.steer)
          : Math.sign(nx) || 1
      const push = Math.max(0, 1.25 - sled.vx * side) * (1 - Math.exp(-6 * tick))
      sled.vx -= nd * side * push
      sled.v = Math.max(0, sled.v + nx * side * push)
    }
    if (closing <= 0) continue
    sled.vx += nx * closing
    sled.v = Math.max(0, sled.v + nd * closing)
    // A glancing strike can be ridden out. A square hit buckles the
    // rider and leaves a small rebound, without moving them to a new line.
    if (sled.hit > 0 || p.struck) continue
    p.struck = true
    const side = Math.sign(nx) || Math.sign(sled.steer) || 1
    sled.vx += side * Math.min(2.1, closing * 0.18)
    if (closing > (sled.motor ? 9 : 7.8)) {
      // Rebound away from the contact face while retaining the
      // tangential slide. A square impact must clear the obstacle.
      const rebound = Math.min(3.4, closing * 0.18)
      sled.vx += nx * rebound
      sled.v += nd * rebound
      // The feet stop against the obstacle before the upper body does.
      // Carry some of the lost approach speed into the roll only.
      const carry = mix(Math.hypot(sled.v, sled.vx), speed, 0.63)
      sled.crash(stone ? 'Rock' : lodge ? 'Lodge' : 'Tree', -side, closing, carry)
    }
    if (sled.ground) sled.vy = gx * sled.vx + gd * sled.v
    sled.hit = 0.48
    impact(p, clamp(closing / 14, 0.12, 0.97))
  }
}
