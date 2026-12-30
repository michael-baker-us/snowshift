import { roofHeight, roofGrade } from '../crown/contact.ts'
import type { SnowWake } from '../surface/wake.ts'
import { powderFlow, type Breeze } from './flow.ts'
import type { Sled } from '../physics/sled.ts'
import type { Runner } from '../types.ts'
import { blanket, grade, height, particleFloor, powderDepth } from '../terrain/heightfield.ts'
import { clamp, random } from '../../shared/math.ts'

export type Emission = ReturnType<typeof launch>
export interface PowderSource {
  x: number
  d: number
  y: number
  vx: number
  v: number
  vy: number
}

interface Particle extends PowderSource {
  trail: boolean
  life: number
  angle: number
  spin: number
  tile: number
  seed: number
  size: number
  opacity: number
  clearance: number
  age: number
  canopy: boolean
  low: boolean
  active: boolean
}

// All three scales of spray share the same launch direction and energy.
// The loaded edge throws the fastest fan, including during a tail pivot.
export function launch(s: Sled, blade: Runner, impact = 0) {
  const speed = Math.hypot(s.v, s.vx)
  const pace = clamp(speed / 13, 0, 1.35)
  const drive = Math.min(1, speed / 4)
  const load = (0.61 + 0.39 * blade.load) * (blade.plow * 0.38 + blade.churn * 0.61)
  const outside = Math.max(0, -blade.side * s.steer) * s.slash
  const snow = 1 - s.ice * 0.86
  const power =
    snow *
    clamp(
      impact +
        outside * 0.42 +
        (s.skiing ? 0.76 : s.board ? 0.84 : 1) * drive * (load + 0.24 * blade.depth),
      0,
      1.22,
    )
  const bias = Math.tanh(blade.slip * 0.44)
  // Across the fall line both tips shed downhill. Fade the opposing
  // jet as it turns over. A pizza keeps two separate fans at the tails.
  const bite = Math.abs(s.brakeEdge)
  const reversing = s.brakeEdge * blade.side < 0
  const side = reversing && bite > 0.34 ? -blade.side : blade.side
  const deflect = reversing ? clamp(Math.abs(bite - 0.34) / 0.34, 0, 1) : 1
  const [gx, gd] = (s.roof ? roofGrade : grade)(blade.x, blade.d)
  const c = Math.cos(blade.yaw ?? s.yaw)
  const t = Math.sin(blade.yaw ?? s.yaw)
  const reach = s.ride.reach - 0.14 - Math.abs(s.stride.boardContact)
  const tail = s.motor ? 0 : Math.max(s.slash * 0.69, s.wedge * 1.42) * reach
  const across = s.board ? -bite * s.ride.spacing * (blade.side + Math.sign(s.brakeEdge)) : 0
  const dx = tail * t + across * c
  const dd = -tail * c + across * t
  return {
    x: blade.x + dx,
    d: blade.d + dd,
    y: (s.roof ? roofHeight : height)(blade.x, blade.d) + blanket(blade.depth) + gx * dx + gd * dd,
    c,
    t,
    reach: reach - tail,
    offset: s.board ? 0.025 : s.ride.width + 0.037,
    gx,
    gd,
    speed,
    snow,
    power,
    bite,
    side,
    depth: blade.depth,
    jet:
      (0.48 * drive +
        2.3 * outside +
        (4.51 + 0.83 * bias * side) * power +
        Math.min(2.3, Math.abs(blade.slip) * 0.28)) *
      (0.54 + pace * 0.59) *
      deflect *
      (1 + 0.31 * bite),
    rise: (0.46 * drive + 3.94 * power) * (0.51 + 0.55 * pace) * (1 - 0.24 * bite),
    flux: snow * clamp((0.028 + 0.57 * power * power + blade.depth * 0.13) * pace + impact, 0, 1),
  }
}

// Eject from the rear idler. Front skis throw outward, while the belt
// sheds a narrower, taller plume that grows as the throttle opens.
export function trackSpray(s: Sled, side: number, impact = 0) {
  const e = launch(s, s.track, impact)
  e.x += 0.69 * e.t
  e.d -= 0.69 * e.c
  e.y = (s.roof ? roofHeight : height)(e.x, e.d) + blanket(s.track.depth)
  e.side = side
  e.reach = 0.115
  e.offset = 0.086
  e.power = Math.min(1.15, e.power + e.snow * (0.094 + s.throttle * 0.27))
  e.jet *= 0.54
  e.rise *= 0.77 + 0.48 * s.throttle
  e.flux = clamp(e.flux + e.power * 0.46, 0, 1)
  e.speed *= 0.71
  return e
}

export function powderCloud(capacity: number, trailSlots = 0) {
  const flow = powderFlow()
  trailSlots = clamp(Math.floor(trailSlots), 0, capacity - 1)
  const main = capacity - trailSlots
  let trailCursor = 0
  let dustRand = random(8612)
  let rand = random(7241)
  const pool: Particle[] = Array.from({ length: capacity }, () => ({ active: false }) as Particle)
  const budget = [0, 0]
  let cursor = 0
  function puff(e: Emission) {
    const p = pool[cursor++ % main]
    // A dense low sheet breaks into a much slower, suspended cloud.
    const low = rand() < 0.62 + 0.23 * e.bite
    const side = rand() < 0.95 ? e.side : -e.side
    const along = (rand() ** 1.48 * 2 - 1) * e.reach
    const across = side * (e.offset + 0.09 * rand())
    const dx = across * e.c - along * e.t,
      dd = along * e.c + across * e.t
    const jet = e.jet * side * (0.48 + 0.79 * rand())
    const forward = e.speed * (0.18 + 0.48 * rand()) * (1 - 0.72 * e.bite)
    p.x = e.x + dx
    p.d = e.d + dd
    p.y = e.y + e.gx * dx + e.gd * dd + 0.045
    p.vx = jet * e.c - forward * e.t
    p.v = forward * e.c + jet * e.t
    p.vy = p.vx * e.gx + p.v * e.gd + e.rise * (0.32 + 0.69 * rand()) * (low ? 0.52 : 0.91)
    p.canopy = p.trail = false
    p.low = low
    p.life = ((low ? 0.24 : 0.64) + rand() * (low ? 0.24 : 0.54)) * (1 - 0.23 * e.bite)
    p.angle = (rand() - 0.5) * 1.24 + side * 0.28
    p.spin = (rand() - 0.5) * 2.9 - side * 0.61
    p.tile = Math.floor(rand() * 16)
    p.seed = rand() * 6.28
    // An edged skid sheds a low ribbon of crystals. Keep the
    // suspended fraction thin enough to see the legs through it.
    p.size = (0.47 + 0.54 * rand()) * (0.68 + e.power * 0.69) * (1 - 0.23 * e.bite)
    p.opacity = (0.28 + 0.49 * e.power) * (low ? 0.89 : 0.64) * (1 - 0.28 * e.bite)
    p.clearance = 0
    p.age = 0
    p.active = true
  }
  return {
    pool,
    // Keep a bounded share of the existing sprite budget for the wakes of
    // large fragments. Sampling along the arc avoids gaps on a slow frame.
    shed(source: PowderSource, behind: number, radius: number, clearance: number) {
      if (!trailSlots) return
      const p = pool[main + (trailCursor++ % trailSlots)]
      p.x = source.x - source.vx * behind
      p.y = source.y - source.vy * behind
      p.d = source.d - source.v * behind
      const carry = 0.24 + dustRand() * 0.23
      p.vx = source.vx * carry
      p.v = source.v * carry
      p.vy = source.vy * carry + 0.32
      p.seed = dustRand() * 6.28
      p.tile = Math.floor(dustRand() * 16)
      p.spin = (dustRand() - 0.5) * 4
      p.angle = p.seed
      p.life = 0.21 + dustRand() * 0.14
      p.size = 0.17 + radius * 4.1
      p.opacity = 0.74 + dustRand() * 0.31
      p.age = behind
      p.clearance = clearance
      p.low = p.canopy = false
      p.active = p.trail = true
    },
    reset() {
      for (const p of pool) p.active = false
      budget.fill(0)
      flow.reset()
      cursor = trailCursor = 0
      rand = random(7241)
      dustRand = random(8612)
    },
    emit(e: Emission, i: number, dt: number, impact = 0) {
      flow.inject(e, i, impact)
      budget[i] +=
        dt * (e.speed * (1.8 * e.snow + e.power * 5.2) + e.flux * 85) + impact * 23 * e.snow
      while (budget[i] >= 1) {
        budget[i]--
        puff(e)
      }
    },
    release(x: number, y: number, d: number, force: number, velocity: number, side: number) {
      for (let i = 0; i < 4 + force * 13; i++) {
        const p = pool[cursor++ % main]
        p.x = x + (rand() - 0.5) * 0.82
        p.d = d + (rand() - 0.5) * 0.91
        p.y = y + (rand() - 0.5) * 0.55
        p.vx = side * (0.21 + rand() * 1.2) + velocity * 0.29
        p.v = (rand() - 0.5) * 1.48
        p.vy = -0.31 - rand() * 2.84
        p.angle = rand() * 2 - 1
        p.spin = rand() * 2 - 1
        p.seed = rand() * 6.28
        p.tile = Math.floor(rand() * 16)
        p.size = 0.81 + rand() * 1.15
        p.opacity = 0.23 + force * 0.39
        p.age = 0
        p.life = 1.07 + rand() * 1.29
        p.active = p.canopy = true
        p.low = p.trail = false
        p.clearance = 1
      }
    },
    update(s: Pick<Sled, 'd'>, dt: number, wind: Breeze, wake: SnowWake) {
      flow.advance(dt, wind)
      for (const p of pool) {
        if (!p.active) continue
        p.age += dt
        if (p.age >= p.life || s.d - p.d > 11) {
          p.active = false
          continue
        }
        const phase = p.x * 2.4 + p.d * 1.3 + p.age * 4.2
        const local =
          typeof wind === 'number' ? wind : wind.at(p.x, p.d, p.clearance) * (p.low ? 0.38 : 0.66)
        const drag = 1 - Math.exp(-dt * (p.canopy ? 1.91 : p.low ? 2.5 : 3.7))
        p.vx += (local + 0.66 * Math.cos(phase) - p.vx) * drag
        p.v += (0.4 * Math.sin(phase) - p.v) * drag
        p.vy += (0.52 * Math.sin(phase + p.seed) - p.vy) * drag
        p.vy -= (p.canopy ? 4.4 : p.low ? 7.3 : 1.7) * dt
        if (!p.canopy) flow.stir(p, dt)
        p.x += p.vx * dt
        p.d += p.v * dt
        p.y += p.vy * dt
        const floor =
          particleFloor(p.x, p.d, p.y) + blanket(powderDepth(p.x, p.d)) + wake.offset(p.x, p.d)
        if (p.y < floor + 0.035) {
          // Spread along the ground instead of accumulating downward speed.
          p.y = floor + 0.035
          p.vy = Math.max(0, p.vy)
          p.age += dt * (p.low ? 0.45 : 0.24)
        }
        p.clearance = p.y - floor
      }
    },
  }
}

// A tuck leaves a shallow stream of crystals behind each tail. Braking
// shears a wider sheet, and a carve loads the downhill edge. Work on
// the emission record so the physical snow and contact impulses are shared.
export function powderFan(
  e: Emission,
  s: Pick<Sled, 'edge' | 'brake' | 'skid' | 'motor' | 'board'>,
  impact: number,
) {
  const moving = clamp(e.speed / 9, 0, 1)
  const outside = clamp((s.board ? 1 : -1) * s.edge * e.side, 0, 1)
  const cut = clamp(s.skid * 0.7 + s.brake * 0.58 + outside * 0.85, 0, 1)
  const loose = 0.48 + 0.52 * e.depth
  const force = e.snow * (moving * loose * (0.189 + 0.645 * cut) + impact * 0.42)
  e.flux = clamp(e.flux + force, 0, 1)
  e.rise += force * 1.74
  e.jet = e.jet * (0.69 + 0.31 * cut) + force * (s.motor ? 1.32 : 2.1)
  e.power = clamp(e.power + force * 0.5, 0, 1.22)
  if (!s.motor) {
    const tail = e.reach * 0.65 * (1 - cut * 0.5)
    e.x += e.t * tail
    e.d -= e.c * tail
    e.y += tail * (e.gx * e.t - e.gd * e.c)
    e.reach -= tail
  }
}
