import { nearby } from './basalt.ts'
import { deck, high, ceiling, archAt, ground } from './layout.ts'
import type { Sled } from '../physics/sled.ts'

// Preserve the supporting floor between probes, even if a ski tip
// extends past the rim. Only the centre of mass can leave the ledge.
export function roofHeight(x: number, d: number) {
  const a = archAt(d)
  return a ? high(a, x, d) : ground(x, d)
}
export function landingHeight(x: number, d: number) {
  const a = deck(x, d)
  return a ? high(a, x, d) : ground(x, d)
}
export function roofGrade(x: number, d: number) {
  return [
    (roofHeight(x + 0.62, d) - roofHeight(x - 0.62, d)) / 1.24,
    (roofHeight(x, d + 0.94) - roofHeight(x, d - 0.94)) / 1.88,
  ]
}

export function resolve(s: Sled, px: number, pd: number, py: number) {
  const columns = nearby(s.d)
  if (columns)
    for (const [x, y, d, r, h, lean] of columns) {
      if (Math.abs(s.d - d) > r + 1 || s.y + 2 < y || s.y >= y + h) continue
      const f = Math.max(0, (s.y - y) / h)
      const dx = s.x - x - lean * f,
        dd = s.d - d
      const reach = r * (1.04 - 0.35 * f) + s.ride.radius
      if (dx * dx + dd * dd >= reach * reach) continue
      const length = Math.max(0.01, Math.hypot(dx, dd))
      const approach = -(dx * s.vx + dd * s.v) / length
      if (approach <= 0) continue
      if (approach > 7) s.crash('Rock', Math.sign(dx) || 1, approach)
      s.vx += (1.18 * approach * dx) / length
      s.v += (1.18 * approach * dd) / length
      s.x = px
      s.d = pd
      s.y = py
      break
    }
  const a = deck(s.x, s.d)
  const before = deck(px, pd)
  if (s.roof && !a) {
    s.roof = false
    if (s.ground && s.y > ground(s.x, s.d) + 0.15) {
      s.ground = false
      s.unload = 0
    }
  }
  if (!a) return
  const h = high(a, s.x, s.d)
  const prior = high(a, px, pd)
  if (!s.roof) {
    const seam = Math.abs(ground(s.x, s.d) - h) < 0.12
    if ((seam && s.ground) || (!s.ground && py >= prior && s.y <= h)) {
      s.roof = true
    } else if (!before && py >= prior - 0.12 && s.y >= h - 0.12) {
      s.roof = true
    }
  }
  if (s.roof) return
  const safe = ceiling(a, s.x, s.d) - (s.motor ? 2.1 : 1.96)
  if (s.y <= safe) return
  if (!before || safe < ground(s.x, s.d) + 0.05) {
    s.x = px
    s.d = pd
    s.y = py
    s.vx *= -0.22
    s.v *= -0.18
  } else {
    s.y = safe
    s.vy = Math.min(0, s.vy)
  }
}
