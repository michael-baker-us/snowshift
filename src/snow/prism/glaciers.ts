import * as T from 'three/webgpu'
import {
  attribute,
  sin,
  mix,
  cameraPosition,
  interleavedGradientNoise,
  positionWorld,
  screenCoordinate,
  smoothstep,
  vec3,
} from 'three/tsl'
import type { ArtStyle } from '../../shared/art.ts'
import { random } from '../../shared/math.ts'
import { finish, raceHeight } from './route.ts'

type Point = [number, number, number]
// Folded slate ribs and blue seracs below a fractured hanging glacier.
// All anchors lie beyond the pistes. The ridges never enter collision.
export function glaciers(scene: T.Scene, style: ArtStyle) {
  const colors = (
    style === 'painterly'
      ? ['#251e56', '#433b85', '#176fa6', '#39c6fa', '#baf6ff', '#fffefe']
      : ['#162e46', '#385677', '#117ba1', '#5cc6df', '#b3e8fc', '#fafaff']
  ).map((c) => new T.Color(c))
  const material = new T.MeshLambertNodeMaterial({ side: T.DoubleSide, vertexColors: true })
  const pigment = attribute('color', 'vec3')
  material.emissiveNode = vec3(0.015, 0.1, 0.18).mul(pigment.b.sub(pigment.r).max(0))
  material.maskNode = smoothstep(
    232,
    342,
    positionWorld.sub(cameraPosition).length(),
  ).lessThanEqual(interleavedGradientNoise(screenCoordinate))
  if (style === 'original' || style === 'painterly') {
    const p = positionWorld
    const flute = p.z
      .mul(1.4)
      .add(p.y.mul(0.36))
      .add(sin(p.y.mul(0.29)))
      .add(p.x.mul(0.8))
    const crease = sin(flute.mul(7).add(sin(flute.mul(1.44)).mul(3)))
      .mul(0.045)
      .add(sin(flute).mul(0.122))
    material.colorNode = mix(vec3(crease.add(0.94)), vec3(1), smoothstep(0.24, 0.82, pigment.r))
  }
  const walls: T.Mesh[] = []
  for (let start = 0; start < finish + 325; start += 150) {
    const rand = random(start + 393)
    const vertices: number[] = [],
      dyes: number[] = []
    function tri(a: Point, b: Point, c: Point, tint: number) {
      const dye = colors[tint],
        v = 0.79 + 0.31 * rand()
      for (const [x, y, d] of [a, b, c]) {
        vertices.push(x, y, -d)
        dyes.push(dye.r * v, dye.g * v, dye.b * v)
      }
    }
    for (const side of [-1, 1]) {
      // One long curving escarpment, cut by diagonal joints. Stagger the
      // ledges and displace alternating blades out of the cliff face.
      for (let i = 0; i < 30; i++) {
        const d = start + i * 5
        const ridge = 0.5 + 0.5 * Math.sin(0.031 * d + side * 2)
        const size = 22 + 42 * ridge + rand() * 16
        const x = side * (104 + Math.sin(0.048 * d) * 13 + rand() * 9)
        const y = raceHeight(x, d) - 29
        const cap = y + size + 29
        const rake = side * (3 + 16 * rand())
        const shift = -7 * ridge + rand() * 6
        const step = i % 5
        const point = (u: number, v: number, offset: number): Point => [
          x + side * u + rake * v,
          y + (cap - y) * v,
          d + shift * v + offset,
        ]
        const end = point(0, 1, 4)
        const tip = point(-5, 0.87 + 0.13 * rand(), -5)
        const heel = point(-3, 0.36, 2)
        const toe = point(-2, 0, -7)
        const back = point(23, 1.02, 8)
        const root = point(12, 0, 10)
        tri(toe, root, heel, 0)
        tri(root, end, heel, step === 2 ? 0 : 1)
        tri(heel, tip, end, step < 2 ? 3 : 2)
        tri(tip, heel, toe, step < 2 ? 2 : 1)
        tri(end, tip, back, 5)
        tri(back, tip, point(22, 1.05, -10), 5)
        tri(tip, end, point(-3, 0.93, 0), 4)
        tri(root, back, end, 2)
        const lip = point(-6, 0.72 + rand() * 0.11, -6)
        tri(heel, lip, tip, step === 3 ? 4 : 3)
        tri(lip, point(-6.2, 0.71, -4), tip, 4)
        if (step === 0) {
          // Dark tilted fins separating cascades of sparkling ice.
          const spike = point(11, 1.08 + rand() * 0.24, -6)
          const crest = point(17, 1.11, -16)
          tri(toe, crest, spike, 0)
          tri(spike, back, root, 1)
          tri(toe, spike, root, 1)
          tri(spike, crest, point(20, 1.22, -10), 5)
        }
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(dyes, 3))
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, material)
    scene.add(mesh)
    walls.push(mesh)
  }
  return (d: number) => {
    for (let i = 0; i < walls.length; i++) walls[i].visible = Math.abs(i * 150 + 75 - d) < 475
  }
}
