import type { Node, Texture } from 'three/webgpu'
import { mix, positionGeometry, texture, vec2, vec3 } from 'three/tsl'
import type { ArtStyle } from '../../shared/art.ts'

// Project in model space. A mark stays attached to a swaying flag, moving
// gondola or leaning machine. Reuse the snow detail tile at every scale.
export function pigment(style: ArtStyle, detail: Texture, color: Node<'vec3'>) {
  if (style === 'original' || style === 'poly') return color
  const p = positionGeometry
  const u = p.x.add(p.z.mul(0.71))
  const v = p.y.add(p.z.mul(0.31)).sub(p.x.mul(0.14))
  if (style === 'pixel') {
    const cell = vec2(u, v).mul(11).floor().add(0.5)
    const patch = texture(detail, cell.div(256)).r
    // Round in approximate perceptual space to keep dark wood and ink.
    const value = color.max(0).sqrt().mul(11).add(patch.mul(1.3).sub(0.12)).floor().div(11)
    return value.mul(value)
  }
  if (style === 'miniature') {
    const nap = texture(detail, vec2(u, v).mul(vec2(0.54, 1.39)))
    return color.mul(nap.a.mul(0.43).add(nap.r.mul(0.33)).add(0.62))
  }
  const strokes = texture(detail, vec2(u.mul(0.077), v.mul(0.68)))
  const wash = strokes.r.mul(0.84).add(strokes.b.mul(0.32)).add(0.42)
  return color.mul(wash).mul(mix(vec3(0.73, 0.88, 1.23), vec3(1.26, 1.05, 0.82), strokes.r))
}
