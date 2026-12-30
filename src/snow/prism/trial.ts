import { approach, clamp, mix, smooth } from '../../shared/math.ts'
import { airCoast, gravityAcceleration } from '../physics/integration.ts'
import { tick } from '../physics/physicsClock.ts'
import type { Sled } from '../physics/sled.ts'
import type { Impact, Rider } from '../types.ts'
import { chute, finish, gates, lipWidth, raceHeight, ravine, startLine, type Gap } from './route.ts'

export const boostDuration = 1.15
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
  misses = 0
  private attempt?: Gap
  private entered?: Gap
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

  // The two routes describe the snow, never the rider's steering frame.
  // Releasing an edge settles on the current X. In flight the takeoff
  // velocity carries across the gap, independent of trick rotation.
  run(s: Sled, gx: number, gd: number, turn: number, straighten = false) {
    const from = s.d
    const drive = s.motor ? s.throttle : s.tuck
    this.boost = Math.max(0, this.boost - tick)
    s.passBy = 0
    if (s.ground) {
      const speed = Math.max(s.v, 0)
      const grip = clamp(speed / 12, 0, 1)
      const carve = s.fallen || straighten ? 0 : mix(s.steer, turn, 0.22) * (1 + s.slash * 0.28)
      // The high valley walls eventually become too steep to climb.
      const uphill =
        s.x * carve > 0 && Math.abs(s.x) > 128
          ? Math.max(
              smooth((Math.abs(s.x) - 128) / 43),
              smooth((gx * Math.sign(carve) - 0.3) / 0.8),
            )
          : 0
      const side = carve * Math.min(25, 5 + speed * 0.51) * grip * (1 - uphill)
      s.vx = approach(s.vx, side, straighten ? 24 : turn ? 14 : 19, tick)
      s.edge = approach(s.edge, carve * grip, 12, tick)
      s.skid = approach(s.skid, clamp(s.brake + Math.abs(s.vx - side) * 0.038, 0, 1), 10, tick)
      s.drag =
        speed * speed * (0.0055 - drive * 0.00115 + s.powder * 0.005) +
        2.6 * carve * carve +
        s.brake * 24 +
        s.slash * 2 +
        (s.fallen ? 14 : 0)
      const thrust = 4.4 + drive * 2.65 - 7 * clamp(gd, -0.85, 0.32) + (this.boost > 0 ? 9 : 0)
      s.v = clamp(speed + tick * (thrust - s.drag), 0, 54)
      s.vy = s.vx * gx + s.v * gd
    } else {
      const coast = airCoast(Math.hypot(s.v, s.vx), tick)
      s.v *= coast
      s.vx *= coast
      s.vy -= gravityAcceleration * tick
      s.edge = approach(s.edge, 0, 7, tick)
    }
    s.x += tick * s.vx
    s.d += tick * s.v
    s.y += tick * s.vy
    this.advance(from, s.d, s.motor ? 'snowmobile' : s.board ? 'snowboarder' : 'skier')
  }

  cross(s: Sled, gap: Gap) {
    const past = s.d - gap.lip
    if (past < 0 || past >= tick * s.v || s.fallen) return
    const x = s.x - (past * s.vx) / s.v
    if (Math.abs(x - gap.x) > lipWidth) return
    this.attempt = gap
    if (!s.ground || s.v < 8) return
    const slope = (raceHeight(x, gap.lip) - raceHeight(x - (2 * s.vx) / s.v, gap.lip - 2)) / 2
    s.ground = false
    s.unload = 0
    s.vy = slope * s.v
    if (s.air.pop > 0 || s.air.preload > 0) s.air.push(s, 0, slope, true)
    s.y = raceHeight(x, gap.lip) + 0.01 + past * slope
  }

  checkLanding(s: Sled, gap: Gap, impact: Impact) {
    if (!s.ground) return
    if (this.entered !== gap && ravine(s.x, s.d) > 0.48) {
      this.entered = gap
      if (gap.crossing && s.d < gap.lip && Math.abs(s.x - chute(gap, s.d)) < 4) return
      this.attempt = undefined
      this.misses++
      this.boost = 0
      const hit = s.v
      s.v *= 0.48
      if (hit > 16 && !s.fallen) {
        s.crash('Ravine', Math.sign(s.x - gap.x) || 1, hit * 0.6, hit)
        impact(null, Math.min(1, hit / 35))
      }
    }
    if (!this.attempt) return
    const { lip, length, x } = this.attempt
    this.attempt = undefined
    if (s.fallen || s.d < lip + length + 8 || Math.abs(s.x - x) > 13) return
    this.boosts++
    this.boost = boostDuration
    s.v = Math.min(54, s.v + 6)
  }
}
