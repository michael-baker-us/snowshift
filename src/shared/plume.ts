import * as T from 'three/webgpu'
import { mix, random, smooth, unit } from './math.ts'

// Tileable value noise, baked once into a small cloud with a lit, turbulent
// rim. Reuse the same texture for suspended powder, breaker spray, dust and flares.
export function plumeMap() {
  const size = 192
  const data = new Uint8Array(size * size * 4)
  const rand = random(74153)
  const field = Float32Array.from({ length: 256 * 256 }, rand)
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const u = smooth(x - i),
      v = smooth(y - j)
    const a = (i & 255) + ((j & 255) << 8)
    const b = ((i + 1) & 255) + ((j & 255) << 8)
    return mix(
      mix(field[a], field[b], u),
      mix(field[(a + 256) & 65535], field[(b + 256) & 65535], u),
      v,
    )
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size,
        v = (y + 0.5) / size
      let n = 0
      for (let f = 5; f <= 160; f *= 2) n += (noise(u * f, v * f) - 0.5) * Math.pow(5 / f, 0.74)
      const radius = 2 * Math.hypot(u - 0.5, v - 0.5)
      const density = 1 - radius + 0.43 * n
      const light = unit(0.77 + n * 0.29 + (v - u) * 0.27 - density * 0.14)
      const i = 4 * (y * size + x)
      data[i] = data[i + 1] = data[i + 2] = 255 * light
      data[i + 3] = 244 * smooth(density / 0.48) * smooth((1 - radius) / 0.22)
    }
  }
  const map = new T.DataTexture(data, size, size)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}
