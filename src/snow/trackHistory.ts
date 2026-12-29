interface TrackGrid {
  x: number
  d: number
  changed: boolean
  readonly data: Uint8Array
  readonly width: number
  readonly rows: number
  readonly density: number
}

// Both textures store packed snow and bank height as a pair of bytes.
// Shift in whole metres and keep the outer texels empty so clamp-to-edge
// sampling never smears a track across the rest of the mountain.
export function shiftTracks(grid: TrackGrid, dx: number, dd: number) {
  const { data, width, density } = grid
  grid.x += dx
  grid.d += dd
  grid.changed = true
  const across = dx * density * 2
  const stride = width * 2
  const skip = dd * density * stride
  if (Math.abs(across) >= stride || Math.abs(skip) >= data.length) {
    data.fill(0)
    return
  }
  if (skip > 0) {
    data.copyWithin(0, skip)
    data.fill(0, data.length - skip)
    data.fill(0, 0, stride)
  } else if (skip < 0) {
    data.copyWithin(-skip, 0)
    data.fill(0, 0, -skip)
    data.fill(0, data.length - stride)
  }
  if (!across) return
  for (let start = 0; start < data.length; start += stride) {
    const end = start + stride
    if (across > 0) {
      data.copyWithin(start, start + across, end)
      data.fill(0, end - across, end)
      data[start] = data[start + 1] = 0
    } else {
      data.copyWithin(start - across, start, end + across)
      data.fill(0, start, start - across)
      data[end - 2] = data[end - 1] = 0
    }
  }
}

// The skier only interacts with the high-resolution snow around the feet.
// Keep the grooves and raised rims that leave that patch for wider views.
// Nine samples per metre still separate the two skis at phone resolution.
const density = 9
const span = 96
const length = 80
const behind = 52

export class TrackHistory {
  readonly density = density
  readonly width = span * density
  readonly rows = length * density
  readonly data = new Uint8Array(this.width * this.rows * 2)
  readonly scaleX = 1 / span
  readonly scaleD = 1 / length
  x = -span / 2
  d = -behind
  changed = true
  private refill = 0

  clear() {
    this.x = -span / 2
    this.d = -behind
    this.data.fill(0)
    this.refill = 0
    this.changed = true
  }

  // Only archive strips that are about to leave the simulation. Include
  // a texel of overlap for bilinear filtering across the moving seam.
  save(wake: TrackGrid, dx: number, dd: number) {
    const w = wake.width / wake.density,
      h = wake.rows / wake.density
    // The whole source must fit, including on a diagonal or after a reset.
    // Allow several shifts of the smaller grid between rebases.
    const x = wake.x + w / 2 - span / 2 - this.x
    const d = wake.d + h - 6 - behind - this.d
    if (Math.abs(x) > 10 || Math.abs(d) > 8) shiftTracks(this, x, d)
    const scale = wake.density / density
    const cols = w * density,
      rows = h * density
    const left = dx < 0 ? Math.max(0, (w + dx) * density - 1) : 0
    const right = dx > 0 ? Math.min(cols, dx * density + 1) : cols
    const start = (wake.x - this.x) * density,
      top = (wake.d - this.d) * density
    const src = wake.data
    const stride = wake.width * 2
    for (let j = 0; j < rows; j++) {
      const full = (dd > 0 && j < dd * density + 1) || (dd < 0 && j >= (h + dd) * density - 1)
      if (!full && !dx) continue
      const a = Math.floor((j + 0.25) * scale) * stride
      const b = Math.floor((j + 0.75) * scale) * stride
      const dest = ((top + j) * this.width + start) * 2
      for (let i = full ? 0 : left; i < (full ? cols : right); i++) {
        const u = Math.floor((i + 0.25) * scale) * 2
        const v = Math.floor((i + 0.75) * scale) * 2
        for (let channel = 0; channel < 2; channel++) {
          const c = a + channel,
            e = b + channel
          const sum = src[c + u] + src[c + v] + src[e + u] + src[e + v]
          if (!sum) continue
          const k = dest + 2 * i + channel
          this.data[k] = Math.max(this.data[k], (sum + 2) >> 2)
          this.changed = true
        }
      }
    }
  }

  // The loose snow simulation handles the near field at 12 Hz. Batch
  // snowfall outside it to avoid a second texture upload every frame.
  bury(amount: number) {
    this.refill += amount
    if (this.refill < 8) return
    const data = this.data
    for (let i = 0; i < data.length; i++) if (data[i]) data[i] = Math.max(0, data[i] - this.refill)
    this.refill = 0
    this.changed = true
  }
}
