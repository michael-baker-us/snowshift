import { approach, clamp, penetration, tick } from './pass.js'

// A moving window in world metres. The two byte channels store compaction
// and snow banked up by the blades. No history is drawn through a jump.
export const density = 18,
  width = 432,
  rows = 360
export const cutScale = 0.2,
  bankScale = 0.21
const stride = 2 * width
export class SnowWake {
  constructor() {
    this.data = new Uint8Array(stride * rows)
    this.clear()
  }
  clear() {
    this.data.fill(0)
    this.x = -12
    this.d = -14
    this.changed = true
  }
  follow(x, d) {
    // Shift only when needed, in whole texels. Avoid resampling the snow.
    const dx = Math.abs(x - this.x - 12) > 6 ? Math.round(x - this.x - 12) * density : 0
    const dd = d - this.d > 16 ? 4 * density : 0
    if (!dx && !dd) return
    const a = this.data
    if (dd) {
      a.copyWithin(0, stride * dd)
      a.fill(0, stride * (rows - dd))
      this.d += dd / density
    }
    if (dx) {
      for (let y = 0; y < rows; y++) {
        const l = y * stride,
          r = l + stride
        if (dx > 0) {
          a.copyWithin(l, l + dx * 2, r)
          a.fill(0, r - dx * 2, r)
        } else {
          a.copyWithin(l - dx * 2, l, r + dx * 2)
          a.fill(0, l, l - dx * 2)
        }
      }
      this.x += dx / density
    }
    // Clamp-to-edge texture sampling must never smear a track beyond the window.
    if (dd) a.fill(0, 0, stride)
    if (dx)
      for (let j = 0; j < rows; j++) {
        const k = j * stride + (dx > 0 ? 0 : stride - 2)
        a[k] = a[k + 1] = 0
      }
    this.changed = true
  }
  offset(x, d) {
    const i = Math.floor((x - this.x) * density),
      j = Math.floor((d - this.d) * density)
    if (i < 0 || i >= width || j < 0 || j >= rows) return 0
    const k = j * stride + i * 2
    return (this.data[k + 1] * bankScale - this.data[k] * cutScale) / 255
  }
  // Scatter the displaced volume across a soft shoulder. Existing banks
  // can subsequently be picked up and pushed farther out by either ski.
  deposit(x, y, amount) {
    const i = Math.floor(x),
      j = Math.floor(y)
    if (i < 1 || i >= width - 2 || j < 1 || j >= rows - 2) return
    const a = x - i,
      b = y - j
    const k = j * stride + 2 * i + 1
    const data = this.data
    data[k] = Math.min(255, data[k] + Math.round(amount * (1 - a) * (1 - b)))
    data[k + 2] = Math.min(255, data[k + 2] + Math.round(amount * a * (1 - b)))
    data[k + stride] = Math.min(255, data[k + stride] + Math.round(amount * (1 - a) * b))
    data[k + stride + 2] = Math.min(255, data[k + stride + 2] + Math.round(amount * a * b))
  }
  stamp(s) {
    this.follow(s.x, s.d)
    const speed = Math.hypot(s.v, s.vx)
    if (!s.ground || speed < 0.12) {
      for (const blade of s.runners) blade.plow = 0
      return
    }
    const c = Math.cos(s.yaw),
      t = Math.sin(s.yaw)
    for (const runner of s.runners) {
      const { churn, depth, load } = runner
      const halfWidth = 0.133 + 0.057 * churn + 0.035 * depth
      const dig = (255 * penetration(depth, load, churn)) / cutScale
      const cx = (runner.x - this.x) * density - 0.5
      const cy = (runner.d - this.d) * density - 0.5
      const reach = 1.35
      const rx = (halfWidth * 1.16 + reach * Math.abs(t)) * density
      const ry = (reach + halfWidth * 1.16 * Math.abs(t)) * density
      const bias = clamp(runner.slip * 0.21, -0.85, 0.85)
      let moved = 0
      for (let j = Math.max(1, Math.floor(cy - ry)); j <= Math.min(rows - 2, cy + ry); j++) {
        for (let i = Math.max(1, Math.floor(cx - rx)); i <= Math.min(width - 2, cx + rx); i++) {
          const across = ((i - cx) * c + (j - cy) * t) / density
          if (Math.abs(across) > halfWidth * 1.16) continue
          const along = ((j - cy) * c - (i - cx) * t) / density
          if (along < -1.27 || along > reach) continue
          const grit = Math.sin((i + this.x * density) * 16.21 + (j + this.d * density) * 1.37)
          const pressure =
            clamp((1.1 - Math.abs(across) / halfWidth + grit * 0.062) * 3.2, 0, 1) *
            clamp((reach - along) * 2.3, 0, 1) *
            clamp((1.27 + along) * 5, 0, 1)
          const k = j * stride + i * 2
          const cut = Math.max(0, Math.round(dig * pressure) - this.data[k])
          const pickup = Math.round(this.data[k + 1] * pressure)
          if (!cut && !pickup) continue
          this.data[k] += cut
          this.data[k + 1] -= pickup
          moved += cut + (pickup * bankScale) / cutScale
          // Some snow packs down or becomes spray. Spread the remainder
          // out to either side, favouring the direction of lateral slip.
          const mass = ((cut * cutScale) / bankScale) * (0.67 + 0.22 * depth) + pickup * 0.87
          const right = clamp(0.5 + (0.41 * across) / halfWidth + 0.46 * bias, 0, 1)
          const edge = halfWidth * 1.38 + 0.052 * grit
          for (let side = -1; side <= 1; side += 2) {
            const share = mass * (side > 0 ? right : 1 - right)
            for (let n = 0; n < 3; n++) {
              const shift = (side * (edge + n * 0.068) - across) * density
              this.deposit(
                i + c * shift,
                j + t * shift,
                share * (n === 0 ? 0.49 : n === 1 ? 0.33 : 0.18),
              )
            }
          }
        }
      }
      const area = (moved * cutScale) / (255 * density * density * speed * tick)
      runner.plow = approach(runner.plow, clamp(area / 0.052, 0, 1.8), 14, tick)
    }
    this.changed = true
  }
}
