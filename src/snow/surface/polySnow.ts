import { staticTexture } from '../rendering/staticTexture.ts'
import * as T from 'three/webgpu'
import { mix, output, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import { random } from '../../shared/math.ts'
import type { Air } from '../atmosphere/weather.ts'

// Bake the slopes of a small, irregular triangulation. This keeps the
// facets independent of piste tessellation, streaming seams and ski ruts.
export const snowFacets = staticTexture(() => {
  const size = 256,
    side = 12
  const rand = random(1797)
  const data = new Uint8Array(size * size * 2)
  const grid = Array.from({ length: side ** 2 }, () => [rand() * 0.56, rand() * 0.56, rand()])
  function vertex(i: number, j: number) {
    const [x, y, h] = grid[(j % side) * side + (i % side)]
    return new T.Vector3(((i + x) * size) / side, ((j + y) * size) / side, (h * size) / side)
  }
  function triangle(a: T.Vector3, b: T.Vector3, c: T.Vector3) {
    const n = new T.Triangle(a, b, c).getNormal(new T.Vector3())
    const p = new T.Vector3()
    const inside = (u: T.Vector3, v: T.Vector3) =>
      (v.x - u.x) * (p.y - u.y) >= (v.y - u.y) * (p.x - u.x)
    for (let i = Math.floor(Math.min(a.x, b.x, c.x)); i < Math.max(a.x, b.x, c.x); i++) {
      for (let j = Math.floor(Math.min(a.y, b.y, c.y)); j < Math.max(a.y, b.y, c.y); j++) {
        p.set(i + 0.5, j + 0.5, 0)
        if (!inside(a, b) || !inside(b, c) || !inside(c, a)) continue
        const k = ((j % size) * size + (i % size)) * 2
        data[k] = 128 + 126 * n.x
        data[k + 1] = 128 + 126 * n.y
      }
    }
  }
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const a = vertex(i, j),
        b = vertex(i + 1, j),
        c = vertex(i + 1, j + 1),
        d = vertex(i, j + 1)
      if (a.distanceToSquared(c) < b.distanceToSquared(d)) {
        triangle(a, b, c)
        triangle(a, c, d)
      } else {
        triangle(a, b, d)
        triangle(b, c, d)
      }
    }
  const tile = new T.DataTexture(data, size, size, T.RGFormat)
  tile.wrapS = tile.wrapT = T.RepeatWrapping
  tile.minFilter = T.LinearMipmapLinearFilter
  tile.magFilter = T.LinearFilter
  tile.generateMipmaps = true
  tile.anisotropy = 4
  tile.needsUpdate = true
  return tile
})

export function polySnow(air: Air, shade: T.Node<'float'>, bank: T.Node<'float'>) {
  const point = positionWorld.xz
  const tile = snowFacets()
  const broad = texture(tile, point.div(vec2(45, 57))).rg
  const slant = vec2(point.x.add(point.y.mul(0.47)), point.y.sub(point.x.mul(0.47)))
  const cut = texture(tile, slant.div(vec2(13, 22))).rg
  const face = broad.sub(0.5).mul(1.46).add(cut.sub(0.5).mul(0.98))
  const light = vec2(air.direction.x.mul(3.4).sub(0.43), air.direction.z).normalize()
  const facet = face.dot(light)
  const warm = smoothstep(0.04, 0.127, air.direction.y)
    .oneMinus()
    .mul(air.night.oneMinus())
    .mul(air.cover.oneMinus())
  const sunlit = mix(vec3(0.79, 0.99, 1.21), vec3(1.18, 0.84, 0.74), warm)
  const cool = vec3(0.456, 0.76, 1.19)
  const hue = mix(cool, sunlit, facet.add(0.49).clamp())
  const snow = output.rgb
    .mul(hue)
    .mul(facet.mul(0.65).add(0.91))
    .add(vec3(0.085, 0.112, 0.153).mul(air.diffuse).mul(facet.add(1)))
  const edge = smoothstep(0.18, 0.81, bank)
  const rim = mix(vec3(0.49, 0.73, 0.98), vec3(1.18, 1.04, 0.783), air.sun)
  return snow
    .mul(mix(vec3(1), vec3(0.208, 0.45, 0.768), shade))
    .add(rim.mul(edge).mul(0.28).mul(air.powderTint))
}
