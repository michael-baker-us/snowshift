import { attribute, positionWorld, smoothstep, sin, vec3, mix } from 'three/tsl'
import * as T from 'three/webgpu'
import { random } from '../../shared/math.ts'
import type { ArtStyle } from '../../shared/art.ts'

export type Point = [number, number, number]
// Build in trail coordinates (x, elevation, downhill metres). Each band is
// one draw and each triangular face has its own cleavage and lit normal.
export function outcrop(style: ArtStyle, seed: number) {
  const rand = random(seed)
  const points: number[] = [],
    colors: number[] = []
  const palette = [
    '#354060',
    '#627394',
    '#95b0d0',
    '#e6f5ff',
    '#31bdd5',
    '#96f5ff',
    '#ff6428',
    '#172640',
  ].map((hex) => new T.Color(hex))
  if (style === 'miniature') palette[0].set('#666281')
  if (style === 'painterly') palette[1].set('#6771ac')
  if (style === 'pixel') palette[0].set('#343964')
  const tri = (a: Point, b: Point, c: Point, index: number, light = 1) => {
    const tint = palette[index]
    const v = light * (0.78 + rand() * 0.4)
    for (const p of [a, b, c]) {
      points.push(p[0], p[1], -p[2])
      colors.push(tint.r * v, tint.g * v, tint.b * v)
    }
  }
  const quad = (a: Point, b: Point, c: Point, d: Point, index: number, light = 1) => {
    tri(a, b, c, index, light)
    tri(a, c, d, index, light)
  }
  function spire(x: number, y: number, d: number, r: number, h: number, lean: number, ice = false) {
    const n = style === 'poly' ? 6 : 9
    const off = rand()
    const ring = Array.from({ length: n }, (_, i) => {
      const a = off + (i * 2 * Math.PI) / n
      return [Math.cos(a) * (0.78 + rand() * 0.27), Math.sin(a), rand() - 0.5]
    })
    let prev: Point[] = []
    const toe = ice ? 1.08 : 1.38
    for (const [t, w, k] of [
      [0, toe, 0],
      [0.42, 1.08, 0],
      [0.68, 0.93, 0],
      [0.91, 0.67, 1],
      [0.958, 0.66, 2],
      [0.973, 0.73, 3],
      [1, 0.49, 3],
    ]) {
      const next = ring.map(([u, v, z], i): Point => {
        const facet = t < 0.92 ? Math.sin(i * 23 + 13 * t) * 0.13 : 0
        const rime = ice || style === 'miniature' ? 0.54 : 1
        return [
          x + lean * t + r * u * (w + facet),
          y + h * t + Math.min(0.24 * h, 1.58 * r) * z * t * rime,
          d + r * v * (w + facet),
        ]
      })
      if (prev.length)
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n
          quad(
            prev[i],
            next[i],
            next[j],
            prev[j],
            k === 3 ? 3 : ice ? (i % 3 === 1 ? 5 : 4) : k === 2 ? 2 : i % 4 === 0 ? 1 : k,
            0.7 + 0.46 * t,
          )
          if (t === 1) tri(next[i], [x + lean, y + h * 1.047, d], next[j], 3)
        }
      prev = next
    }
  }
  function mesh() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const rock = new T.Mesh(
      geo,
      new T.MeshLambertNodeMaterial({ side: T.DoubleSide, vertexColors: true }),
    )
    const dye = attribute('color', 'vec3')
    const blueIce = dye.g.sub(dye.r).max(0)
    const signal = dye.r.sub(dye.b).max(0)
    rock.material.emissiveNode = vec3(0.009, 0.145, 0.19)
      .mul(blueIce)
      .add(vec3(0.41, 0.047, 0.003).mul(signal))
    if (style === 'original' || style === 'painterly') {
      // Interrupted slate strata and vertical seams only on dark faces.
      const p = positionWorld
      const stratum = p.y
        .add(p.x.mul(0.26))
        .sub(p.z.mul(0.16))
        .add(sin(p.x.mul(0.63)))
      const joint = sin(p.x.add(p.z.mul(0.8)).mul(5.6).add(p.y.mul(0.76)))
      const vein = sin(stratum.mul(3.6).add(joint.mul(0.62)))
      const crystal = smoothstep(0.83, 0.99, vein).mul(0.29).add(joint.mul(0.072)).add(0.9)
      rock.material.colorNode = mix(vec3(crystal), vec3(1), smoothstep(0.16, 0.56, dye.g))
    }
    rock.receiveShadow = true
    return rock
  }
  return { tri, quad, spire, mesh, rand }
}
