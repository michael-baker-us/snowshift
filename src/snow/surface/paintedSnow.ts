import { staticTexture } from '../rendering/staticTexture.ts'
import * as T from 'three/webgpu'
import { mix as blend, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import { mix, random, unit } from '../../shared/math.ts'

// Lay down overlapping, tapered strokes on a seamless tile. The first
// channel holds the body of the paint, the second the dry bristle marks.
export const brushTile = staticTexture(() => {
  const size = 256
  const rand = random(5891)
  const pixels = new Uint8Array(size * size * 2).fill(128)
  for (let n = 0; n < 780; n++) {
    const x = Math.floor(rand() * size)
    const y = Math.floor(rand() * size)
    const width = 5 + Math.floor(rand() * 11)
    const length = 24 + Math.floor(rand() * 53)
    const slant = (rand() - 0.5) * 0.32
    const curve = (rand() - 0.5) * 4
    const value = 10 + 235 * rand()
    const cut = (rand() - 0.5) * 0.38
    for (let i = 0; i < width; i++) {
      const cross = ((i + 0.5) / width) * 2 - 1
      const tip = length * (1 - cross * cross * 0.24 + cross * cut - rand() * 0.17)
      const start = length * (0.09 * rand() + 0.06 * cross * cross)
      const bristle = 255 * rand()
      for (let j = Math.floor(start); j < tip; j++) {
        const v = j / length
        const u = x + i + j * slant + curve * v * (1 - v) * 4
        const k = (((y + j) & (size - 1)) * size + (Math.floor(u) & (size - 1))) * 2
        const load = unit((tip - j) * 0.18) * (0.84 + rand() * 0.16)
        pixels[k] = mix(pixels[k], value, load)
        pixels[k + 1] = mix(pixels[k + 1], bristle, load)
      }
    }
  }
  const tile = new T.DataTexture(pixels, size, size, T.RGFormat)
  tile.wrapS = tile.wrapT = T.RepeatWrapping
  tile.generateMipmaps = true
  tile.minFilter = T.LinearMipmapLinearFilter
  tile.magFilter = T.LinearFilter
  tile.anisotropy = 4
  tile.needsUpdate = true
  return tile
})

export function paintedSnow(
  point: T.Node<'vec2'>,
  bank: T.Node<'float'>,
  compact: T.Node<'float'>,
) {
  const tile = brushTile()
  // All three scales stay fixed on the slope. At a grazing angle, the
  // sampler filters the bristles down to their mean before the larger
  // washes. No single distance or screen resolution turns off the paint.
  const sweep = sin(point.y.mul(0.22).add(point.x.mul(0.14)))
  const curl = sin(point.y.mul(0.47).sub(point.x.mul(0.26)))
  const broad = texture(
    tile,
    vec2(point.x.add(sweep.mul(1.16)).add(point.y.mul(0.13)), point.y).div(vec2(56, 37)),
  )
  const middle = texture(
    tile,
    vec2(point.x.sub(curl.mul(0.38)).sub(point.y.mul(0.12)), point.y).div(vec2(13, 13)),
  )
  const dry = texture(tile, vec2(point.x.add(curl.mul(0.093)), point.y).div(vec2(2.5, 4.7)))

  // Cooler blues show through the thinner paint. Broken tips on each
  // wash catch the warmer light, without painting over cast shadows.
  const wash = broad.r.sub(0.5).mul(0.41).add(middle.r.sub(0.5).mul(0.36))
  const grain = dry.r.sub(0.5).mul(0.39).add(dry.g.sub(0.5).mul(0.21))
  const pigment = vec3(1.29, 1.04, 0.63).mul(wash).add(grain).add(1)
  const paint = blend(pigment, vec3(1), compact.mul(0.6))
  const glint = smoothstep(0.68, 0.92, dry.g).mul(bank).mul(0.19)
  return { paint, glint }
}
