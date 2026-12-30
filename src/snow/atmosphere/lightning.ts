import { staticTexture } from '../rendering/staticTexture.ts'
import * as T from 'three/webgpu'
import { clamp, random } from '../../shared/math.ts'

// A small atlas of branching discharge channels in angular sky coordinates.
// Midpoint displacement keeps the large bends connected at every detail scale.
export const lightningAtlas = staticTexture(() => {
  const size = 256,
    width = size * 2
  const pixels = new Uint8Array(width * width)
  const rand = random(19254)
  for (let i = 0; i < 4; i++) {
    const offset = (i % 2) * size + Math.floor(i / 2) * size * width
    function trace(x: number, y: number, endX: number, endY: number, power: number, level: number) {
      const length = Math.hypot(endX - x, endY - y)
      if (length < 0.8 || level > 12) {
        const a = Math.round(x),
          b = Math.round(y)
        if (a < 3 || b < 3 || a >= size - 3 || b >= size - 3) return
        for (let j = b - 2; j <= b + 2; j++)
          for (let k = a - 2; k <= a + 2; k++) {
            const d2 = (k - x) ** 2 + (j - y) ** 2
            const glow = 0.86 * Math.exp(-d2 * 1.32) + 0.14 * Math.exp(-d2 * 0.27)
            const edge = clamp((size - y) / 42, 0, 1)
            const index = offset + j * width + k
            pixels[index] = Math.max(pixels[index], Math.round(power * edge * glow))
          }
        return
      }
      const mx = (x + endX) * 0.5 + (rand() - 0.5) * length * 0.46
      const my = (y + endY) * 0.5 + (rand() - 0.5) * length * 0.19
      trace(x, y, mx, my, power, level + 1)
      trace(mx, my, endX, endY, power, level + 1)
      if (power > 80 && level >= 2 && level <= 5 && rand() < 0.21) {
        const fork = (rand() < 0.5 ? -1 : 1) * (12 + rand() * 43)
        trace(mx, my, mx + fork, my - 10 - rand() * 46, power * 0.38, level + 1)
      }
    }
    trace(128 + (rand() - 0.5) * 45, 254, 128, 1, 255, 0)
  }
  const atlas = new T.DataTexture(pixels, width, width, T.RedFormat)
  atlas.magFilter = atlas.minFilter = T.LinearFilter
  atlas.needsUpdate = true
  return atlas
})
