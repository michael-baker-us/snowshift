import { fjord } from './ranges.ts'
import * as T from 'three/webgpu'
import { attribute, cameraPosition, mix, sin, positionLocal, smoothstep, vec3 } from 'three/tsl'
import { random, unit } from '../../shared/math.ts'
import type { Air } from './weather.ts'
import type { Landscape } from './landscape.ts'

type Point = { angle: number; height: number }
type Range = Landscape['range']

// Each summit fans out into rock ribs. Keep deep saddles along the path of
// the sun so the three ridgelines remain readable from the chase camera.
function profile(angle: number, layer: number, range: Range) {
  const a = angle * (range === 'cinder' ? -1 : 1)
  const tooth = (center: number, rise: number, left: number, right: number) =>
    rise - Math.abs(a - center) * (a < center ? left : right)
  if (range === 'crown') {
    // Low islands behind a pierced headland, with detached stacks to port.
    const isles = -0.105 + 0.033 * Math.sin(18 * a + layer) + 0.035 * Math.cos(8 * a)
    if (layer) return isles - 0.061 * layer
    const island = 0.052 - 1.47 * Math.max(0, Math.abs(a - 0.206) - 0.112)
    return (
      Math.max(
        island,
        isles,
        tooth(-0.71, 0.104, 0.61, 0.84),
        tooth(-0.51, 0.027, 0.77, 1.75),
        tooth(-0.37, -0.047, 4, 4),
        tooth(-0.294, -0.009, 2.64, 4.13),
        tooth(-0.195, -0.089, 6, 4.5),
        tooth(0.121, 0.095, 2.2, 2.4),
        tooth(0.196, 0.135, 1.92, 1.3),
        tooth(0.262, 0.148, 2.78, 1.37),
        tooth(0.356, 0.078, 3.03, 1.35),
        tooth(0.715, 0.043, 1.04, 1.4),
      ) +
      0.007 * Math.cos(123 * a)
    )
  }
  if (range === 'prism') {
    if (layer > 0) {
      // Hanging ice shelves recede towards the V between the high peaks.
      // Offset the terrace breaks so their lips never form parallel bands.
      const rib = 0.043 * Math.cos(13 * a + 2.1 * layer) + 0.024 * Math.cos(37 * a - layer)
      const cut = 0.081 * (1 - unit(Math.abs(a + 0.015) * 5))
      return -0.021 - 0.076 * layer - cut + rib + 0.014 * Math.sin(83 * a)
    }
    const terrace =
      0.117 - 0.048 * Math.abs(a + 0.43) - 0.78 * Math.max(0, Math.abs(a + 0.452) - 0.12)
    const massif = Math.max(
      terrace,
      tooth(-0.28, 0.067, 1.2, 0.74),
      tooth(-0.126, -0.042, 1.4, 1.7),
      tooth(0.237, -0.03, 1.1, 1.84),
      tooth(0.454, 0.041, 0.89, 1.44),
      tooth(0.568, 0.113, 1.12, 1.84),
      tooth(0.725, 0.047, 0.89, 1.44),
    )
    return Math.max(massif, -0.13 + 0.048 * Math.cos(26 * a)) + 0.009 * Math.sin(185 * a)
  }
  const peak = range === 'cloudbreak' ? 0.125 : range === 'cinder' ? 0.172 : 0.078
  const crest = Math.max(
    tooth(0.151, peak, 0.91, 1.17),
    tooth(0.23, peak * 0.54, 1.28, 0.72),
    tooth(-0.276, 0.057, 0.84, 1.37),
    tooth(-0.032, -0.048, 0.67, 0.8),
    tooth(0.49, 0.115, 0.82, 0.68),
    tooth(-0.57, 0.085, 0.92, 0.69),
  )
  const phase = layer * 1.93
  const distant =
    0.026 - 0.103 * Math.abs(Math.sin(11 * angle + phase)) + 0.045 * Math.cos(21 * angle - phase)
  const basin = unit((Math.abs(angle) - 0.31) * 4)
  const ridge =
    layer === 0
      ? Math.max(crest, distant * basin - 0.092 * (1 - basin))
      : distant * 0.58 - 0.072 * layer - 0.006 + 0.038 * Math.sin(7 * angle + phase)
  const folds = 0.009 * Math.cos(angle * 71 + phase) + 0.007 * Math.sin(angle * 158 + phase)
  return ridge + folds + (range === 'cloudbreak' ? 0.013 : range === 'aurora' ? -0.058 : 0)
}

// Far to near within one unlit, non-depth-writing draw. Each triangle
// carries its own facing and amount of rock exposed beneath the snowline.
export function ridgeGeometry(range: Range) {
  const rand = random(
    range === 'crown'
      ? 716
      : range === 'prism'
        ? 748
        : range === 'aurora'
          ? 222
          : range === 'cinder'
            ? 442
            : range === 'cloudbreak'
              ? 152
              : 954,
  )
  const positions: number[] = [],
    facets: number[] = []
  const count = 296
  for (let layer = 0; layer < 3; layer++) {
    const radius = 336 - layer * 2
    const columns = Array.from({ length: count }, (_, i) => {
      const a = ((i + rand() * 0.52 - count / 2) * Math.PI * 2) / count
      const peak = profile(a, layer, range) + (rand() - 0.5) * 0.016
      const lean = Math.sin(8 * a + layer) * 0.112
      return [0, 0.035, 0.074, 0.127, 0.242, 0.81].map((depth, j) => ({
        angle: a + lean * Math.min(1, depth * 4.7) + (j ? (rand() - 0.5) * 0.009 : 0),
        height: peak - depth * (0.76 + 0.39 * rand()),
      }))
    })
    function face(a: Point, b: Point, c: Point, side: number, exposure: number) {
      const facing = 0.57 * Math.tanh(side * 1.41) + (rand() - 0.5) * 0.72
      const bare = unit(exposure + (rand() - 0.5) * 0.69 + Math.abs(side) * 0.15)
      for (const p of [a, b, c]) {
        const scale = radius / Math.hypot(1, p.height)
        positions.push(scale * Math.sin(p.angle), scale * p.height, -scale * Math.cos(p.angle))
        facets.push(facing, bare, layer)
      }
    }
    for (let i = 0; i < count; i++) {
      const l = columns[i],
        r = columns[(i + 1) % count]
      const slope = ((r[0].height - l[0].height) * count) / (2 * Math.PI)
      for (let j = 0; j < l.length - 1; j++) {
        const rock = j * 0.39 - 0.28 + layer * 0.24
        const flip = slope > 0
        face(l[j], r[j], flip ? l[j + 1] : r[j + 1], slope, rock)
        face(l[j + 1], r[j + 1], flip ? r[j] : l[j], slope, rock + 0.28)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('ridge', new T.Float32BufferAttribute(facets, 3))
  return geometry
}

export function polyRange(air: Air, range: Range) {
  const mat = new T.MeshBasicNodeMaterial({ fog: false, depthWrite: false, side: T.DoubleSide })
  const face = attribute('ridge', 'vec3')
  const layer = face.z
  const dir = positionLocal.normalize()
  // Translation in the valley moves the nearer spurs a little faster.
  const parallax = cameraPosition.x.mul(layer.add(1)).mul(0.084)
  mat.positionNode = positionLocal.sub(vec3(parallax.add(air.park.mul(22)), 0, 0))
  const side = air.direction.x.mul(-7).clamp(-1, 1)
  const light = smoothstep(-0.26, 0.54, face.x.mul(side).add(face.x.mul(0.39)))
  const frost = face.y.oneMinus()
  const daylight = air.night.oneMinus().mul(air.cover.oneMinus())
  const noon = smoothstep(0.027, 0.101, air.direction.y)
  const snow = mix(vec3(1.74, 0.77, 0.37), vec3(1.24, 1.4, 1.62), noon)
  const slate = mix(vec3(0.14, 0.081, 0.22), vec3(0.045, 0.161, 0.33), noon)
  const cool = mix(vec3(0.067, 0.046, 0.166), vec3(0.175, 0.255, 0.531), frost)
  const lit = mix(cool, mix(slate, snow, frost), light.mul(daylight))
  const moon = mix(
    vec3(0.009, 0.013, 0.054),
    vec3(0.048, 0.132, 0.25),
    frost.mul(light.mul(0.64).add(0.36)),
  )
  const shade = mix(lit, vec3(0.054, 0.077, 0.177), layer.mul(0.35))
  const tint = mix(shade, moon, air.night).mul(layer.mul(-0.32).add(1))
  const base = smoothstep(-0.149, 0.014, dir.y.add(layer.mul(0.082))).oneMinus()
  const warmth = dir.sub(air.direction).length().mul(-5.5).exp().mul(daylight)
  const distance = layer.mul(-0.094).add(0.214).add(base.mul(0.71))
  const depth = layer.mul(-0.45).add(1)
  const warm = warmth.mul(depth).mul(noon.oneMinus())

  const dusk = mix(vec3(0.445, 0.252, 0.469), vec3(0.117, 0.175, 0.336), layer.mul(0.5))
  const mist = mix(mix(dusk, air.fog, noon.max(air.night)), vec3(1.2, 0.386, 0.231), warm)
  let ridges = mix(tint, mist, distance).add(air.solar.mul(warm).mul(0.384))
  if (range === 'cloudbreak') {
    const phase = dir.x.mul(31).add(air.wind.mul(0.011))
    const line = dir.y.add(sin(phase).mul(0.007)).add(sin(phase.mul(2.65)).mul(0.004))
    const sea = smoothstep(-0.127, -0.117, line)
      .oneMinus()
      .mul(0.75)
      .add(smoothstep(-0.19, -0.168, line).oneMinus().mul(0.25))
    const streak = line.add(sin(phase.mul(0.76)).mul(0.017))
    const band = smoothstep(-0.222, -0.218, streak)
      .mul(0.21)
      .add(smoothstep(-0.168, -0.164, line).mul(0.41))
    const tops = air.diffuse.mul(mix(vec3(0.51, 0.69, 0.81), vec3(2.09, 1.88, 1.024), band))
    ridges = mix(ridges, tops, sea.mul(air.storm.oneMinus()))
  }
  if (range === 'crown') {
    // Cut the window through the nearest visible silhouette. At its foot
    // retain the sea, which is drawn in this same non-depth-writing pass.
    const u = dir.x.sub(0.192).div(0.068).abs()
    const vault = dir.y.add(0.105).div(0.078).max(0)
    const opening = u
      .mul(u)
      .add(vault.mul(vault))
      .lessThan(1)
      .and(dir.z.lessThan(0))
      .and(dir.y.greaterThan(-0.18))
      .and(layer.lessThan(0.5))
    mat.maskNode = opening.not()
    ridges = fjord(dir, ridges, air)
  }
  ridges = mix(ridges, air.fog, air.storm.mul(0.51))
  const valley = smoothstep(-0.16, 0.154, dir.y).mul(-0.45).add(1.06)
  const haze = air.hazeAmount.mul(valley).add(air.cover.mul(0.18)).clamp()
  mat.colorNode = mix(ridges, air.fog, haze).add(air.flash.mul(0.16))
  const mesh = new T.Mesh(ridgeGeometry(range), mat)
  mesh.renderOrder = 11
  return mesh
}
