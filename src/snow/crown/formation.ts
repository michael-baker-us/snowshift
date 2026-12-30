import { columns, portals } from './basalt.ts'
import {
  attribute,
  positionWorld,
  interleavedGradientNoise,
  screenCoordinate,
  smoothstep,
} from 'three/tsl'
import type { forest } from '../scenery/forest.ts'
import { start } from './clock.ts'
import * as T from 'three/webgpu'
import { outcrop, type Point } from '../scenery/crags.ts'
import type { ArtStyle } from '../../shared/art.ts'
import {
  finish,
  spiral,
  windowArch,
  sweep,
  point,
  arches,
  high,
  ceiling,
  ground,
  lanes,
  type Arch,
} from './layout.ts'

function stoneBridge(a: Arch, snow: T.Material, style: ArtStyle) {
  const rock = outcrop(style, a.cross)
  const geometry = new T.BufferGeometry()
  const positions: number[] = [],
    lateral: number[] = [],
    depth: number[] = [],
    light: number[] = [],
    indices: number[] = []
  const steps = 36
  const n = steps + 1
  for (let j = 0; j <= 212; j++) {
    for (let k = 0; k < n; k++) {
      const [x, d] = point(a, j / 212, ((k / steps) * 2 - 1) * a.width)
      positions.push(x, high(a, x, d) + 0.096, -d)
      lateral.push(x)
      depth.push(0.065)
      light.push(-1)
      if (k && j) {
        const q = j * n + k
        indices.push(q - n - 1, q - n, q, q - n - 1, q, q - 1)
      }
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  for (const [key, values] of Object.entries({
    lateral,
    powder: depth,
    ao: light,
    ice: light.map(() => 0),
  }))
    geometry.setAttribute(key, new T.Float32BufferAttribute(values, 1))
  geometry.computeVertexNormals()
  const roof = new T.Mesh(geometry, snow)
  roof.receiveShadow = true
  roof.castShadow = true
  for (const side of [-1, 1]) {
    let prev: Point[] = []
    for (let j = 0; j <= 168; j++) {
      const [x, d] = point(a, j / 168, side * a.width)
      const top = high(a, x, d)
      const floor = ceiling(a, x, d)
      const cap = 0.45 + 0.34 * Math.sin(0.63 * d) + 0.19 * Math.cos(1.26 * d)
      const face = (v: number, y: number): Point =>
        a === spiral ? [x, y, d - v * side] : [x + v * side, y, d]
      const points = [
        face(0, top + 0.096),
        face(0.46, top - 0.14),
        face(0.32, top - 0.54 - cap),
        face(0, top - 0.74 - cap),
        face(rock.rand() * 1.45 + 0.35, top - 1.65 - cap),
        face(rock.rand() * 1.7 + 0.64, top * 0.38 + floor * 0.62),
        face(0, floor),
      ]
      if (prev.length)
        for (let i = 0; i < points.length - 1; i++) {
          rock.quad(
            prev[i],
            points[i],
            points[i + 1],
            prev[i + 1],
            i < 2
              ? 3
              : i === 2
                ? 2
                : i === 5
                  ? a === windowArch || x > 11
                    ? 4
                    : 1
                  : j % 8 < 2
                    ? 1
                    : 0,
            i < 3 ? 1.12 : 1,
          )
        }
      prev = points
    }
  }
  for (let d = 0; d < 168; d++) {
    const under = (d: number, u: number): Point => {
      const [x, z] = point(a, d / 168, u)
      return [x, ceiling(a, x, z), z]
    }
    for (let u = -a.width; u < a.width; u += 2) {
      rock.quad(
        under(d, u),
        under(d, u + 2),
        under(d + 1, u + 2),
        under(d + 1, u),
        u < -5 ? 4 : 1,
        0.78,
      )
    }
  }
  const body = rock.mesh()
  body.castShadow = true
  return { roof, body }
}

export function crownGeometry(
  scene: T.Scene,
  { ground: snow, rider, eye }: ReturnType<typeof forest>,
  style: ArtStyle,
) {
  // Cut a soft aperture in rock only on the segment from rider to lens.
  // The other side of the arch and the snow below stay in the depth pass.
  const line = eye.sub(rider)
  const delta = positionWorld.sub(rider)
  const t = delta.dot(line).div(line.dot(line).max(0.1)).clamp()
  const distance = delta.sub(line.mul(t)).length()
  const radius = line.length().mul(0.26).max(1.6)
  const coverage = smoothstep(radius.mul(0.62), radius, distance).max(
    smoothstep(0.01, 0.11, t).oneMinus(),
  )
  const grain = interleavedGradientNoise(screenCoordinate)
  const mask = coverage.greaterThanEqual(grain)
  const overpass = attribute('ao', 'float').lessThan(0).and(delta.y.greaterThan(0.76))
  snow.maskNode = (snow.maskNode as T.Node<'bool'>).and(mask.or(overpass.not()))
  const spans: { objects: T.Mesh[]; from: number; to: number }[] = []
  for (const a of arches) {
    const { roof, body } = stoneBridge(a, snow, style)
    body.material.maskNode = mask
    scene.add(roof, body)
    spans.push({ objects: [roof, body], from: a.cross - 85, to: a.cross + 85 })
  }
  const { tri, quad, mesh, rand } = outcrop(style, 329)
  const groups = new Map<number, ReturnType<typeof outcrop>>()
  for (const shape of columns) {
    const i = Math.floor(shape[2] / 220)
    if (!groups.has(i)) groups.set(i, outcrop(style, i + 981))
    groups.get(i)!.spire(...shape)
  }
  for (const [i, group] of groups) {
    const part = group.mesh()
    part.material.maskNode = mask.and(smoothstep(230, 282, delta.length()).lessThanEqual(grain))
    scene.add(part)
    spans.push({ objects: [part], from: i * 220 - 40, to: i * 220 + 260 })
  }
  function flag(x: number, d: number, y: number) {
    const pt = (dx: number, dy: number): Point => [x + dx, y + dy, -0.2 * dx + d]
    quad(pt(-0.05, 0), pt(0.05, 0), pt(0.05, 2.55), pt(-0.05, 2.55), 7)
    tri(pt(0, 2.5), pt(1.25, 2.26), pt(0, 1.84), 6, 1.8)
    tri(pt(0, 2.1), pt(1.25, 1.74), pt(0, 1.84), 6, 1.8)
  }
  for (let d = 30; d < 410; d += 21) {
    const [top, mid, low] = lanes(d)
    flag(mid + 4, d, ground(mid + 4, d))
    if (d > 90 && d < 377) {
      flag(low + 7, d, ground(low + 7, d))
      const x = top + 12
      flag(x, d, d >= 136 && d <= 304 ? high(arches[0], x, d) : ground(x, d))
    }
  }
  function portal(x: number, d: number, width: number, h: number) {
    const y = ground(x, d)
    // A pierced tor with a thick, snow-capped crown.
    let prev: Point[] = []
    for (let i = -20; i <= 20; i++) {
      const u = i / 20
      const b = x + width * u
      const roof =
        y + h - 11 + rand() * 1.15 - 5 * u * u + 3.4 * Math.cos(5 * u) + 2.6 * Math.sin(7 * u)
      const hole = y + (h - 25) * Math.sqrt(1 - u * u) + Math.sin(i * 0.9)
      const next: Point[] = [
        [b, hole, d - 5],
        [b, roof - 2, d - 7],
        [b, roof, d - 7],
        [b, roof, d + 7],
        [b, roof - 3, d + 7],
        [b, hole, d + 5],
      ]
      if (prev.length)
        for (let j = 0; j < 6; j++) {
          const k = (j + 1) % 6
          quad(prev[j], next[j], next[k], prev[k], j === 0 ? 0 : j === 5 ? 1 : 3)
        }
      prev = next
    }
  }
  for (const [x, d, width, h] of portals) portal(x, d, width, h)
  for (let d = 464; d < 980; d += 17) {
    const [top, mid, low] = lanes(d)
    const x = top - 10
    if (Math.abs(mid - top) > 15)
      flag(x, d, d >= 728 && d <= 896 ? high(windowArch, x, d) : ground(x, d))
    if (d < 735 || d > 900) flag(mid + 7, d, ground(mid + 7, d))
    if (d < 915) flag(low - 8, d, ground(low - 8, d))
  }
  for (let i = 0; i < 9; i++) {
    const d = 1010 + i * 12
    flag(-52, d, ground(-52, d))
  }
  for (let x = -54; x <= 57; x += 14) flag(x, sweep(x) + 12, high(spiral, x, sweep(x) + 12))
  for (let i = 0; i < 24; i++) {
    const t = i * 0.2
    const x = 60 + 72 * Math.sin(t),
      d = 1160 + 72 * Math.cos(t)
    flag(x, d, ground(x, d))
  }
  for (let d = 1230; d < finish; d += 28) {
    flag(-12, d, ground(-12, d))
  }
  for (const d of [start, finish]) {
    const y = ground(0, d)
    for (const x of [-11, 11]) {
      quad(
        [x - 0.12, y - 1, d],
        [x + 0.12, y - 1, d],
        [x + 0.12, y + 6, d],
        [x - 0.12, y + 6, d],
        7,
      )
    }
    if (d === finish) {
      for (let i = 0; i < 32; i++)
        for (let j = 0; j < 2; j++) {
          const x = -11 + (i * 22) / 32,
            h = y + 6 - 0.7 * j
          quad(
            [x, h, d],
            [x + 0.69, h, d],
            [x + 0.69, h - 0.7, d],
            [x, h - 0.7, d],
            (i + j) % 2 ? 3 : 7,
          )
        }
    } else
      for (const x of [-11, 11]) {
        const post = (u: number, v: number): Point => [x - Math.sign(x) * u, y + v, d + 0.07 * u]
        quad(post(0, 1), post(1.36, 1.32), post(1.36, 6), post(0, 6), 6, 2.2)
        for (const v of [3, 4]) {
          const f = (u: number, h: number): Point => [post(u, h)[0], y + h, d - 0.03]
          quad(f(0, v), f(0.68, v + 0.42), f(0.68, v + 0.8), f(0, v + 0.38), 3)
          quad(f(0.68, v + 0.42), f(1.36, v), f(1.36, v + 0.38), f(0.68, v + 0.8), 3)
        }
      }
  }
  const land = mesh()
  land.material.maskNode = mask.and(smoothstep(216, 288, delta.length()).lessThanEqual(grain))
  scene.add(land)
  return (d: number) => {
    for (const span of spans)
      for (const part of span.objects) part.visible = d >= span.from - 310 && d <= span.to + 205
  }
}
