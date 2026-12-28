import type { WindField } from './atmosphere/wind.ts'
import type { Sled } from './physics.ts'
import { approach, clamp } from '../shared/math.ts'
import { penetration } from './terrain.ts'
import { tick } from './physics.ts'

// A moving window in world metres. The two byte channels store compaction
// and snow banked up by the blades. No history is drawn through a jump.
export const density = 18,
  width = 432,
  rows = 360
export const cutScale = 0.2,
  bankScale = 0.21
const stride = 2 * width
export class SnowWake {
  data: Uint8Array<ArrayBuffer>
  shift: Int16Array
  elapsed!: number
  x!: number
  d!: number
  changed!: boolean
  constructor() {
    this.data = new Uint8Array(stride * rows)
    this.shift = new Int16Array(width)
    this.clear()
  }
  clear() {
    this.data.fill(0)
    this.elapsed = 0
    this.x = -12
    this.d = -14
    this.changed = true
  }
  follow(x: number, d: number) {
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
  offset(x: number, d: number) {
    const i = Math.floor((x - this.x) * density),
      j = Math.floor((d - this.d) * density)
    if (i < 0 || i >= width || j < 0 || j >= rows) return 0
    const k = j * stride + i * 2
    return (this.data[k + 1] * bankScale - this.data[k] * cutScale) / 255
  }
  // Scatter the displaced volume across a soft shoulder. Existing banks
  // can subsequently be picked up and pushed farther out by either ski.
  deposit(x: number, y: number, amount: number) {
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
  // At 12 Hz transport only loose snow. Use a second row so a packet
  // cannot move twice in the same gust, and leave compressed tracks alone.
  drift(field: Pick<WindField, 'at'>, dt: number) {
    this.elapsed += dt
    if (this.elapsed < 1 / 12) return
    this.elapsed -= 1 / 12
    const a = this.data
    for (let j = 1; j < rows - 1; j++) {
      const row = j * stride + 1
      this.shift.fill(0)
      let touched = false
      for (let i = 1; i < width - 1; i++) {
        const mass = a[row + i * 2]
        if (mass < 5) continue
        const v = field.at(this.x + (i + 0.5) / density, this.d + (j + 0.5) / density)
        const amount = Math.floor(mass * clamp((Math.abs(v) - 4.1) * 0.024, 0, 0.19))
        if (!amount) continue
        const to = i + Math.sign(v) * (Math.abs(v) > 7 ? 2 : 1)
        if (to < 1 || to >= width - 1) continue
        const moved = Math.min(amount, 255 - a[row + to * 2] - this.shift[to])
        this.shift[i] -= moved
        this.shift[to] += moved
        touched = true
      }
      if (!touched) continue
      for (let i = 1; i < width - 1; i++) a[row + i * 2] += this.shift[i]
      this.changed = true
    }
  }
  // Snow shaken off a bough is loose material. Let the next ski sweep
  // it up, even when it has fallen into an already pressed track.
  settle(x: number, d: number, radius: number) {
    const cx = (x - this.x) * density - 0.5,
      cy = (d - this.d) * density - 0.5
    const spread = Math.max(1.6, radius * density * 2.1)
    if (cx < spread + 1 || cy < spread + 1 || cx > width - 2 - spread || cy > rows - 2 - spread) return
    for (let j = Math.ceil(cy - spread); j <= cy + spread; j++) {
      for (let i = Math.ceil(cx - spread); i <= cx + spread; i++) {
        const weight = 1 - ((i - cx) ** 2 + (j - cy) ** 2) / (spread * spread)
        if (weight <= 0) continue
        const k = j * stride + i * 2 + 1
        this.data[k] = Math.min(255, this.data[k] + Math.round(radius * 520 * weight * weight))
      }
    }
    this.changed = true
  }
  stamp(s: Sled) {
    this.follow(s.x, s.d)
    const speed = Math.hypot(s.v, s.vx)
    if (!s.ground || speed < 0.12) {
      s.track.plow = 0
      for (const blade of s.runners) blade.plow = 0
      return
    }
    // Press the entire snowboard once. The two edges still emit separately.
    const contacts = s.board ? 1 : s.runners.length + (s.motor ? 1 : 0)
    for (let contact = 0; contact < contacts; contact++) {
      const track = contact === s.runners.length
      const runner = track ? s.track : s.runners[contact]
      const c = Math.cos(runner.yaw ?? s.yaw),
        t = Math.sin(runner.yaw ?? s.yaw)
      const { depth } = runner
      const load = s.board ? 1 + 0.69 * s.compression : runner.load
      const churn = s.board ? Math.max(runner.churn, s.runners[1].churn) : runner.churn
      const halfWidth = (track ? 0.203 : s.ride.width) * (1 + 0.428 * churn + 0.263 * depth)
      const dig = (255 * penetration(depth, load, churn)) / cutScale
      const cx = ((s.board ? s.x : runner.x) - this.x) * density - 0.5
      const cy = ((s.board ? s.d : runner.d) - this.d) * density - 0.5
      const reach = track ? 0.71 : s.ride.reach
      const tail = reach - 0.08
      const rx = (halfWidth * 1.16 + reach * Math.abs(t)) * density
      const ry = (reach + halfWidth * 1.16 * Math.abs(t)) * density
      // Paired cleats form a staggered impression. Phase follows belt
      // travel, so wheelspin smears the pattern and a locked brake skids.
      const phase = track ? s.trackDistance - 0.575 : 0
      const bias = clamp(runner.slip * 0.21, -0.85, 0.85)
      let moved = 0
      for (let j = Math.max(1, Math.floor(cy - ry)); j <= Math.min(rows - 2, cy + ry); j++) {
        for (let i = Math.max(1, Math.floor(cx - rx)); i <= Math.min(width - 2, cx + rx); i++) {
          const across = ((i - cx) * c + (j - cy) * t) / density
          if (Math.abs(across) > halfWidth * 1.16) continue
          const along = ((j - cy) * c - (i - cx) * t) / density
          if (along < -tail || along > reach) continue
          const grit = Math.sin((i + this.x * density) * 16.21 + (j + this.d * density) * 1.37)
          const tread = track
            ? 0.79 + 0.21 * Math.cos((phase + along + Math.abs(across) * 0.36) * 29.75)
            : 1
          const pressure =
            tread *
            clamp((1.1 - Math.abs(across) / halfWidth + grit * 0.062) * 3.2, 0, 1) *
            clamp((reach - along) * (s.motor ? 4.5 : 2.3), 0, 1) *
            clamp((tail + along) * 5, 0, 1)
          const k = j * stride + i * 2
          const cut = Math.max(
            0,
            Math.round(dig * pressure * (s.board ? 1 + (0.45 * s.edge * across) / halfWidth : 1)) -
              this.data[k],
          )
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
      runner.plow = approach(
        runner.plow,
        clamp(area / (track ? 0.103 : s.board ? 0.082 : 0.052), 0, 1.8),
        14,
        tick,
      )
      if (s.board) s.runners[1].plow = runner.plow
    }
    this.changed = true
  }
}
