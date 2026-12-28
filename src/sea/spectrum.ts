import { random, smooth } from '../shared/math.ts'

// Wind-sea bands in metres. Limit the short-wave tail by slope variance
// so increasing the grid resolution doesn't increase the surface energy.
export const bands = [
  { width: 61, min: 2.8, max: 15, slope: 0.169 },
  { width: 14.3, min: 0.57, max: 3.7, slope: 0.115 },
  { width: 3.1, min: 0.115, max: 0.78, slope: 0.084 },
]

export function spectrum(size: number, band: (typeof bands)[number]) {
  const data = new Float32Array(size * size * 4)
  const rand = random(Math.round(band.width * 100))
  const freq = (i: number) => (2 * Math.PI * (i < size / 2 ? i : i - size)) / band.width
  const peak = Math.sqrt((9.81 * 2 * Math.PI) / 10.8)
  let variance = 0
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = freq(i),
        z = freq(j)
      const k = Math.hypot(x, z)
      const length = (2 * Math.PI) / k
      if (length <= band.min || length >= band.max) continue
      const omega = Math.sqrt(9.81 * k)
      // JONSWAP frequency spectrum, converted to area in k space by
      // (d omega/d k) / k. Shorter waves have a broader directional spread.
      const ratio = omega / peak
      const sigma = omega < peak ? 0.07 : 0.09
      const bump = Math.exp(-0.5 * ((ratio - 1) / sigma) ** 2)
      const energy = (omega ** -5 * Math.exp(-1.25 * ratio ** -4) * 3.3 ** bump * omega) / (2 * k * k)
      const cosine = (0.5 * x + Math.sqrt(0.75) * z) / k
      const spread = 0.025 + Math.max(0, cosine) ** (1.4 + 5 / ratio)
      const taper =
        smooth((length - band.min) / (band.min * 0.3)) * smooth((band.max - length) / (band.max * 0.23))
      const amplitude = Math.sqrt(-2 * Math.log(1 - rand()) * energy * spread * taper)
      const phase = rand() * 2 * Math.PI
      const index = 4 * (j * size + i)
      data[index] = amplitude * Math.cos(phase)
      data[index + 1] = amplitude * Math.sin(phase)
      data[index + 2] = x
      data[index + 3] = z
      variance += 0.5 * amplitude ** 2 * k ** 2
    }
  const gain = (0.5 * band.slope) / Math.sqrt(variance)
  for (let i = 0; i < data.length; i += 4) {
    data[i] *= gain
    data[i + 1] *= gain
  }
  return data
}
