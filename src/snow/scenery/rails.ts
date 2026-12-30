import { pigment } from './pigment.ts'
import type { ArtStyle } from '../../shared/art.ts'
import * as T from 'three/webgpu'
import { vec3 } from 'three/tsl'
import { feature, parkGrade, parkLength, railHeight, railPitch } from '../terrain/park.ts'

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
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), paint, 6 * 2 * 24)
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
    const scale = Math.hypot(1, parkGrade)
    for (let i = index - 1; i <= index + 4; i++)
      for (const side of [-1, 1]) {
        const f = feature(i, side)
        const { box: wide, x, start, end, width } = f
        const d = (start + end) / 2
        // Depths are normal to the deck. In a vertical section the
        // separation of two parallel faces is greater by this factor.
        function slab(
          offset: number,
          depth: number,
          w: number,
          h: number,
          color: number,
          at = d,
          length = end - start,
        ) {
          const y = railHeight(f, at) - (depth + h / 2) * scale
          box(x + offset, y, at, w, h, length * scale, color, railPitch)
        }
        slab(0, 0.045, width - 0.028, 0.155, 0x162a42)
        slab(0, 0, width, 0.045, wide ? 0xa9bed0 : 0x93aabe)
        // Brushed edges frame the sliding surface, with a pair of
        // rubbed-in lines along the box. Cobalt wraps mark the ends.
        for (const edge of [-1, 1]) {
          slab(edge * (width * 0.5 - 0.018), -0.002, 0.036, 0.048, 0xe6edf1)
          if (wide) slab(edge * 0.24, -0.001, 0.115, 0.006, 0xc3d1da)
        }
        if (wide) {
          slab(0, 0.2, 1.43, 0.45, 0x1562bc)
          slab(0, 0.45, 1.45, 0.073, 0x192e47)
        } else {
          for (let p = start + 1.7; p < end; p += 3.5) {
            const top = railHeight(f, p) - 0.18
            box(x, top - 0.39, p, 0.145, 0.78, 0.16, 0x164681)
            box(x, top - 0.09, p, 0.19, 0.19, 0.44, 0x34485b, railPitch)
          }
        }
        for (const edge of [-1, 1]) {
          const finish = edge < 0 ? start : end
          slab(0, 0.012, width + 0.026, 0.21, 0x1545b4, finish - edge * 0.084, 0.168)
          slab(0, -0.003, width, 0.012, 0x29c3fb, finish - edge * 0.34, 0.11)
        }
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
