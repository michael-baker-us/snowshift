import * as T from 'three/webgpu'
import { attribute, mix, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import type { ArtStyle } from '../../shared/art.ts'
import type { Maps } from '../rendering/renderTypes.ts'
import type { Air } from '../atmosphere/weather.ts'
import { pigment } from './pigment.ts'

export type Point = [number, number, number]
export type Relief = { style: ArtStyle; detail: T.Texture; maps: Maps | null; air: Air }
export const Surface = {
  Basalt: 0,
  Slate: 1,
  Rime: 2,
  Snow: 3,
  Ice: 4,
  Frost: 5,
  Flag: 6,
  Post: 7,
  Gold: 8,
} as const
export type Surface = (typeof Surface)[keyof typeof Surface]
const palette = [
  '#3c4053',
  '#737788',
  '#a3bdcf',
  '#eff9ff',
  '#29aec6',
  '#a1edf4',
  '#ff6822',
  '#1d2740',
  '#ffbf00',
].map((c) => new T.Color(c))

// The shared rock shader follows the same material choices as the scattered
// boulders. World coordinates carry strata across joints and around corners.
function material({ style, detail, maps, air }: Relief) {
  const mat = new T.MeshLambertNodeMaterial({ side: T.DoubleSide, flatShading: style === 'poly' })
  const dye = attribute('tint', 'vec3')
  const turquoise = dye.g.sub(dye.r).max(0)
  const signal = dye.r.sub(dye.b).max(0)
  const p = positionWorld
  const uv = vec2(p.x.add(p.z.mul(0.79)), p.y.add(p.x.mul(0.21)).sub(p.z.mul(0.12)))
  let color = pigment(style, detail, dye)
  if (maps) {
    // Broken strata and much finer grains use oblique projections with
    // different axes so no one view sees continuous tiled stone.
    const seam = texture(detail, uv.mul(vec2(0.026, 0.091))).r
    const rock = texture(maps.rock, uv.mul(vec2(0.066, 0.12)).add(seam.mul(0.062))).rgb
    const grit = texture(maps.rock, vec2(p.z.sub(p.x), p.y).mul(0.34)).g
    const value = rock.mul(3.7).add(grit.mul(1.4)).add(0.31)
    const cap = smoothstep(0.23, 0.82, dye.r)
    color = dye.mul(mix(value, vec3(seam.mul(0.23).add(0.88)), cap))
  } else if (style === 'painterly') {
    const wash = texture(detail, uv.mul(vec2(0.029, 0.23))).g
    color = color.mul(mix(vec3(0.59, 0.69, 1.26), vec3(1.52, 0.98, 1.09), wash))
  }
  mat.colorNode = color
  mat.emissiveNode = vec3(0.012, 0.32, 0.43)
    .mul(turquoise)
    .mul(air.diffuse)
    .add(vec3(0.39, 0.056, 0.004).mul(signal))
  mat.receivedShadowNode = air.shadowFade
  return mat
}

// Indexed strips retain continuous normals around the rim. Only Poly
// requests flat shading. Coordinates are x, elevation and downhill metres.
export function outcrop(look: Relief) {
  const points: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  function vertex([x, y, d]: Point, index: Surface, light = 1) {
    const dye = palette[index]
    const i = points.length / 3
    points.push(x, y, -d)
    colors.push(dye.r * light, dye.g * light, dye.b * light)
    return i
  }
  function strip(closed = false) {
    let previous: number[] | undefined
    return (row: number[]) => {
      if (previous)
        for (let j = closed ? 0 : 1; j < row.length; j++) {
          const k = (j + row.length - 1) % row.length
          indices.push(previous[k], previous[j], row[j], previous[k], row[j], row[k])
        }
      previous = row
    }
  }
  function tri(a: Point, b: Point, c: Point, i: Surface, v = 1) {
    indices.push(vertex(a, i, v), vertex(b, i, v), vertex(c, i, v))
  }
  function quad(a: Point, b: Point, c: Point, d: Point, i: Surface, v = 1) {
    const l = vertex(a, i, v),
      r = vertex(c, i, v)
    indices.push(l, vertex(b, i, v), r, l, r, vertex(d, i, v))
  }
  function mesh() {
    const geo = new T.BufferGeometry()
    geo.setIndex(indices)
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('tint', new T.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const part = new T.Mesh(geo, material(look))
    part.receiveShadow = true
    return part
  }
  return { strip, vertex, tri, quad, mesh }
}
