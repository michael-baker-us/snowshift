import { TrackHistory, shiftTracks } from './trackHistory.ts'
import type { ArtStyle } from '../../shared/art.ts'
import type { WindField } from '../atmosphere/wind.ts'
import type { Sled } from '../physics/sled.ts'
import { approach, clamp } from '../../shared/math.ts'
import { penetration } from '../terrain/heightfield.ts'
import { tick } from '../physics/physicsClock.ts'

// A moving window in world metres. The two byte channels store compaction
// and snow banked up by the blades. No history is drawn through a jump.
const span = 24,
  length = 20
export const density = 18,
  width = density * span
const windStep = 0.024 / density
export const cutScale = 0.2,
  bankScale = 0.21

export class SnowWake {
  readonly history: TrackHistory
  readonly data: Uint8Array<ArrayBuffer>
  private readonly pairs: Uint32Array
  private readonly shift: Int16Array
  elapsed = 0
  private snowfall = 0
  private downhill = true
  x = -span / 2
  d = -14
  changed = true
  readonly bankCompression: number
  readonly density: number
  readonly width: number
  readonly rows: number
  readonly stride: number
  constructor(bankCompression = 0, samples = density, history?: TrackHistory) {
    this.history = history ?? new TrackHistory()
    this.density = samples
    this.width = samples * span
    this.rows = samples * length
    this.stride = 2 * this.width
    this.bankCompression = bankCompression
    this.data = new Uint8Array(this.stride * this.rows)
    this.pairs = new Uint32Array(this.data.buffer)
    this.shift = new Int16Array(this.width)
  }
  // Miniature samples the same patch of snow at a higher density. Carry
  // both the cut and the displaced snow across the change of grid.
  static forStyle(style: ArtStyle, previous?: SnowWake, history = previous?.history) {
    const miniature = style === 'miniature'
    const samples = miniature ? 28 : density
    if (previous?.density === samples) {
      previous.changed = true
      return previous
    }
    const next = new SnowWake(miniature ? 1.34 : 0, samples, history)
    if (previous) next.copyTracks(previous)
    return next
  }
  // Copy only when the next style takes over. The rider may have travelled
  // hundreds of metres since the shaders were prepared.
  copyTracks(previous: SnowWake, sharedArchive = false) {
    const next = this
    next.changed = true
    if (!sharedArchive) next.history.changed = true
    next.x = previous.x
    next.d = previous.d
    next.elapsed = previous.elapsed
    next.snowfall = previous.snowfall
    next.downhill = previous.downhill
    if (next.density === previous.density) {
      next.data.set(previous.data)
      return
    }
    // Resample packed cut/bank pairs. The column lookup is identical on
    // every row, including when returning to the coarser grid.
    const scale = previous.density / next.density
    const columns = new Uint16Array(next.width)
    for (let x = 0; x < next.width; x++) columns[x] = Math.round(x * scale)
    const source = new Uint16Array(previous.data.buffer)
    const target = new Uint16Array(next.data.buffer)
    for (let y = 0; y < next.rows; y++) {
      const row = Math.round(y * scale) * previous.width
      const to = y * next.width
      for (let x = 0; x < next.width; x++) target[to + x] = source[row + columns[x]]
    }
  }
  clear() {
    this.history.clear()
    this.data.fill(0)
    this.elapsed = this.snowfall = 0
    this.downhill = true
    this.x = -12
    this.d = -14
    this.changed = true
  }
  follow(x: number, d: number) {
    const lateral = x - this.x - span / 2
    const dx = Math.abs(lateral) > 6 ? Math.round(lateral) : 0
    const ahead = d - this.d
    const dd =
      ahead > 16 ? Math.ceil((ahead - 16) / 4) * 4 : ahead < 4 ? Math.floor((ahead - 4) / 4) * 4 : 0
    if (!dx && !dd) return
    this.history.save(this, dx, dd)
    shiftTracks(this, dx, dd)
  }
  offset(x: number, d: number) {
    const { density, width, rows, stride } = this
    const u = (x - this.x) * density,
      v = (d - this.d) * density
    if (u < 0 || v < 0 || u >= width || v >= rows) return 0
    const data = this.data
    if (!this.bankCompression) {
      const k = Math.floor(v) * stride + Math.floor(u) * 2
      return (data[k + 1] * bankScale - data[k] * cutScale) / 255
    }
    // Match the linear sampler of the two-channel displacement map.
    // Interpolate before rounding off the banks, as in the vertex shader.
    const a = clamp(u - 0.5, 0, width - 1),
      b = clamp(v - 0.5, 0, rows - 1)
    const i = Math.min(width - 2, Math.floor(a)),
      j = Math.min(rows - 2, Math.floor(b))
    const t = a - i,
      f = b - j
    function sample(k: number) {
      const north = data[k] * (1 - t) + data[k + 2] * t
      const south = data[k + stride] * (1 - t) + data[k + stride + 2] * t
      return (north * (1 - f) + south * f) / 255
    }
    const k = j * stride + i * 2
    const loose = sample(k + 1)
    return (loose * bankScale) / (1 + this.bankCompression * loose) - sample(k) * cutScale
  }
  // Scatter the displaced volume across a soft shoulder. Existing banks
  // can subsequently be picked up and pushed farther out by either ski.
  deposit(x: number, y: number, amount: number) {
    const { width, rows, stride } = this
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
  // Wind and gravity move loose powder. Falling snow gradually buries
  // old impressions, even where there is no loose material left to blow.
  drift(field: Pick<WindField, 'at'>, dt: number, snow = 0) {
    this.elapsed += dt
    if (this.elapsed + 1e-9 < 1 / 12) return
    this.elapsed -= 1 / 12
    // At 12 Hz a blizzard (4) buries one depth unit per step (~0.8 mm).
    // Accumulate fractional units so a light flurry still settles.
    this.snowfall += (snow / 4) ** 2
    const refill = Math.floor(this.snowfall)
    this.snowfall -= refill
    if (refill) this.history.bury(refill)
    const { density, width, rows, stride, data: a, shift } = this
    // Alternate which neighbour along the run can accept snow. Process the
    // destination row first so no lump can travel twice in one update.
    const step = this.downhill ? 1 : -1
    this.downhill = !this.downhill
    const rise = 255 / (density * bankScale)
    for (let j = step > 0 ? rows - 2 : 1; j > 0 && j < rows - 1; j -= step) {
      // Find active pairs of cells directly in the packed RG data. Empty
      // rows and untouched margins need no wind samples or transport work.
      const start = (j * width) / 2
      let lo = start,
        hi = start + width / 2
      while (lo < hi && !this.pairs[lo]) lo++
      if (lo === hi) continue
      while (!this.pairs[hi - 1]) hi--
      const first = Math.max(1, (lo - start) * 2)
      const end = Math.min(width - 1, (hi - start) * 2)
      const from = Math.max(1, first - 2)
      const until = Math.min(width - 1, end + 2)
      const row = j * stride + 1
      const d = this.d + (j + 0.5) / density
      const nextRow = j + step > 0 && j + step < rows - 1
      shift.fill(0, from, until)
      let touched = false
      for (let i = first; i < end; i++) {
        const k = row + i * 2
        const mass = a[k]
        if (mass < 5 && !(refill && a[k - 1])) continue
        const x = this.x + (i + 0.5) / density
        const v = field.at(x, d)
        if (refill && a[k - 1]) {
          // A raised upwind lip traps more fresh snow in its lee.
          const bank = a[k - Math.sign(v) * 2]
          const sheltered = Math.abs(v) > 2 && bank > mass + 16
          a[k - 1] = Math.max(0, a[k - 1] - refill * (sheltered ? 2 : 1))
          this.changed = true
        }
        if (mass < 5) continue
        // Neighbouring parts of the same ridge tend to break together.
        // Broad, world-fixed variation keeps the edge from forming teeth.
        const repose = rise * (0.72 + 0.11 * Math.sin(x * 12 + d * 17))
        const maxFlow = mass * 0.2
        for (let side = -1; side <= 1; side++) {
          const across = side !== 0
          if (across ? i + side < 1 || i + side >= width - 1 : !nextRow) continue
          const to = k + (across ? side * 2 : step * stride)
          const slope = mass - a[to] + ((a[to - 1] - a[k - 1]) * cutScale) / bankScale
          const excess = slope - repose
          if (excess < 4) continue
          const room = 255 - a[to] - (across ? shift[i + side] : 0)
          const flow = Math.min(Math.floor(Math.min(maxFlow, excess * 0.25)), room)
          shift[i] -= flow
          if (across) shift[i + side] += flow
          else a[to] += flow
          touched = true
        }
        const amount = Math.floor(
          mass *
            clamp((Math.abs(v) - 4.1) * windStep * density, 0, this.bankCompression ? 0.27 : 0.19),
        )
        if (!amount) continue
        const to = i + Math.sign(v) * (Math.abs(v) > 7 ? 2 : 1)
        if (to < 1 || to >= width - 1) continue
        const moved = Math.min(amount, 255 - a[row + to * 2] - shift[to])
        shift[i] -= moved
        shift[to] += moved
        touched = true
      }
      if (!touched) continue
      for (let i = from; i < until; i++) a[row + i * 2] += shift[i]
      this.changed = true
    }
  }
  // Snow shaken off a bough is loose material. Let the next ski sweep
  // it up, even when it has fallen into an already pressed track.
  settle(x: number, d: number, radius: number) {
    const { density, width, rows, stride } = this
    const cx = (x - this.x) * density - 0.5,
      cy = (d - this.d) * density - 0.5
    const spread = Math.max(1.6, radius * density * 2.1)
    if (cx < spread + 1 || cy < spread + 1 || cx > width - 2 - spread || cy > rows - 2 - spread)
      return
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
    const { density, width, rows, stride } = this
    this.follow(s.x, s.d)
    const speed = Math.hypot(s.v, s.vx)
    const sliding = s.fall > 0.64
    if (!s.ground || (speed < 0.12 && !(sliding && s.tumble.strike > 0.32))) {
      s.track.plow = 0
      for (const blade of s.runners) blade.plow = 0
      return
    }
    // Press the entire snowboard once. The two edges still emit separately.
    // A hip or the side of the chassis flattens a single broad patch
    // across the direction of travel instead of cutting parallel tracks.
    const single = s.board || sliding
    const contacts = single ? 1 : s.runners.length + (s.motor ? 1 : 0)
    for (let contact = 0; contact < contacts; contact++) {
      const track = contact === s.runners.length
      const runner = track ? s.track : s.runners[contact]
      if (!single && !runner.load) {
        runner.plow = 0
        continue
      }
      const yaw = (runner.yaw ?? s.yaw) + (sliding ? s.tumble.twist * s.tumble.down : 0)
      const c = Math.cos(yaw),
        t = Math.sin(yaw)
      const { depth } = runner
      const load = single ? 1 + 0.69 * s.compression : runner.load
      const churn = sliding
        ? 1
        : s.board
          ? Math.max(runner.churn, s.runners[1].churn)
          : runner.churn
      const narrow = !sliding && this.bankCompression > 0 && s.skiing
      const halfWidth = sliding
        ? s.motor
          ? 0.51
          : 0.33
        : (track ? 0.203 : narrow ? 0.059 : s.ride.width) * (1 + 0.428 * churn + 0.263 * depth)
      const dig = (255 * penetration(depth, load, churn, s.ice)) / cutScale
      const rock = sliding ? 0 : s.stride.boardContact
      // A tilted deck pushes the raised bank from its uphill edge.
      const edgeOffset = s.board && !sliding ? -s.brakeEdge * s.ride.spacing : 0
      const cx = ((single ? s.x + rock * t + edgeOffset * c : runner.x) - this.x) * density - 0.5
      const cy = ((single ? s.d - rock * c + edgeOffset * t : runner.d) - this.d) * density - 0.5
      const reach = sliding ? (s.motor ? 1.12 : 0.61) : track ? 0.71 : s.ride.reach - Math.abs(rock)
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
          const grainX = i + this.x * density,
            grainD = j + this.d * density
          const grit = Math.sin(grainX * 16.21 + grainD * 1.37)
          const ripple = narrow ? Math.sin((grainD * 22.1 + grainX * 12.4) / density) : 0
          const tread = track
            ? 0.79 + 0.21 * Math.cos((phase + along + Math.abs(across) * 0.36) * 29.75)
            : 1
          const pressure =
            tread *
            clamp(
              (1.1 - Math.abs(across) / halfWidth + grit * 0.062 + ripple * 0.04) *
                (narrow ? 2.42 : 3.2),
              0,
              1,
            ) *
            clamp((reach - along) * (s.motor ? 4.5 : narrow ? 7.6 : 2.3), 0, 1) *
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
          const edge = narrow
            ? halfWidth * 1.37 + 0.019 * grit + 0.019 * ripple
            : halfWidth * 1.38 + 0.052 * grit
          for (let side = -1; side <= 1; side += 2) {
            const share = mass * (side > 0 ? right : 1 - right)
            for (let n = 0; n < 3; n++) {
              const shift =
                (side * (edge + n * (narrow ? 0.042 + 0.042 * churn : 0.068)) - across) * density
              this.deposit(
                i + c * shift,
                j + t * shift,
                share * (n === 0 ? 0.49 : n === 1 ? 0.33 : 0.18),
              )
            }
          }
        }
      }
      const area = (moved * cutScale) / (255 * density * density * Math.max(0.12, speed) * tick)
      runner.plow = approach(
        runner.plow,
        clamp(area / (track ? 0.103 : s.board ? 0.082 : 0.052), 0, 1.8),
        14,
        tick,
      )
      if (single) s.runners[1].plow = runner.plow
      if (sliding) s.track.plow = 0
    }
    this.changed = true
  }
}
