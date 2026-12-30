import type { Texture } from 'three/webgpu'
import { mix, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import type { ArtStyle } from '../../shared/art.ts'
import { snowFacets } from '../surface/polySnow.ts'
import { mountain } from '../terrain/park.ts'

// Share a projection across the banks, abutments and ceilings. Crown's
// organ-pipe basalt splits vertically, Prism's glacial beds run across it.
export function strata(style: ArtStyle, detail: Texture, rock?: Texture) {
  const p = positionWorld
  const u = p.x.add(p.z.mul(0.79))
  const v = p.y.add(p.x.mul(0.21)).sub(p.z.mul(0.12))
  const plane = vec2(u, v)
  if (style === 'poly') {
    const facet = texture(snowFacets(), plane.div(vec2(34, 52))).rg
    const band = facet.x.mul(0.65).add(facet.y.mul(0.35))
    const stone = mix(vec3(0.031, 0.038, 0.11), vec3(0.25, 0.38, 0.67), band)
    return { band, stone, value: vec3(band.add(0.5)) }
  }
  const pixel = style === 'pixel'
  const uv = pixel ? plane.mul(3).floor().div(3) : plane
  const fold = texture(detail, uv.mul(vec2(0.026, 0.091))).r
  const seam = texture(detail, uv.mul(vec2(0.084, 0.36)).add(fold.mul(0.18))).g
  const band = seam.mul(0.48).add(fold.mul(0.52))
  if (style === 'original') {
    const slab = rock
      ? texture(rock, uv.mul(vec2(0.066, 0.12)).add(fold.mul(0.062))).rgb
      : vec3(band.mul(0.14))
    const grit = rock ? texture(rock, vec2(p.z.sub(p.x), p.y).mul(0.34)).g : seam.mul(0.3)
    const value = slab.mul(3.7).add(grit.mul(1.4)).add(0.31)
    const stone = mix(vec3(0.042, 0.048, 0.063), vec3(0.2, 0.23, 0.26), band).mul(value)
    return { band, value, stone }
  }
  if (style === 'miniature') {
    const nap = texture(detail, uv.mul(vec2(0.72, 1.38))).a
    const value = vec3(nap.mul(0.6).add(0.74))
    const stone = mix(vec3(0.045, 0.08, 0.15), vec3(0.23, 0.38, 0.57), band).mul(value)
    return { band, stone, value }
  }
  const axis = mountain === 'crown' ? uv.yx : uv
  const stroke = texture(detail, axis.mul(vec2(0.067, 0.21)).add(fold.mul(0.047))).r
  const tone = smoothstep(0.21, 0.79, stroke.mul(0.5).add(band.mul(0.5)))
  const ink = pixel ? tone.mul(3.99).floor().div(3) : tone
  const cobalt = mix(vec3(0.028, 0.026, 0.115), vec3(0.102, 0.149, 0.415), ink)
  const stone = mix(cobalt, vec3(0.305, 0.318, 0.55), smoothstep(0.68, 1, ink))
  return { band: ink.mul(0.58).add(band.mul(0.42)), stone, value: vec3(ink.mul(0.63).add(0.69)) }
}
