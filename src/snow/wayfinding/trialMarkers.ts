import * as T from 'three/webgpu'
import { cos, normalFlat, attribute, mix, positionLocal, sin, texture, uv, vec3 } from 'three/tsl'
import { markerWeather } from './markerWeather.ts'
import type { Relief } from '../scenery/crags.ts'
import { pigment } from '../scenery/pigment.ts'
import { ground } from '../crown/layout.ts'
import { raceHeight } from '../prism/route.ts'
import { routeKeys as lanes } from './routeKeys.ts'
import {
  banner,
  blade,
  blank,
  fork,
  ink,
  number,
  prints,
  sail,
  size,
  turn,
  white,
  type Rect,
} from './prints.ts'
import { gateRadius, trialPlan, type Mark, type TrialId } from './trialPlan.ts'

const section = 128
const segments = new Map<TrialId, T.BufferGeometry[]>()
const dark = new T.Color(ink)
const snow = new T.Color(white)
const wood = new T.Color('#735440')
const silver = new T.Color('#8aa8b8')
const paper = new T.Color(1, 1, 1)

// All poles, pads, panels and textiles in one indexed buffer per stretch.
// Keep the print UVs upright even on the opposite shoulder of the trail.
function build(id: TrialId, marks: Mark[]) {
  const positions: number[] = [],
    colors: number[] = [],
    coords: number[] = [],
    flex: number[] = [],
    indices: number[] = []
  const floor = id === 'prism' ? raceHeight : ground
  const sides = 8
  let phase = 0,
    stiffness = 0
  function vertex(
    x: number,
    y: number,
    d: number,
    tint: T.Color,
    rect = blank,
    u = 0.5,
    v = 0.5,
    length = 0,
    flutter = 0,
    height = 0,
  ) {
    positions.push(x, y, -d)
    colors.push(tint.r, tint.g, tint.b)
    coords.push(
      (rect[0] + 3 + u * (rect[2] - 6)) / size,
      1 - (rect[1] + 3 + v * (rect[3] - 6)) / size,
    )
    flex.push(length, flutter, phase, Math.max(0, height) ** 2 * stiffness)
  }
  function quad(i: number, n: number) {
    indices.push(i, i + 1, i + n, i + n, i + 1, i + n + 1)
  }
  // Profiled shafts with rubber feet below the powder and reflective
  // collars. Duplicate the band boundaries so the tape keeps sharp edges.
  function shaft(x: number, y: number, d: number, bands: [number, number, T.Color][]) {
    for (let i = 1; i < bands.length; i++) {
      const [a, r0] = bands[i - 1]
      const [b, r1, tint] = bands[i]
      const base = positions.length / 3
      for (const [h, r] of [
        [a, r0],
        [b, r1],
      ]) {
        for (let j = 0; j <= sides; j++) {
          const theta = (j * Math.PI * 2) / sides
          vertex(
            x + r * Math.sin(theta),
            y + h,
            d - r * Math.cos(theta),
            tint,
            blank,
            0.5,
            0.5,
            0,
            0,
            h,
          )
        }
      }
      for (let j = 0; j < sides; j++) quad(base + j, sides + 1)
    }
  }
  // Local u increases to the rider's right. Curvature and ripples vanish
  // at each clamped edge. The vertex shader adds the wind to these folds.
  function fabric(
    m: Mark,
    rect: Rect,
    left: number,
    bottom: number,
    w: number,
    h: number,
    form: 'board' | 'bib' | 'banner',
  ) {
    const rigid = form === 'board'
    const large = form === 'banner'
    const cols = large ? 48 : rigid ? 1 : 10
    const rows = rigid ? 1 : 7
    const c = Math.cos(m.heading),
      s = Math.sin(m.heading)
    if (rigid) {
      // A dark return edge and a cap of snow. The solid back also keeps
      // lettering from appearing mirrored to a rider on the next trail.
      function face(tint: T.Color, ...corners: number[][]) {
        const i = positions.length / 3
        for (const [u, v, z] of corners) {
          const dx = left + w * u
          vertex(m.x + c * dx + s * z, m.y + bottom + h * v, m.d - s * dx + c * z, tint)
        }
        quad(i, 2)
      }
      const z = 0.09
      face(dark, [0, 0, z], [1, 0, z], [0, 1, z], [1, 1, z])
      for (const u of [0, 1]) face(dark, [u, 0, 0], [u, 0, z], [u, 1, 0], [u, 1, z])
      face(dark, [0, 0, 0], [0, 0, z], [1, 0, 0], [1, 0, z])
      face(snow, [0, 1, 0], [1, 1, 0], [0, 1.056, z / 2], [1, 1.056, z / 2])
      face(snow, [0, 1.056, z / 2], [1, 1.056, z / 2], [0, 1, z], [1, 1, z])
    }
    const base = positions.length / 3
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          v = j / rows
        const loose = m.side < 0 ? 1 - u : u
        const weight = rigid ? 0 : large ? Math.sin(u * Math.PI) : loose * (0.12 + v * 0.88)
        const dx = left + w * u
        const curve =
          weight *
          (large ? 0.24 + 0.052 * Math.sin(37 * u + v * 2) : 0.32 + Math.sin(9 * u + 3 * v) * 0.088)
        const drop = weight * (large ? 0.47 + 0.044 * v * Math.cos(25 * u) : 0.19)
        const height = bottom + (1 - v) * h - drop
        vertex(
          m.x + c * dx + s * curve,
          m.y + height,
          m.d - s * dx + c * curve,
          paper,
          rect,
          u,
          v,
          0,
          weight * (large ? 0.081 : 0.145),
          height,
        )
        if (i && j) quad(base + (j - 1) * (cols + 1) + i - 1, cols + 1)
      }
  }
  // A narrow sleeve carries the load at the pole. Shape the tail in the
  // pattern, so its notch and the bias-cut hem survive every wind angle.
  function pennant(m: Mark, rect: Rect, top: number, w: number, h: number) {
    const base = positions.length / 3,
      cols = 14,
      rows = 8
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          v = j / rows
        const notch = 1 - 2 * Math.abs(v - 0.5)
        const length = u * w * (1 - 0.27 * notch * u ** 3)
        const y = top - h * (0.5 + (v - 0.5) * (1 - u * 0.36))
        // At rest the fly points down the course. Swing the same material
        // coordinates about the sleeve so the stitching travels with it.
        vertex(m.x, m.y + y, m.d + length, paper, rect, u, v, length, u * 0.085, y)
        if (i && j) quad(base + (j - 1) * (cols + 1) + i - 1, cols + 1)
      }
  }

  function brush({ x, y, d }: Mark, tint: T.Color) {
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4 + d
      const r = 0.19 * Math.sqrt((i + 1) / 18)
      const h = 0.68 - r * 1.15 + 0.09 * Math.sin(a * 3)
      const base = positions.length / 3
      for (let t = 0; t <= 1; t += 0.5) {
        for (const edge of [-1, 1]) {
          const u = edge * 0.026 * (1 - 0.72 * t),
            bend = r * t * t
          vertex(
            x + bend * Math.sin(a) + u * Math.cos(a),
            y - 0.21 + h * t,
            d + bend * Math.cos(a) - u * Math.sin(a),
            i % 4 === 0 ? snow : tint,
            blank,
            0.5,
            0.5,
            0,
            0.016 * t,
            t * 0.7,
          )
        }
      }
      quad(base, 2)
      quad(base + 2, 2)
    }
  }

  for (const m of marks) {
    const { x, y, d, kind, lane, side, index } = m
    const color = new T.Color(lanes[lane].dye)
    stiffness = 0
    phase = (0.3 + Math.abs(Math.sin(d * 0.37 + x)) * 5.7) * (side || 1)
    if (kind === 'gate') {
      const accent = new T.Color(id === 'prism' ? '#548696' : '#bf9048')
      const h = 7.0
      for (const edge of [-1, 1]) {
        const u = edge * gateRadius,
          base = floor(u, d)
        const top = y + h - base
        shaft(u, base, d, [
          [-0.8, 0.31, dark],
          [0.28, 0.31, dark],
          [0.34, 0.31, accent],
          [0.4, 0.31, dark],
          [1.44, 0.31, accent],
          [1.51, 0.31, snow],
          [1.59, 0.31, dark],
          [1.66, 0.11, dark],
          [top - 1.46, 0.095, wood],
          [top - 1.41, 0.13, silver],
          [top - 1.28, 0.11, dark],
          [top, 0.095, wood],
          [top + 0.08, 0.12, silver],
          [top + 0.17, 0.12, snow],
          [top + 0.21, 0, snow],
        ])
      }
      fabric(m, banner(index), -gateRadius, h - 1.46, gateRadius * 2, 1.41, 'banner')
      continue
    }
    if (kind === 'landing') {
      stiffness = 0.19
      brush(m, color)
      continue
    }
    const h = { lip: 3.31, fork: 3.03, approach: 2.43, bend: 2.14, wand: 1.72, blade: 2.32 }[kind]
    if (kind === 'fork') {
      shaft(x, y, d, [
        [-0.6, 0.105, wood],
        [0.35, 0.105, wood],
        [0.44, 0.11, silver],
        [h, 0.085, wood],
        [h + 0.04, 0, snow],
      ])
      const face = { ...m, x: x - Math.sin(m.heading) * 0.11, d: d - Math.cos(m.heading) * 0.11 }
      fabric(face, fork(lane), -1.89, h - 1.12, 3.78, 1.02, 'board')
      continue
    }
    stiffness = kind === 'bend' ? 0.009 : 0.018
    const r = kind === 'wand' ? 0.033 : 0.039
    const stripe = kind === 'wand' && side > 0 ? 0.59 : 0.34
    shaft(x, y, d, [
      [-0.56, r * 1.45, dark],
      [0.19, r * 1.45, dark],
      [0.24, r, silver],
      [h - 1.22, r, wood],
      [h - 0.92, r, wood],
      [h - stripe - 0.14, r, wood],
      [h - stripe - 0.075, r * 1.14, snow],
      [h - 0.08, r * 1.09, color],
      [h - 0.018, r * 1.1, dark],
      [h + 0.01, 0, silver],
    ])
    if (kind === 'wand') continue
    if (kind === 'blade' || kind === 'lip') {
      const jump = kind === 'lip'
      pennant(m, jump ? sail : blade(lane), h - 0.12, jump ? 1.65 : 1.09, jump ? 0.82 : 0.57)
      if (jump) pennant(m, blank, h - 1.07, 1.03, 0.13)
      continue
    }
    // Short, pulley-free sleeves. Only the upper tape is tensioned.
    const width = kind === 'bend' ? 1.32 : 1.07
    const height = kind === 'bend' ? 0.82 : 0.78
    fabric(
      m,
      kind === 'bend' ? turn(-side) : number(index),
      side < 0 ? -width : 0,
      h - height - 0.12,
      width,
      height,
      'bib',
    )
  }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('tint', new T.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  geometry.setAttribute('flex', new T.Float32BufferAttribute(flex, 4))
  geometry.computeVertexNormals()
  return geometry
}

export function trialBuffers(id: TrialId) {
  let shapes = segments.get(id)
  if (!shapes) {
    const marks = trialPlan(id)
    const groups: Mark[][] = []
    for (const m of marks) (groups[Math.floor(m.d / section)] ??= []).push(m)
    shapes = groups.map((group) => build(id, group))
    segments.set(id, shapes)
  }
  return shapes
}

export function trialMarkers(scene: T.Scene, id: TrialId, { style, air, detail }: Relief) {
  const mat = new T.MeshLambertNodeMaterial({ side: T.DoubleSide, flatShading: style === 'poly' })
  const { gust, update } = markerWeather(mat, air, 213, 270)
  // Bend the shaft about its buried foot. The fly hangs in calm air,
  // lifts into the gust, then carries a smaller wave out to the tip.
  const motion = attribute('flex', 'vec4')
  const length = motion.x,
    phase = motion.z
  const strength = gust.abs()
  const time = air.clock
  const surge = sin(time.mul(1.86).add(phase)).mul(0.14).add(0.87)
  const wind = gust.mul(surge)
  const yaw = wind.mul(1.37).add(phase.sign().mul(strength.oneMinus()).mul(0.98))
  const lift = wind.abs().mul(-0.78).add(0.94)
  const reach = length.mul(cos(lift))
  // Banners and bibs span the course. Pennants ripple away from
  // the mast regardless of the direction in which the fly is blown.
  const across = positionLocal.x.mul(2.45).add(positionLocal.z.mul(0.75))
  const path = length.greaterThan(0).select(length.mul(-6.4), across)
  const travel = path.add(phase).add(positionLocal.y.mul(2.1))
  const wave = sin(travel.add(time.mul(8.1))).add(
    sin(travel.mul(1.76).add(time.mul(12.6))).mul(0.43),
  )
  const flutter = motion.y.mul(strength).mul(wave)
  const bow = motion.w.mul(wind)
  mat.positionNode = positionLocal.add(
    vec3(
      reach
        .mul(sin(yaw))
        .add(bow)
        .add(flutter.mul(cos(yaw))),
      length.mul(sin(lift)).negate().add(flutter.mul(0.36)),
      length
        .sub(reach.mul(cos(yaw)))
        .add(flutter.mul(sin(yaw)))
        .add(flutter.mul(0.56)),
    ),
  )
  // Face normals follow the displaced folds in both the sun and shadow passes.
  mat.normalNode = normalFlat
  const color = texture(prints(id), uv()).rgb.mul(attribute('tint', 'vec3'))
  const nap = texture(detail, uv().mul(16)).r.mul(0.24).add(0.86)
  mat.colorNode = pigment(style, detail, color).mul(nap)
  mat.emissiveNode = color.mul(mix(0.085, 0.34, air.night).add(air.hazeAmount.mul(0.11)))
  const objects = trialBuffers(id).map((shape) => {
    const mesh = new T.Mesh(shape, mat)
    mesh.receiveShadow = mesh.castShadow = true
    scene.add(mesh)
    return mesh
  })
  return (d: number, x: number) => {
    update(x, d)
    // Allow the reverse view around the spiral. Other sections face downhill.
    const behind = id === 'crown' && d > 1050 && d < 1280 ? 260 : 82
    objects.forEach(
      (mesh, i) => (mesh.visible = (i + 1) * section > d - behind && i * section < d + 276),
    )
  }
}
