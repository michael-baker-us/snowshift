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
import { cragMaterial, outcrop, Surface, type Point, type Relief } from '../scenery/crags.ts'
import { jumps } from './jumps.ts'
import { lipWidth } from '../terrain/takeoffs.ts'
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
  traverse,
  type Arch,
} from './layout.ts'

type Shape = 'standard' | 'poly' | 'miniature'

function stoneBridge(a: Arch, shape: Shape) {
  const rock = outcrop()
  const geometry = new T.BufferGeometry()
  const positions: number[] = [],
    lateral: number[] = [],
    depth: number[] = [],
    light: number[] = [],
    indices: number[] = []
  const segments = shape === 'poly' ? 100 : 180
  const steps = 36
  const n = steps + 1
  for (let j = 0; j <= segments; j++) {
    for (let k = 0; k < n; k++) {
      const [x, d] = point(a, j / segments, ((k / steps) * 2 - 1) * a.width)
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
  // Share the rim samples with both the playable roof and the underside.
  // The snow overhang is shallow on exposed ribs and deep in the recesses.
  const { sin, cos, min } = Math
  function underside(x: number, d: number) {
    const y = ceiling(a, x, d)
    const seam = sin(x * 0.33 + d * 0.24 + cos(y * 0.73)) + 0.36 * sin(d + x + y)
    const frozen = a !== spiral && seam > (a === windowArch ? 0.56 : 1.04)
    return rock.vertex([x, y, d], frozen ? Surface.Ice : Surface.Slate, 0.57 + seam * 0.22)
  }
  for (const side of [-1, 1]) {
    const row = rock.strip()
    for (let j = 0; j <= segments; j++) {
      const [x, d] = point(a, j / segments, side * a.width)
      const top = high(a, x, d)
      const bottom = ceiling(a, x, d)
      const h = top - bottom
      const ripple = sin(0.33 * j + sin(0.135 * j) * 3)
      const ledge = 0.49 + 0.095 * sin(j * 0.097 + side) + 0.038 * ripple
      const cap = min(
        0.24 * h,
        (shape === 'miniature' ? 1.46 : 1) * (0.94 + 0.37 * ripple + 0.14 * cos(j)),
      )
      const r = 0.6 + 0.34 * ripple + 0.23 * cos(1.49 * j)
      const rib = (1 + sin(j * 0.19 + 0.86 * sin(j * 0.48))) * min(2.3, h * 0.087)
      const face = (v: number, y: number, tint: Surface, gain = 1) => {
        const pt: Point = a === spiral ? [x, y, d - v * side] : [x + v * side, y, d]
        return rock.vertex(pt, tint, gain)
      }
      const wet =
        a !== spiral && sin(x * 0.38 + d * 0.23) + 0.38 * ripple > (a === windowArch ? 0.1 : 0.84)
      const snowPocket = rib > 0.96 && ripple > -0.43
      const roll = shape === 'miniature' ? 1.7 : 1
      const shelf = min(1.9, h * 0.051) * roll
      row([
        face(0, top + 0.096, Surface.Snow),
        face(0.3 + cap * 0.32, top + 0.048, Surface.Snow),
        face(0.65 + r * 0.7 * roll, top - 0.28 * cap, Surface.Snow),
        face(0.58 + r * 0.68 * roll, top - 0.88 * cap, Surface.Rime),
        face(0.31 + r * 0.46, top - 1.12 * cap, Surface.Basalt, 0.52),
        face(0.36 + r + rib * 0.4, top - h * 0.31, Surface.Slate, 0.54 + r * 0.32),
        face(0.21 + r, top - h * ledge, Surface.Basalt, 0.87),
        face(
          0.44 + r + rib * 0.81 + shelf,
          top - h * ledge + min(0.062 * h, 0.42) * ripple,
          snowPocket ? Surface.Snow : Surface.Slate,
        ),
        face(
          0.53 + r + rib + shelf,
          top - h * (ledge + 0.045),
          snowPocket ? Surface.Rime : Surface.Slate,
        ),
        face(0.31 + r + rib + 0.32 * shelf, top - h * (ledge + 0.071), Surface.Basalt, 0.68),
        face(0.3 + r + rib * 0.95, top - h * 0.75, wet ? Surface.Ice : Surface.Slate, 0.65),
        face(
          0.45 * rib + 0.69 * r,
          top - h * (0.88 + 0.05 * ripple),
          wet ? Surface.Frost : Surface.Basalt,
          0.58 + r * 0.32,
        ),
        underside(x, d),
      ])
    }
  }
  const soffit = rock.strip()
  for (let j = 0; j <= segments; j++) {
    const row = []
    for (let u = -a.width; u <= a.width; u++) {
      const [x, z] = point(a, j / segments, u)
      row.push(underside(x, z))
    }
    soffit(row)
  }
  return { roof: geometry, body: rock.geometry(), from: a.cross - 85, to: a.cross + 85 }
}

// Poly changes subdivision and Miniature rolls over the snow lip. Other
// looks can use exactly the same buffers, including the playable roof.
const bridges = new Map<Shape, ReturnType<typeof stoneBridge>[]>()
let markers: T.BufferGeometry | undefined

export function crownGeometry(
  scene: T.Scene,
  { ground: snow, rider, eye }: Pick<ReturnType<typeof forest>, 'ground' | 'rider' | 'eye'>,
  look: Relief,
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
  const { style } = look
  const shape = style === 'poly' || style === 'miniature' ? style : 'standard'
  const shapes = bridges.get(shape) ?? arches.map((a) => stoneBridge(a, shape))
  bridges.set(shape, shapes)
  const material = cragMaterial(look)
  material.maskNode = mask
  const spans = shapes.map(({ roof, body, from, to }) => {
    const objects = [new T.Mesh(roof, snow), new T.Mesh(body, material)]
    for (const part of objects) part.receiveShadow = part.castShadow = true
    scene.add(...objects)
    return { objects, from, to }
  })
  const land = new T.Mesh((markers ??= buildMarkers()), cragMaterial(look))
  land.receiveShadow = true
  land.material.maskNode = mask.and(smoothstep(216, 288, delta.length()).lessThanEqual(grain))
  scene.add(land)
  return (d: number) => {
    for (const span of spans)
      for (const part of span.objects) part.visible = d >= span.from - 310 && d <= span.to + 205
  }
}

function buildMarkers() {
  const { tri, quad, geometry } = outcrop()
  function flag(x: number, d: number, y: number) {
    const pt = (dx: number, dy: number): Point => [x + dx, y + dy, -0.2 * dx + d]
    quad(pt(-0.05, 0), pt(0.05, 0), pt(0.05, 2.55), pt(-0.05, 2.55), 7)
    tri(pt(0, 2.5), pt(1.25, 2.26), pt(0, 1.84), 6, 1.8)
    tri(pt(0, 2.1), pt(1.25, 1.74), pt(0, 1.84), 6, 1.8)
  }
  for (let d = 30; d < 410; d += 21) {
    const [top, mid, low] = lanes(d)
    if (d > 206 && d < 258) flag(mid + 6, d, ground(mid + 6, d))
    if (d > 90 && d < 377) {
      flag(low + 7, d, ground(low + 7, d))
      const x = top + 12
      flag(x, d, d >= 136 && d <= 304 ? high(arches[0], x, d) : ground(x, d))
    }
  }
  for (let d = 464; d < 980; d += 17) {
    const [top, mid, low] = lanes(d)
    const x = top - 10
    if (Math.abs(mid - top) > 15)
      flag(x, d, d >= 728 && d <= 896 ? high(windowArch, x, d) : ground(x, d))
    if (d > 595 && d < 653) flag(mid + 7, d, ground(mid + 7, d))
    if (d < 744 || d > 867) flag(low + 6, d, ground(low + 6, d))
  }
  for (let d = 561; d <= 633; d += 19) {
    const x = traverse(d) - 6
    flag(x, d, ground(x, d))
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
    for (const side of [-1, 1]) {
      const x = lanes(d)[side < 0 ? 0 : 2] + side * 7
      flag(x, d, ground(x, d))
    }
  }
  for (const { lip, x, length } of jumps)
    for (const side of [-1, 1]) {
      for (const d of [lip - 24, lip - 11, lip, lip + length + 13]) {
        const u = x + side * (lipWidth + (d === lip ? 0 : 1))
        const h = ground(u, d)
        const p = (dx: number, dy: number): Point => [u + dx * side, h + dy, d + dx * 0.24]
        const y = d === lip ? 3.9 : 2.45
        quad(p(-0.06, -0.3), p(0.06, -0.3), p(0.06, y), p(-0.06, y), Surface.Post)
        for (let i = 0; i < 2; i++) {
          const v = y - 0.67 * i
          tri(p(0, v), p(1.64, v - 0.27), p(0, v - 0.57), Surface.Gold, 1.6)
        }
      }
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
  return geometry()
}
