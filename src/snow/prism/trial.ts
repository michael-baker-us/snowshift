import { approach, clamp, mix, smooth } from '../../shared/math.ts'
import { airCoast, gravityAcceleration } from '../physics/integration.ts'
import { tick } from '../physics/physicsClock.ts'
import type { Sled } from '../physics/sled.ts'
import type { Impact, Rider } from '../types.ts'
import {
  finish,
  halfWidth,
  lips,
  pads,
  padHalfWidth,
  padLength,
  raceHeight,
  raceLine,
  raceTangent,
  gates,
  startLine,
} from './route.ts'

export const boostDuration = 1.15
const airDamping = 2.8
export type Category = Rider | 'mixed'
export function raceTime(seconds: number) {
  const ms = Math.round(seconds * 1000)
  return (
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}

// The trial belongs to the simulated rider. No renderer, animation callback,
// preview, pause or wall-clock adjustment can start another clock.
export class Trial {
  elapsed = 0
  splits: number[] = []
  category?: Category
  boost = 0
  boosts = 0
  strikes = 0
  private nextPad = 0
  private nextLip = 0
  get complete() {
    return this.splits.length === gates.length - 1
  }
  advance(from: number, to: number, rider: Rider) {
    if (this.complete || to <= startLine) return
    if (!this.category) this.category = rider
    else if (this.category !== rider) this.category = 'mixed'
    const gate = gates[1 + this.splits.length]
    if (from < gate && to >= gate) {
      const time = this.elapsed + (tick * (gate - from)) / (to - from)
      this.splits.push(time)
      if (gate === finish) {
        this.elapsed = time
        return
      }
    }
    this.elapsed += from < startLine ? (tick * (to - startLine)) / (to - from) : tick
  }

  // The trick timer forecasts the landing in world coordinates. Predict
  // the same decaying cross-track carry as the simulation on a curved jump.
  landingSurface(s: Sled) {
    const offset = s.x - raceLine(s.d)
    const across = s.vx - raceTangent(s.d) * s.v
    return (_: number, d: number) => {
      const t = (d - s.d) / Math.max(s.v, 1)
      return raceHeight(offset - (across * Math.expm1(-airDamping * t)) / airDamping, d)
    }
  }

  // Measure steering across the track. A rider parallel to a rail has
  // zero lateral speed here, even on a bend that needs 40 m/s in world X.
  run(s: Sled, gx: number, gd: number, impact: Impact, turn: number, straighten = false) {
    const from = s.d
    const tangent = raceTangent(from)
    let across = s.vx - tangent * s.v
    const drive = s.motor ? s.throttle : s.tuck
    this.boost = Math.max(0, this.boost - tick)
    if (s.ground) {
      const speed = Math.max(s.v, 0)
      const grip = clamp(speed / 12, 0, 1)
      // Start the correction while the rider is still changing edges.
      // The rest of the pressure follows the normal steering spring.
      const carve = s.fallen ? 0 : mix(s.steer, turn, 0.2) * (1 + s.slash * 0.28)
      const side = carve * Math.min(19, 5 + speed * 0.4) * grip
      // At speed a flat ski carries some of its previous heading into a
      // bend. Limit that slip and give a steering correction priority
      // while the ski is still rolling onto the new edge.
      const drift = clamp(raceTangent(from - 0.26 * speed) - tangent, -0.16, 0.16)
      const flat = 1 - smooth(Math.max(Math.abs(turn), Math.abs(s.edge)) / 0.18)
      const slide = drift * speed * smooth((speed - 14) / 26) * flat
      const target = straighten || turn ? side : side + slide
      across = approach(across, target, 17, tick)
      s.edge = approach(s.edge, carve * grip, 12, tick)
      s.skid = approach(s.skid, clamp(s.brake + Math.abs(across - side) * 0.038, 0, 1), 10, tick)
      const drag =
        speed * speed * (0.0055 - drive * 0.0011) +
        Math.abs(slide) * 1.6 +
        1.9 * carve * carve +
        s.brake * 23 +
        s.slash * 2 +
        (s.fallen ? 11 : 0)
      s.drag = drag
      const thrust = 4.2 + drive * 2.6 - 7 * gd + (this.boost > 0 ? 10 : 0)
      s.v = clamp(speed + tick * (thrust - drag), 0, 52)
    } else {
      across *= Math.exp(-airDamping * tick)
      s.v *= airCoast(s.v, tick)
      s.vy -= gravityAcceleration * tick
      s.edge = approach(s.edge, 0, 7, tick)
    }
    const u = s.x - raceLine(from) + tick * across
    s.d += tick * s.v
    const limit = halfWidth - s.ride.radius - 0.23
    const side = Math.sign(u)
    s.passBy = side * smooth((Math.abs(u) - limit + 3) / 3)
    if (Math.abs(u) > limit) {
      const closing = Math.max(0, across * side)
      // Lose momentum relative to the moving edge of a bend. A scrape
      // keeps costing time even if the rider just holds into the fence.
      if (s.hit <= 0 && closing > 3) {
        s.v *= 1 - clamp(closing * 0.024, 0.1, 0.48)
        this.boost = 0
        this.strikes++
        s.hit = 0.48
        impact(null, clamp(closing / 22, 0.24, 1), 'brush')
      }
      s.v = Math.max(0, s.v - Math.min(s.v, 24) * 0.45 * tick)
      across = -side * Math.min(closing * 0.24, 4)
    }
    const pad = pads[this.nextPad]
    if (pad && s.d >= pad[0]) {
      if (s.d > pad[0] + padLength) this.nextPad++
      else if (s.ground && !s.fallen && Math.abs(u - pad[1]) < padHalfWidth) {
        this.nextPad++
        this.boosts++
        this.boost = boostDuration
        s.v = Math.min(52, s.v + 8)
      }
    }
    // Convert back only after boosts and rail impacts have settled the
    // forward speed. Neither should change which way the rider is aiming.
    s.x = raceLine(s.d) + clamp(u, -limit, limit)
    s.vx = raceTangent(s.d) * s.v + across
    if (s.ground) s.vy = s.vx * gx + s.v * gd
    s.y += tick * s.vy
    if (this.nextLip < lips.length && s.d >= lips[this.nextLip]) {
      this.nextLip++
      if (s.ground && !s.fallen && s.v > 9) {
        s.ground = false
        s.unload = 0
        // Launch relative to the mean grade of the landing hill. The last
        // drop is a longer flight. Keep the rider's own lateral momentum.
        const flight = this.nextLip === lips.length ? 2.35 : 1.9
        const floor = raceHeight(s.x - raceLine(s.d), s.d)
        s.y = floor + 0.025
        s.vy =
          (raceHeight(0, s.d + flight * s.v) - floor) / flight + 0.5 * gravityAcceleration * flight
      }
    }
    this.advance(from, s.d, s.motor ? 'snowmobile' : s.board ? 'snowboarder' : 'skier')
  }
}
