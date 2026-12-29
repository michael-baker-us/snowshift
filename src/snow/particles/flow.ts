import { clamp } from '../../shared/math.ts'
import type { WindField } from '../atmosphere/wind.ts'
import type { Emission } from './spray.ts'

interface Roll {
  x: number
  d: number
  vx: number
  v: number
  c: number
  t: number
  radius: number
  strength: number
  age: number
}

interface Dust {
  x: number
  d: number
  vx: number
  v: number
  vy: number
  clearance: number
  angle: number
}

export type Breeze = number | Pick<WindField, 'at'>

// Short vortex segments along the track. The low sheet entrains air as it
// spreads, rolls up at the outer edge and returns over the top. Both the
// rider's spray and dust shed by tumbling clumps sample the same 3D flow.
export function powderFlow() {
  const rolls = Array.from({ length: 12 }, () => ({ strength: 0 }) as Roll)
  const cooldown = [0, 0]
  let cursor = 0
  return {
    reset() {
      cursor = 0
      cooldown.fill(0)
      for (const roll of rolls) roll.strength = 0
    },
    inject(e: Emission, blade: number, impact: number) {
      if (cooldown[blade] > 0 && impact < 0.25) return
      const energy = clamp(e.power * 0.68 + e.flux * 0.42 + impact, 0, 1)
      if (energy < 0.16) return
      cooldown[blade] = 0.16 - energy * 0.052
      const r = rolls[cursor++ % rolls.length]
      const offset = (e.offset + 0.22) * e.side
      const lateral = e.side * e.jet * 0.36
      r.x = e.x + offset * e.c + e.reach * e.t * 0.5
      r.d = e.d + offset * e.t - e.reach * e.c * 0.5
      r.vx = lateral * e.c - e.speed * e.t * 0.33
      r.v = lateral * e.t + e.speed * e.c * 0.33
      r.c = e.c
      r.t = e.t
      r.age = 0
      r.radius = 0.56 + 0.58 * energy
      r.strength = e.side * energy
    },
    advance(dt: number, wind: Breeze) {
      cooldown[0] -= dt
      cooldown[1] -= dt
      const drag = 1 - Math.exp(-2.6 * dt)
      for (const r of rolls) {
        if (!r.strength) continue
        r.age += dt
        if (r.age >= 0.64) {
          r.strength = 0
          continue
        }
        const breeze = typeof wind === 'number' ? wind : 0.55 * wind.at(r.x, r.d, 0.45)
        r.vx += (breeze - r.vx) * drag
        r.v *= 1 - drag
        r.x += r.vx * dt
        r.d += r.v * dt
        r.radius += dt * 0.62
      }
    },
    stir(p: Dust, dt: number) {
      // Evaluate in a cross section normal to the blade, using height above
      // the live snow surface so the roll follows a slope or landing ramp.
      let vx = 0,
        v = 0,
        vy = 0,
        spin = 0
      for (const r of rolls) {
        if (!r.strength) continue
        const dx = p.x - r.x,
          dd = p.d - r.d
        if (Math.abs(dd) > 2.4 || Math.abs(dx) > 2.4) continue
        const across = dx * r.c + dd * r.t
        const along = dd * r.c - dx * r.t
        const up = p.clearance - r.radius * 0.44
        const falloff =
          1 - (across * across + up * up + 0.45 * along * along) / (r.radius * r.radius)
        if (falloff <= 0) continue
        const curl = r.strength * (1 - r.age / 0.64) * falloff * falloff
        vx -= up * curl * r.c
        v -= up * curl * r.t
        vy += across * curl
        spin += curl
      }
      // Bound coincident impulses on tight reversals and landings.
      const impulse = (48 * dt) / (1 + 2.5 * (vx * vx + v * v + vy * vy))
      p.vx += impulse * vx
      p.v += impulse * v
      p.vy += impulse * vy
      p.angle += dt * 3.7 * clamp(spin, -1, 1)
    },
  }
}
