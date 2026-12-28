import { approach, clamp, smooth } from '../shared/math.ts'
import { GateRun } from './gates.ts'

export const timber = { distance: 4400, spacing: 110, width: 5.15 }
export const strait = { distance: 3000, spacing: 120, width: 24 }

type Line = (distance: number) => number
interface Route {
  distance: number
  spacing: number
  width: number
  center: Line
  pace: Line
  speed: number
  launch: number
  acceleration: number
  lane: number
  stagger: number
}

export function checkpoints(route: Pick<Route, 'spacing' | 'distance' | 'width' | 'center'>) {
  return Array.from({ length: route.distance / route.spacing }, (_, index) => {
    const d = (index + 1) * route.spacing
    return { d, x: route.center(d), width: route.width }
  })
}

// Longitudinal distances use the same coordinates as the gates. The road
// measures arc length, while the water course measures northward progress.
export class GrandPrix {
  readonly route: Route
  gates: GateRun
  rivals: ReturnType<GrandPrix['grid']>
  place = 4
  constructor(route: Route) {
    this.route = route
    this.gates = new GateRun(checkpoints(route))
    this.rivals = this.grid()
  }
  private grid() {
    const r = this.route
    return [-1, 1, 0].map((side, i) => {
      const d = r.stagger * [0.34, 1.32, 2.42][i]
      const lane = r.lane * side
      return { d, x: r.center(d) + lane, lane, speed: r.launch, yaw: 0, brake: 0 }
    })
  }
  reset() {
    this.gates = new GateRun(this.gates.course)
    this.rivals = this.grid()
    this.place = 4
  }
  advance(x: number, d: number, dt: number) {
    const r = this.route
    this.place = 1
    for (const [i, driver] of this.rivals.entries()) {
      // Different braking points and exits let the field trade places.
      const pace = r.pace(driver.d + (i - 1) * r.stagger * 0.42)
      const target = r.speed * pace * (0.8 + i * 0.085 + 0.046 * Math.sin(driver.d * 0.021 + i * 2.6))
      driver.speed += clamp(
        target - driver.speed,
        -1.42 * r.acceleration * dt,
        r.acceleration * dt * (1 - i * 0.025),
      )
      driver.brake = approach(driver.brake, driver.speed > target + 0.4 ? 1 : 0, 8, dt)
      const before = driver.d
      driver.d += driver.speed * dt
      const center = r.center(driver.d)
      const line = driver.lane + 0.115 * r.lane * Math.sin(driver.d * 0.028 + i * 2.6)
      // Leave room to pass when a player comes alongside in the same lane.
      const gap = x - center - line
      const near = smooth(2.7 - Math.abs(d - driver.d) / r.stagger)
      const room = near * clamp(0.82 - Math.abs(gap) / r.lane, 0, 0.7)
      const offset = clamp(line + (gap > 0 ? -1 : 1) * room * r.lane, -r.width * 0.86, r.width * 0.86)
      const prior = driver.x
      driver.x = center + approach(prior - r.center(before), offset, 4.5, dt)
      driver.yaw = approach(driver.yaw, Math.atan2(driver.x - prior, driver.d - before), 7, dt)
      if (driver.d > d) this.place++
    }
  }
  sample(x: number, d: number, time: number) {
    const gate = this.gates.update(x, d, time)
    return {
      ...gate,
      detail: 'P' + this.place + '/4 · ' + this.gates.hits + '/' + this.gates.course.length + ' gates',
    }
  }
}
