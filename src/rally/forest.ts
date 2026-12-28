import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { style } from '../shared/renderer.ts'
import { illustrated } from '../shared/textures.ts'
import { polyPine } from '../shared/polyPine.ts'
import { artTree } from '../shared/artTrees.ts'
import { modelMesh } from '../shared/models.ts'
import { random } from '../shared/math.ts'
import {
  ground,
  position,
  section,
  width,
  onBridge,
  roadBed,
  downhill,
  racing,
  type Obstacle,
} from './stage.ts'
import {
  cameraPosition,
  interleavedGradientNoise,
  positionGeometry,
  positionLocal,
  positionWorld,
  screenCoordinate,
  smoothstep,
  varying,
  texture,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { fallLine, trailEdge, trailWidth } from './plunge.ts'
import type { Atmosphere } from '../sea/sky.ts'
import barkN from '../assets/surfaces/bark-normal.jpg'
import ridgeURL from '../assets/rally/conifers.webp'
import mossURL from '../assets/rally/talus.jpg'
import mossN from '../assets/rally/talus-normal.jpg'
import talusURL from '../assets/rally/talus.glb?url'
import { maps } from './land.ts'
import barkURL from '../assets/surfaces/bark.jpg'
import needlesURL from '../assets/rally/fir.jpg'
import alphaURL from '../assets/rally/fir-alpha.png'
import fieldURL from '../assets/rally/meadow.jpg'
import tuftsURL from '../assets/rally/meadow-alpha.jpg'
import rockURL from '../assets/surfaces/rock.jpg'
import rockGLB from '../assets/aggregate.glb?url'

const dummy = new T.Object3D()
function fir() {
  const rand = random(39242)
  const pos: number[] = [],
    tex: number[] = [],
    idx: number[] = [],
    colors: number[] = []
  // Curved, individually pitched boughs in spiralling whorls.
  for (let j = 0; j < 132; j++) {
    const t = j / 132
    const a = j * 2.399 + rand() * 0.36
    const y = 2.1 + t * 10.9 + 0.34 * Math.sin(j)
    const reach = (2.9 * (1 - t) ** 0.64 + 0.28) * (0.73 + rand() * 0.51)
    const twig = j % 2
    for (let v = 0; v <= 2; v++)
      for (let side = -1; side <= 1; side++) {
        const f = v * 0.5
        const d = 0.045 + f * reach
        const cross = side * reach * 0.54
        const h =
          y +
          reach *
            (f * (t * 0.68 - 0.43) + 0.36 * f * f + side * 0.43 * Math.sin(j) - Math.abs(side) * 0.15)
        const p = pos.length / 3
        pos.push(Math.sin(a) * d + Math.cos(a) * cross, h, -Math.cos(a) * d + Math.sin(a) * cross)
        tex.push(
          (twig ? 0.791 : 0.476) + side * (twig ? 0.143 : 0.166),
          (twig ? 0.169 : 0.226) + f * (twig ? 0.352 : 0.367),
        )
        const light = (0.53 + 1.37 * f) * (0.55 + t * 0.6)
        colors.push(light * 0.8, light, light * 0.91)
        if (side < 1 && v < 2) idx.push(p, p + 3, p + 1, p + 1, p + 3, p + 4)
      }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

// Cross photographed bunches at different heights. Sink the roots into
// sloping banks, and reuse the upper cutouts for straw along the verge.
function tuft() {
  const pos: number[] = [],
    tex: number[] = [],
    c: number[] = [],
    idx: number[] = []
  for (let i = 0; i < 4; i++) {
    const a = i * 2.34,
      x = 0.19 * Math.sin(a),
      z = 0.19 * Math.cos(a)
    const [u0, v0, u1, v1] = i % 2 ? [0.573, 0.142, 0.811, 0.26] : [0.194, 0.101, 0.482, 0.254]
    for (let j = 0; j < 4; j++) {
      const side = j % 2 ? 1 : -1,
        top = j > 1
      const w = side * (top ? 0.49 : 0.31)
      pos.push(x + w * Math.sin(a), top ? 0.49 - 0.042 * i : -0.085, z + w * Math.cos(a))
      tex.push(side > 0 ? u1 : u0, top ? v1 : v0)
      c.push(...(top ? [1.48, 1.36, 0.81] : [0.47, 0.38, 0.21]))
    }
    const n = i * 4
    idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  geo.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

// Keep the roadside silhouettes on the same coordinates as the stage's
// collision objects. A single batch of each shape covers a whole section.
type Tile = { start: number; objects: Obstacle[] }
function polyForest(time: Atmosphere['time'], visible: T.Node<'float'>) {
  const crown = polyPine(false)
  const rock = new T.DodecahedronGeometry(1)
  const foliage = new T.MeshLambertNodeMaterial({ vertexColors: true, alphaTest: 0.5 })
  foliage.opacityNode = visible
  const stone = new T.MeshLambertNodeMaterial({ color: 0x71829e })
  const gust = positionLocal.x.mul(0.39).add(time.mul(2.5)).sin().mul(positionGeometry.y).mul(0.013)
  foliage.positionNode = positionLocal.add(vec3(gust, 0, 0))
  return ({ objects }: Tile) => {
    const root = new T.Group()
    const trees = new T.InstancedMesh(crown, foliage, objects.length * 3)
    const rocks = new T.InstancedMesh(rock, stone, objects.length)
    for (const mesh of [trees, rocks]) {
      mesh.count = 0
      mesh.layers.enable(1)
      mesh.castShadow = mesh.receiveShadow = true
      root.add(mesh)
    }
    for (const { s, r, radius, kind, seed } of objects) {
      const { x, z } = position(s, r)
      const tree = kind === 'pine'
      const mesh = tree ? trees : rocks
      const size = tree ? 0.42 + 0.54 * seed : radius
      dummy.position.set(x, ground(s, r) - (tree ? 0 : 0.08 * size), z)
      dummy.scale.set(size, size * (0.78 + 0.55 * seed), size)
      dummy.rotation.set(0, seed * 19, 0)
      dummy.updateMatrix()
      mesh.setMatrixAt(mesh.count, dummy.matrix)
      mesh.setColorAt(
        mesh.count++,
        new T.Color(seed < 0.36 ? 0xaad6ea : seed < 0.75 ? 0xe5ffce : 0xffffff),
      )
      // Small outlying saplings break up the rows outside the driving line.
      if ((downhill ? Math.abs(r) < 34 : Math.abs(r) < width(s) + 5) || seed < 0.32) continue
      for (const side of [-1, 1]) {
        const back = s + side * (1.3 + seed * 1.42)
        const offset = r + Math.sign(r) * (1.18 + 1.2 * Math.sin(s + side))
        const pt = position(back, offset)
        dummy.position.set(pt.x, ground(back, offset), pt.z)
        dummy.scale.setScalar(0.31 + 0.16 * Math.cos(s + side))
        dummy.updateMatrix()
        trees.setMatrixAt(trees.count, dummy.matrix)
        trees.setColorAt(trees.count++, new T.Color(side > 0 ? 0xa7d9cc : 0xc1edab))
      }
    }
    return root
  }
}

export async function forest(
  mobile: boolean,
  time: Atmosphere['time'],
  car: T.Node<'vec4'>,
  overheadCar: T.Node<'vec4'>,
) {
  // Fade only branches between the overhead camera and car. Interpolate the
  // offset from the sight line so the ray math runs once per vertex.
  const ray = cameraPosition.sub(overheadCar.xyz).normalize()
  const delta = positionWorld.sub(overheadCar.xyz)
  const along = delta.dot(ray)
  const offset = varying(vec4(delta.sub(ray.mul(along)), along))
  const fade = smoothstep(0.65, 2, offset.w)
    .mul(smoothstep(2.5, 4.8, offset.xyz.length()).oneMinus())
    .mul(overheadCar.w)
  const visible = fade.lessThanEqual(interleavedGradientNoise(screenCoordinate)).select(1, 0)
  if (style === 'poly') return polyForest(time, visible)
  const copperRandom = random(39242)
  const [
    [bark, needles, rock, field, tufts, barkNormal, moss, mossNormal, alpha, groveMap],
    stone,
    talus,
  ] = await Promise.all([
    maps([
      barkURL,
      style === 'original' ? needlesURL : illustrated(style + '-pine'),
      rockURL,
      fieldURL,
      tuftsURL,
      barkN,
      mossURL,
      mossN,
      ...(style === 'original' ? [alphaURL, ridgeURL] : []),
    ]),
    new GLTFLoader().loadAsync(rockGLB),
    new GLTFLoader().loadAsync(talusURL),
  ])
  tufts.colorSpace = T.NoColorSpace
  if (alpha) alpha.colorSpace = T.NoColorSpace
  if (style === 'pixel') needles.magFilter = T.NearestFilter
  moss.flipY = mossNormal.flipY = rock.flipY = false
  barkNormal.colorSpace = mossNormal.colorSpace = T.NoColorSpace
  bark.repeat.set(1, 5)
  barkNormal.repeat.copy(bark.repeat)
  const stoneMat = new T.MeshStandardMaterial({ map: moss, normalMap: mossNormal, roughness: 0.91 })
  const profiles = Array.from({ length: 7 }, (_, i) => modelMesh(talus.scene, 'Talus' + i).geometry)
  const barkMat = new T.MeshStandardNodeMaterial({ map: bark, normalMap: barkNormal, alphaTest: 0.5 })
  barkMat.opacityNode = visible
  const boughMat = new T.MeshLambertNodeMaterial({
    map: needles,
    alphaMap: alpha ?? null,
    alphaTest: 0.32,
    vertexColors: style === 'original',
    side: T.DoubleSide,
  })
  // An explicit opacity node replaces alphaMap in Three's node material.
  boughMat.opacityNode = (racing || downhill) && alpha ? visible.mul(texture(alpha).g) : visible
  const rockMat = new T.MeshStandardMaterial({ map: rock })
  const grassMat = new T.MeshLambertNodeMaterial({
    map: field,
    alphaMap: tufts,
    alphaTest: 0.23,
    vertexColors: true,
    side: T.DoubleSide,
  })
  const phase = positionLocal.x.mul(0.53).add(positionLocal.z.mul(0.29)).add(time.mul(2.65))
  const gust = phase.sin().mul(0.68).add(phase.mul(2.4).sin().mul(0.32))
  const tips = positionGeometry.xz.length().mul(0.036)
  boughMat.positionNode = positionLocal.add(vec3(0.83, 0.23, 0.47).mul(gust).mul(tips))
  let breeze = vec3(0.174, -0.023, 0.077).mul(gust)
  if (style !== 'original') {
    // Air displaced by the car pushes the verge outwards and down.
    const relative = positionLocal.xz.sub(car.xy)
    const right = vec2(car.z.cos(), car.z.sin())
    const side = relative.dot(right)
    const aft = relative.dot(vec2(right.y.negate(), right.x))
    const blast = smoothstep(-2, 1, aft)
      .mul(smoothstep(1, 13, aft).oneMinus())
      .mul(smoothstep(0.7, 4.8, side.abs()).oneMinus())
      .mul(car.w)
    breeze = breeze.add(vec3(right.x.mul(side.sign()), -0.56, right.y.mul(side.sign())).mul(blast))
  }
  grassMat.positionNode = positionLocal.add(breeze.mul(positionGeometry.y.max(0)))
  const trunk = new T.CylinderGeometry(0.035, 0.265, 13.86, 10, 12)
  trunk.translate(0, 6.095, 0)
  const barkPos = trunk.getAttribute('position')
  for (let i = 0; i < barkPos.count; i++) {
    const y = barkPos.getY(i),
      x = barkPos.getX(i),
      z = barkPos.getZ(i)
    const root = 1 + Math.max(0, 1.34 - y) * (0.38 + 0.19 * Math.cos(Math.atan2(z, x) * 5))
    barkPos.setXYZ(i, x * root + 0.02 * Math.sin(y), y, z * root + 0.026 * Math.cos(y * 1.6))
  }
  trunk.computeVertexNormals()
  const crown = style === 'original' ? fir() : artTree(1, false),
    grass = tuft()
  // A crossed crown with individually branched silhouettes replaces the
  // heavy twig meshes in the valley. Both planes share a cutout texture.
  const silhouette = new T.BufferGeometry()
  silhouette.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [-1.2, 0, 0, 1.2, 0, 0, -1.2, 1, 0, 1.2, 1, 0, 0, 0, -1.2, 0, 0, 1.2, 0, 1, -1.2, 0, 1, 1.2],
      3,
    ),
  )
  silhouette.setAttribute(
    'uv',
    new T.Float32BufferAttribute(
      style !== 'original'
        ? [0, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0, 1]
        : [0, 0, 0.5, 0, 0, 1, 0.5, 1, 0.5, 0, 1, 0, 0.5, 1, 1, 1],
      2,
    ),
  )
  silhouette.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7])
  silhouette.computeVertexNormals()
  // Two Cycles-baked crowns per crossed pair keep fine branches visible
  // beyond the full geometry range, including the patchy lower canopy.
  const grove = new T.MeshBasicMaterial({
    map: groveMap ?? needles,
    alphaTest: 0.23,
    side: T.DoubleSide,
  })
  const gravel = new T.IcosahedronGeometry(1)
  const gravelMat = new T.MeshLambertMaterial()
  const boulder = modelMesh(stone.scene, 'SnowAggregate').geometry
  return (t: Tile) => {
    const rand = racing || downhill ? random(t.start + 43512) : copperRandom
    const root = new T.Group()
    const batch = (geo: T.BufferGeometry, mat: T.Material, n: number, shadow = true) => {
      const mesh = new T.InstancedMesh(geo, mat, n)
      mesh.count = 0
      if (shadow) mesh.layers.enable(1)
      mesh.castShadow = shadow
      mesh.receiveShadow = true
      root.add(mesh)
      return mesh
    }
    const trunks = batch(trunk, barkMat, 96),
      branches = batch(crown, boughMat, 96)
    const rocks = new Map<T.BufferGeometry, T.InstancedMesh>()
    const clumps = batch(grass, grassMat, mobile ? 885 : 1560, false)
    const distant = batch(silhouette, grove, 1490, false)
    const aggregate = batch(gravel, gravelMat, mobile ? 950 : 1650, false)
    const rubble = batch(boulder, rockMat, 420, false)
    function place(
      mesh: T.InstancedMesh,
      s: number,
      r: number,
      w: number,
      h: number,
      yaw: number,
      color: number,
      depth = 0,
    ) {
      if (onBridge(s) && Math.abs(r) < 12 && mesh !== aggregate) return
      const pos = position(s, r)
      const y = ground(s, r)
      if (mesh === clumps || mesh === rubble || mesh === distant) {
        // The physics height is continuous, but the steep banks are drawn
        // as wider triangles. Seat roots below the surface on those slopes.
        const grade = Math.abs(ground(s, r + 0.38) - ground(s, r - 0.38))
        if (mesh === clumps && grade > 1.14) return
        depth -= grade * (mesh === distant ? 0.5 : 0.17)
      }
      dummy.position.set(pos.x, y + depth, pos.z)
      dummy.scale.set(w, h, w)
      dummy.rotation.set(0, yaw, 0)
      dummy.updateMatrix()
      mesh.setMatrixAt(mesh.count, dummy.matrix)
      mesh.setColorAt(mesh.count++, new T.Color(color))
    }
    for (const { s, r, kind, radius, seed } of t.objects) {
      if (kind === 'rock') {
        const profile = profiles[Math.floor(seed * profiles.length)]
        let pile = rocks.get(profile)
        if (!pile) {
          pile = batch(profile, stoneMat, t.objects.length)
          rocks.set(profile, pile)
        }
        place(
          pile,
          s,
          r,
          radius * 1.19,
          radius * (1.35 + seed * 0.94),
          rand() * 6,
          0xffeedb,
          -radius * 0.245,
        )
      } else {
        const w = 0.58 + seed * 0.93,
          h = w * (0.73 + rand() * 0.6)
        place(trunks, s, r, w, h, seed * 26, 0xb19d86)
        place(branches, s, r, w, h, seed * 26, seed < 0.4 ? 0xc9d4b0 : 0xffffff)
      }
    }
    for (let i = 0; i < clumps.instanceMatrix.count; i++) {
      const s = t.start + rand() * section
      const r = downhill
        ? (rand() - 0.5) * 82
        : (width(s) + 0.52 + rand() ** 1.62 * 9) * (rand() > 0.5 ? 1 : -1)
      if (downhill && trailEdge(s, r) < 0.1) continue
      const d = 0.49 + rand() ** 2 * 1.74
      place(clumps, s, r, d, d * (0.4 + rand() * 0.61), rand() * 6, rand() > 0.44 ? 0xe3ce9f : 0xabbd8c)
    }
    for (let i = 0; i < 420; i++) {
      const s = t.start + rand() * section
      const r =
        (downhill ? fallLine(s) : 0) +
        ((downhill ? trailWidth(s) : width(s)) - rand() ** 2 * 1.9 + rand() ** 2 * 3) *
          (rand() > 0.5 ? 1 : -1)
      const size =
        0.028 + rand() ** 3 * ((downhill ? trailEdge(s, r) > 0 : Math.abs(r) > width(s)) ? 0.31 : 0.068)
      place(rubble, s, r, size, size * 0.73, rand() * 6, 0xb29a85, -size * 0.25 - 0.018)
    }
    for (let i = 0; i < 1410; i++) {
      const s = t.start + rand() * section,
        r = ((downhill ? 44 : 24) + rand() ** 1.4 * 193) * (rand() > 0.5 ? 1 : -1)
      const { x, z } = position(s, r)
      const shade = Math.sin(0.085 * x + 0.044 * z) + Math.sin(0.046 * x - 0.106 * z)
      if (rand() < 0.28 * shade + 0.12) continue
      const h = 6 + rand() * 13,
        w = h * (0.174 + rand() * 0.142)
      const tint = rand() > 0.5 ? 0xdde3d9 : 0x94a19f
      place(distant, s, r, w, h, rand() * 6, tint, -1.3)
    }
    const pebbles = random(t.start + 3511)
    for (let i = 0; i < aggregate.instanceMatrix.count; i++) {
      const s = t.start + pebbles() * section,
        r = (downhill ? fallLine(s) : 0) + (pebbles() - 0.5) * 10
      const { loose } = roadBed(s, r)
      if (pebbles() > loose + 0.16) continue
      const size = 0.014 + pebbles() ** 2 * (0.014 + loose * 0.051)
      const color = [0x5d4633, 0x7e5542, 0xc6ad92, 0x9d7955][i % 4]
      place(aggregate, s, r, size, size * 0.65, pebbles() * 6, color, -size * 0.17)
    }
    return root
  }
}
