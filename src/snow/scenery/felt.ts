import * as T from 'three/webgpu'
import { random } from '../../shared/math.ts'

// Offset the pole so the timing line meets the edge of the sleeve.
export const sleeveInset = 0.059
// Normalized heights on the sleeve, shared with the panel's transform.
export const bannerCenter = 0.486
export const bannerScale = 0.392
export const bannerHeight = 0.85

// Small tapered fibres interrupt the silhouette of the felt sleeves.
// Store them in the same mesh as the pole so the hinge bends both together.
export function feltPole() {
  const rand = random(166)
  const post = new T.CylinderGeometry(0.493, 0.502, 1, 16, 1)
  const points = Array.from(post.attributes.position.array)
  const normals = Array.from(post.attributes.normal.array)
  const coords = Array.from(post.attributes.uv.array)
  const indices = Array.from(post.index!.array)
  for (let i = 0; i < points.length / 3; i++) {
    if (normals[3 * i + 1] > 0.99) coords[2 * i + 1] = 1
  }
  // Loops of braid around the sleeve at the two sewn hems.
  const braid = new T.TorusGeometry(0.527, 0.126, 7, 19).rotateX(Math.PI / 2)
  const hem = bannerScale * bannerHeight * 0.466
  for (const h of [bannerCenter - hem, bannerCenter + hem]) {
    const { position, normal, uv } = braid.attributes
    const base = points.length / 3
    for (let i = 0; i < position.count; i++) {
      const y = h + position.getY(i) * 0.09
      points.push(position.getX(i), y - 0.5, position.getZ(i))
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      coords.push(uv.getX(i), y)
    }
    for (const index of braid.index!.array) indices.push(index + base)
  }
  for (let i = 0; i < 670; i++) {
    const side = i % 2 === 0 ? 1 : -1
    const angle = side * (0.48 - rand() ** 2 * 0.32) * Math.PI
    const x = Math.sin(angle),
      z = Math.cos(angle)
    const h = 0.052 + rand() * 0.948
    const w = rand() * 0.0021 + 0.00065
    const reach = 0.508 + 0.113 * rand() ** 2
    const base = points.length / 3
    points.push(
      0.489 * x,
      h - 0.5 - w,
      z * 0.489,
      x * reach,
      h - 0.5 + (rand() - 0.49) * 0.009,
      z * reach,
      0.49 * x,
      h - 0.5 + w,
      z * 0.49,
    )
    const u = angle / (Math.PI * 2) + 0.5
    for (let j = 0; j < 3; j++) {
      normals.push(x, 0, z)
      coords.push(u, h)
    }
    indices.push(base, base + (side > 0 ? 1 : 2), base + (side > 0 ? 2 : 1))
  }
  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  out.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  out.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  out.setIndex(indices)
  return out
}
