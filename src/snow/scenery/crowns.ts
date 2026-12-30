import { polyPine } from './polyPine.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { artTree } from './artTrees.ts'
import * as T from 'three/webgpu'
import { random } from '../../shared/math.ts'

// Intersecting, curved foliage shells around the axis of each tree. All three
// silhouettes share one atlas. Secondary shells taper to avoid a dense crown.
export function crown(column: number, near: boolean, style: ArtStyle) {
  if (style === 'poly') return polyPine(true, column)
  if (style !== 'original') return artTree(column, true, style === 'miniature', near)
  const verts = [],
    tex = [],
    coverage = [],
    indices = []
  // Keep the primary silhouette identical when switching detail levels.
  const layers = 12
  for (const angle of near ? [0, 0.595, -0.608] : [0]) {
    const base = verts.length / 3
    for (let j = 0; j <= layers; j++) {
      for (let i = 0; i <= 8; i++) {
        const u = i / 8,
          v = j / layers
        const x = (u - 0.5) * 5.56 * (angle ? 0.61 : 1)
        const z =
          Math.sin(v * 19 + column) * 0.11 * (1 - v) +
          Math.abs(x) * (0.15 + Math.cos(v * 15) * 0.08)
        const forward = angle === 0 ? 0.17 * (1 - v) : -0.065
        verts.push(
          x * Math.cos(angle) + z * Math.sin(angle),
          v * 11 - 0.21,
          z * Math.cos(angle) - x * Math.sin(angle) + forward,
        )
        tex.push(((angle ? (column + 1) % 3 : column) + 0.008 + 0.984 * u) / 3, v)
        coverage.push(1, angle ? 0.5 : 0)
        const k = base + j * 9 + i
        if (i && j) indices.push(k - 10, k - 9, k, k - 10, k, k - 1)
      }
    }
  }
  // Irregular whorls of sagging boughs surround a narrower crown. Each
  // branch curves across its width, with the tips hanging under snow load.
  if (near) {
    const rand = random(711 + 41 * column)
    const addBough = (
      a: number,
      h: number,
      reach: number,
      cell: number,
      start: number,
      rake: number,
      spread: number,
      offset: number,
    ) => {
      const base = verts.length / 3
      const v = 0.177 + rand() * 0.27
      const sign = rand() > 0.5 ? 1 : -1
      const ca = Math.cos(a),
        sa = Math.sin(a)
      const dip = 0.12 + rand() * 0.25
      const twist = (rand() - 0.5) * 0.64
      for (let i = 0; i <= 6; i++) {
        const u = i / 6
        const r = start + u * reach
        const taper = 0.1 + 0.9 * Math.sin((0.12 + 0.88 * u) * Math.PI) ** 0.63
        for (let j = 0; j <= 4; j++) {
          const w = j / 2 - 1
          const k = base + 5 * i + j
          const s = (rand() - 0.5) * 0.108
          const y =
            h -
            u * (dip + reach * rake) -
            u * u * 0.16 +
            taper * spread * (0.19 - 0.34 * w * w + 0.27 * w + s) +
            s * u
          const z = offset + taper * spread * (w * 0.41 + s) + twist * u * u
          verts.push(r * ca - z * sa, y, r * sa + z * ca)
          // Follow the droop in the photograph to keep snow above needles.
          tex.push((cell + 0.5 + sign * (0.043 + u * 0.425)) / 3, v + 0.062 * w - 0.071 * u)
          coverage.push(i === 6 || j === 0 || j === 4 ? 0 : 0.89 + rand() * 0.57, 1)
          if (i && j) indices.push(k - 6, k - 5, k, k - 6, k, k - 1)
        }
      }
    }
    for (let b = 0; b < 62; b++) {
      const a = b * 2.4 + rand() * 0.37
      const h = 1.47 + b * 0.14 + rand() * 0.27
      const reach = (2.84 - h * 0.239) * (0.72 + rand() * 0.38)
      const cell = (b + column) % 3
      const rake = 0.093 + 0.094 * rand()
      addBough(a, h, reach, cell, 0.04, rake, 0.44 + reach * 0.31, 0)
      // Secondary shoots hang below alternating lower limbs.
      if (h < 6 && b % 2 === 0) {
        addBough(
          a,
          h - 0.19,
          reach * 0.58,
          cell,
          reach * 0.36,
          rake + 0.136,
          0.51,
          rand() * 0.32 - 0.16,
        )
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('branch', new T.Float32BufferAttribute(coverage, 2))
  geo.setIndex(indices)
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  geo.computeVertexNormals()
  return geo
}
