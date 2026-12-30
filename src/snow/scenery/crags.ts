import { strata } from './strata.ts'
import * as T from 'three/webgpu'
import { attribute, mix, smoothstep, vec3 } from 'three/tsl'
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
  '#6196aa',
  '#b3d7e0',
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
  const { band, value, stone } = strata(style, detail, maps?.rock)
  const cap = smoothstep(0.24, 0.81, dye.r)
  // Preserve ice, snow and flag colors. Tint only the exposed stone.
  const relief = smoothstep(0.043, 0.21, turquoise).max(signal.mul(3).clamp()).max(cap).oneMinus()
  const color = pigment(style, detail, dye).mul(mix(value, vec3(band.mul(0.23).add(0.88)), cap))
  mat.colorNode =
    style === 'original' ? color : mix(color, stone.mul(dye.r.mul(3.1).add(0.61)), relief)
  mat.emissiveNode = vec3(0.02, 0.11, 0.16)
    .mul(turquoise)
    .mul(air.diffuse)
    .add(vec3(0.39, 0.056, 0.004).mul(signal))
  if (style !== 'original')
    mat.emissiveNode = (mat.emissiveNode as T.Node<'vec3'>).add(
      stone.mul(air.diffuse).mul(relief).mul(dye.r.add(0.055)),
    )
  // Diffuse skylight catches snow trapped between the dark courses of stone.
  const rim = cap.mul(signal.mul(4).clamp().oneMinus())
  mat.emissiveNode = (mat.emissiveNode as T.Node<'vec3'>).add(
    dye.mul(rim).mul(air.diffuse).mul(0.12),
  )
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
  function strip() {
    let previous: number[] | undefined
    return (row: number[]) => {
      if (previous)
        for (let j = 1; j < row.length; j++) {
          const k = j - 1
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
