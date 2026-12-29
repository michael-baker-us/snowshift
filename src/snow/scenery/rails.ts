import { pigment } from './pigment.ts'
import type { ArtStyle } from '../../shared/art.ts'
import * as T from 'three/webgpu'
import { vec3 } from 'three/tsl'
import { feature, parkLength } from '../terrain/park.ts'

// Reuse a single batch of boxes for the six visible park sections.
export function parkRails(stadium: T.Group, style: ArtStyle, detail: T.Texture) {
  const styled = style !== 'original'
  const paint = new T.MeshStandardNodeMaterial({ roughness: 0.44, metalness: 0.19 })
  if (styled) {
    paint.colorNode = pigment(style, detail, vec3(1))
    paint.roughness = style === 'miniature' ? 0.61 : 0.83
    paint.metalness = 0.03
  }
  // Two features per section, with room for rails, end caps and supports.
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), paint, 6 * 2 * 12)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.count = 0
  stadium.add(mesh)
  const part = new T.Object3D(),
    tint = new T.Color()
  function box(
    x: number,
    y: number,
    d: number,
    w: number,
    h: number,
    l: number,
    color: number,
    angle = 0,
  ) {
    part.position.set(x, y, -d)
    part.scale.set(w, h, l)
    part.rotation.set(angle, 0, 0)
    part.updateMatrix()
    mesh.setColorAt(mesh.count, tint.setHex(color))
    mesh.setMatrixAt(mesh.count++, part.matrix)
  }
  function park(index: number) {
    const pitch = -Math.atan(0.315)
    for (let i = index - 1; i <= index + 4; i++)
      for (const side of [-1, 1]) {
        const { box: wide, x, start, end, rise } = feature(i, side)
        const d = (start + end) / 2,
          l = (end - start) * Math.hypot(1, 0.315)
        const y = 0.123 + rise - 0.315 * d
        box(x, y - 0.1, d, wide ? 1.48 : 0.24, 0.19, l, 0x1e3249, pitch)
        box(x, y + 0.005, d, wide ? 1.51 : 0.27, 0.047, l, 0xd9e3ef, pitch)
        if (wide) box(x, y - 0.41, d, 1.43, 0.46, l, 0xff5316, pitch)
        else
          for (let p = start + 0.4; p < end; p += 3.5)
            box(x, 0.34 - 0.315 * p, p, 0.14, 0.79, 0.15, 0xff5418)
        for (const p of [start, end])
          box(x, rise - 0.315 * p, p, wide ? 1.5 : 0.25, 0.23, 0.12, 0xff5418)
      }
  }
  let previous = NaN
  return (d: number) => {
    const index = Math.floor(d / parkLength)
    if (index === previous) return
    previous = index
    mesh.count = 0
    park(index)
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
}
