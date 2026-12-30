import { staticTexture } from '../rendering/staticTexture.ts'
import * as T from 'three/webgpu'
import { random } from '../../shared/math.ts'

// Share the pile scale and mip level between the terrain and the loose tips.
export const pileScale = 0.189,
  pileMip = 1.36,
  pileBase = 0.29

function filtered(map: T.DataTexture, repeat = true) {
  if (repeat) map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// A repeatable pile of soft wisps. Start with small pillows pressed up
// against one another, then grow the loose fibre ends on top. Retain the
// height, gentle gradients and bright tips for sampling at different scales.
export const batting = staticTexture(() => {
  const n = 256
  const rand = random(50817),
    heights = new Float32Array(n * n),
    tips = new Float32Array(n * n)
  const at = (x: number, y: number) => (x & 255) + ((y & 255) << 8)
  function wisp(x: number, y: number, r: number, h: number, scatter: number) {
    const slant = rand() - 0.5
    const scale = 0.83 + 0.5 * rand()
    for (let j = Math.ceil(y - r * 1.4); j <= y + r * 1.4; j++)
      for (let i = Math.ceil(x - r * 1.65); i <= x + r * 1.65; i++) {
        const u = (i - x + (j - y) * slant) / r,
          v = ((j - y) / r) * scale
        const d = 1 - u * u - v * v
        if (d <= 0) continue
        const k = at(i, j)
        const bloom = h * d * d
        heights[k] += bloom
        tips[k] = Math.max(tips[k], scatter * d * d)
      }
  }
  for (let i = 0; i < 521; i++) {
    const x = rand() * n,
      y = rand() * n,
      r = 4 + rand() * 11
    wisp(x, y, r, 0.165 + rand() * 0.234, 0)
    for (let k = 0; k < 22; k++) {
      const t = rand() * Math.PI * 2,
        length = r * Math.sqrt(rand())
      const x1 = x + Math.cos(t) * length,
        y1 = y + Math.sin(t) * length
      wisp(x1, y1, 0.62 + rand() * 3.4, 0.085 + rand() * 0.224, rand() ** 7)
      wisp(x1, y1, 0.69 + rand() * 1.28, 0.266 * rand(), rand() ** 4)
    }
  }
  const bytes = new Uint8ClampedArray(n * n * 4)
  for (let k = 0; k < heights.length; k++) heights[k] = 1 - Math.exp(-1.52 * heights[k])
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = at(x, y)
      bytes[k * 4] = heights[k] * 255
      bytes[k * 4 + 1] = 128 + (heights[at(x - 1, y)] - heights[at(x + 1, y)]) * 149
      bytes[k * 4 + 2] = 128 + (heights[at(x, y - 1)] - heights[at(x, y + 1)]) * 149
      bytes[k * 4 + 3] = tips[k] * 255
    }
  return filtered(new T.DataTexture(new Uint8Array(bytes.buffer), n, n))
})

// Store just the glint of the topmost crystal at each point.
export const crystalMap = staticTexture(() => {
  const size = 256
  const rand = random(53577)
  const bed = new Float32Array(size * size)
  const glints = new Uint8Array(size * size)
  const at = (x: number, y: number) => (x & 255) + ((y & 255) << 8)
  for (let i = 0; i < 9500; i++) {
    const x = rand() * size,
      y = rand() * size
    const r = 1.17 + rand() ** 2 * 3.8
    const height = (0.54 + 0.46 * rand()) * (0.47 + (0.53 * r) / 5)
    const facet = rand() ** 6
    for (let j = Math.ceil(y - r); j <= y + r; j++) {
      for (let k = Math.ceil(x - r); k <= x + r; k++) {
        const shape = 1 - ((j - y) ** 2 + (k - x) ** 2) / (r * r)
        if (shape <= 0) continue
        const n = at(k, j)
        const peak = height * Math.sqrt(shape)
        if (bed[n] >= peak) continue
        bed[n] = peak
        glints[n] = 255 * facet * shape * shape
      }
    }
  }
  return filtered(new T.DataTexture(glints, size, size, T.RedFormat))
})

// Pack a 4 x 4 set of loose clusters. Build from the large, translucent core
// out to the dust caught at the ends of individual strands. Tint, glitter,
// and coverage get filtered together down the mip chain.
export const flockAtlas = staticTexture(() => {
  const size = 256,
    cell = size / 4
  const rand = random(30921)
  const pixels = new Uint8ClampedArray(size * size * 4)
  const tau = 2 * Math.PI
  for (let j = 0; j < 16; j++) {
    const cx = cell * ((j % 4) + 0.5),
      cy = cell * (Math.floor(j / 4) + 0.5)
    function fleck(x: number, y: number, r: number, light: number, opacity: number, shine: number) {
      for (let q = Math.ceil(y - r); q <= y + r; q++) {
        if (Math.abs(q) > cell / 2 - 3) continue
        for (let p = Math.ceil(x - r); p <= x + r; p++) {
          if (Math.abs(p) > cell / 2 - 3) continue
          const dx = (p - x) / r,
            dy = (q - y) / r
          const w = 1 - dx * dx - dy * dy
          if (w <= 0) continue
          const k = 4 * ((cy + q) * size + cx + p)
          const a = w * opacity
          const l = light * (1 + 0.24 * dy)
          pixels[k] = pixels[k] * (1 - a) + l * 240 * a
          pixels[k + 1] = Math.max(pixels[k + 1], 255 * shine * w * w)
          pixels[k + 3] += a * (255 - pixels[k + 3])
        }
      }
    }
    fleck(0, 0, 23, 0.57, 0.64, 0)
    for (let m = 0; m < 52; m++) {
      const bearing = rand() * tau
      const length = rand() ** 0.61 * 19
      const x = length * Math.cos(bearing),
        y = length * Math.sin(bearing) * 0.73
      const r = 2.6 + rand() ** 2 * 6.4
      const light = 0.32 + 0.34 * rand() + 0.011 * y
      fleck(x, y, r, light, 0.58, 0)
      for (let i = 0; i < 16; i++) {
        const angle = rand() * tau
        const a = Math.cos(angle),
          b = Math.sin(angle)
        const reach = r * (0.33 + rand() * 0.94)
        const strand = rand() ** 3
        for (let h = 1; h <= 4; h++)
          fleck(
            x + (a * reach * h) / 4,
            y + (b * reach * h) / 4,
            0.55 + rand() * 1.09,
            light + 0.32 * strand,
            0.56,
            0,
          )
        fleck(
          x + a * reach,
          y + b * reach,
          0.83 + rand() ** 2 * 1.94,
          light + 0.46 * strand,
          0.81,
          rand() ** 18,
        )
      }
    }
    for (let k = 0; k < 59; k++) {
      const angle = rand() * tau,
        d = 15 + rand() * 13
      fleck(
        d * Math.cos(angle),
        d * Math.sin(angle) * 0.877,
        0.61 + rand() * 1.33,
        0.59 + rand() * 0.48,
        0.8,
        rand() ** 6,
      )
    }
  }
  return filtered(new T.DataTexture(new Uint8Array(pixels.buffer), size, size), false)
})
