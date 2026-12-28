import * as T from 'three/webgpu'
import {
  asin,
  atan,
  normalize,
  positionGeometry,
  attribute,
  mix,
  normalMap,
  positionWorld,
  smoothstep,
  float,
  texture,
  uniform,
  cameraPosition,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import {
  axle,
  track,
  ground,
  position,
  section,
  terrain,
  width,
  roadBed,
  bridge,
  onBridge,
  channelHeight,
} from './stage.ts'
import { tracks } from './tracks.ts'
import { skyline } from '../shared/skyline.ts'
import panorama from '../assets/sky.jpg'
import type { RallyCar } from './drive.ts'
import gravel from '../assets/rally/gravel.jpg'
import normal from '../assets/rally/gravel-normal.jpg'
import clay from '../assets/rally/clay-height.jpg'
import clayN from '../assets/rally/clay-normal.jpg'
import gravelStones from '../assets/rally/stones.jpg'
import stoneN from '../assets/rally/stones-normal.jpg'
import grass from '../assets/rally/verge.jpg'
import bankURL from '../assets/rally/bank.jpg'
import bankNormal from '../assets/rally/bank-normal.jpg'
import soil from '../assets/surfaces/turf.jpg'

export async function maps(names: string[]) {
  const loader = new T.TextureLoader()
  return Promise.all(
    names.map(async (name) => {
      const t = await loader.loadAsync(name)
      t.wrapS = t.wrapT = T.RepeatWrapping
      t.anisotropy = 4
      t.colorSpace = T.SRGBColorSpace
      return t
    }),
  )
}

function surface(from: number) {
  const offsets = [
    ...Array.from({ length: 46 }, (_, i) => i * 0.125),
    6,
    6.5,
    7,
    7.5,
    8,
    9,
    10,
    11,
    12,
    14,
    16,
    19,
    23,
    28,
    33,
    39,
    48,
    61,
    79,
    105,
    143,
    198,
    280,
  ]
  const across = [
    ...offsets
      .slice(1)
      .reverse()
      .map((x) => -x),
    ...offsets,
  ]
  // Bake the local contact shadows once, including objects either side of
  // each mesh seam. The moving sun shadow is rendered separately.
  const anchors = terrain
    .flatMap((t) => t.objects)
    .filter((o) => o.s > from - 8 && o.s < from + section + 8 && Math.abs(o.r) < 38)
  const cover: number[] = []
  const points: number[] = [],
    idx: number[] = [],
    tex: number[] = [],
    edge: number[] = []
  for (let i = 0; i <= section; i += 0.5) {
    const s = from + i
    const near = anchors.filter((o) => Math.abs(o.s - s) < 8)
    for (const r of across) {
      const { x, z } = position(s, r)
      const j = points.length / 3
      const outside = onBridge(s) && Math.abs(r) > 5.375 && Math.abs(r) < 8
      const y = outside ? channelHeight(s, r) : ground(s, r)
      points.push(x, y, z)
      let ambient = 1
      if (Math.abs(r) > 3 && Math.abs(r) < 45) {
        for (const o of near) {
          const radius = o.kind === 'pine' ? 2.3 : o.radius * 1.52
          const t = Math.max(0, 1 - ((r - o.r) ** 2 + (s - o.s) ** 2) / (radius * radius))
          ambient *= 1 - t * (o.kind === 'pine' ? 0.61 : 0.83)
        }
      }
      cover.push(Math.max(0.17, ambient))
      tex.push(r, s)
      const { wear, loose } = roadBed(s, r)
      edge.push(Math.abs(r) - width(s), wear, loose)
      const slot = onBridge(s + 0.25) && (r === 5.375 || r === -5.5)
      if (!slot && i < section && r < 280)
        idx.push(j, j + 1, j + across.length, j + across.length, j + 1, j + across.length + 1)
    }
  }
  // The deck and stream bed occupy the same road coordinates but need
  // separate vertices. Leave the air below the edge girders open.
  for (
    let s = Math.max(from, bridge.start);
    s <= Math.min(from + section, bridge.start + bridge.span * bridge.bays);
    s += 0.5
  ) {
    for (let k = 0; k <= 12; k++) {
      const u = k / 12,
        r = 11 * u - 5.5
      const { x, z } = position(s, r)
      const j = points.length / 3
      points.push(x, channelHeight(s, r), z)
      tex.push(r, s)
      edge.push(9, 0, 1)
      cover.push(0.42)
      if (k < 12 && s < from + section && onBridge(s + 0.25))
        idx.push(j, j + 1, j + 13, j + 13, j + 1, j + 14)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  geo.setAttribute('bed', new T.Float32BufferAttribute(edge, 3))
  geo.setAttribute('cover', new T.Float32BufferAttribute(cover, 1))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

// Road coordinates give a pair of worn lines and a loose shoulder, while
// world coordinates break up repeating mineral colour and exposed rocks.
export async function stageFloor() {
  const [dirt, relief, verge, rock, clods, clodNormal, stones, stoneNormal, bank, bankN] = await maps([
    gravel,
    normal,
    grass,
    soil,
    clay,
    clayN,
    gravelStones,
    stoneN,
    bankURL,
    bankNormal,
  ])
  for (const t of [relief, clods, clodNormal, stoneNormal, bankN]) t.colorSpace = T.NoColorSpace
  const mat = new T.MeshStandardNodeMaterial()
  const road = uv()
  const marks = tracks()
  const bed = attribute('bed', 'vec3')
  const world = positionWorld.xz
  const broad = texture(rock, world.mul(0.041)).r.mul(0.81).add(0.041)
  const grain = texture(dirt, road.mul(0.36))
  // Project exposed bedrock vertically down the length of the cutting.
  const slope = attribute('normal', 'vec3').y.abs().oneMinus()
  const facing = vec2(road.y, positionWorld.y.add(road.y.mul(0.077))).mul(0.173)
  const stone = texture(bank, facing)
  const exposure = smoothstep(0.14, 0.58, slope.add(broad.sub(0.19).mul(1.15))).mul(
    smoothstep(0.1, 2.3, bed.x),
  )
  const ao = attribute('cover', 'float')
  const green = texture(verge, world.mul(0.23))
  const edge = bed.x.add(grain.r.sub(0.21).mul(1.9)).add(broad.sub(0.23).mul(3.5))
  const vergeMix = smoothstep(-0.38, 0.92, edge)
  const hard = bed.y
  const gravelMix = smoothstep(0.13, 0.91, bed.z.add(broad.sub(0.25).mul(1.45)))
  // Offset the longitudinal scan so its incisions weave across the swept line.
  const trail = road
    .mul(vec2(0.168, 0.117))
    .add(vec2(road.y.mul(0.24).sin().mul(0.059), road.x.mul(0.012)))
  const clump = texture(clods, trail).r.sub(0.21)
  const gritUV = road.mul(0.286).add(broad.mul(0.036))
  const grit = texture(stones, gritUV)
  const cut = marks.height.negate().mul(2).max(0)
  const rim = marks.height.max(0)
  const damp = road.y.mul(0.061).sin().mul(0.075).add(broad).add(hard.mul(0.117)).sub(clump.mul(0.27))
  const wet = smoothstep(0.28, 0.49, damp).mul(vergeMix.oneMinus())
  // Damp compacted clay reflects the sky most strongly at grazing angles.
  const sheen = smoothstep(0.394, 0.55, damp).mul(hard).mul(vergeMix.oneMinus())
  const view = normalize(cameraPosition.sub(positionWorld))
  const glancing = view.y.abs().oneMinus().pow(4)
  mat.emissiveNode = vec3(0.157, 0.218, 0.292).mul(sheen).mul(glancing).mul(cut.oneMinus())
  const lane = mix(
    grain.rgb.mul(vec3(1.16, 1.08, 0.96)),
    grit.rgb.mul(vec3(0.88, 0.79, 0.76)),
    gravelMix.mul(0.85),
  )
    .mul(broad.mul(0.87).add(0.72))
    .mul(clump.mul(1.06).add(0.99))
    .mul(hard.mul(0.37).oneMinus())
    .mul(wet.mul(0.34).oneMinus())
  const moss = texture(rock, world.mul(0.17)).rgb.mul(vec3(1.15, 1.42, 1.14))
  const turf = mix(green.rgb.mul(vec3(1.45, 1.68, 1.22)), moss, smoothstep(0.48, 5.5, edge))
  const shoulder = mix(turf, stone.rgb.mul(vec3(1.02, 1.08, 1.14)), exposure)
    .mul(ao)
    .mul(smoothstep(0.21, 0.67, vergeMix).mul(-0.2).add(1))
  mat.positionNode = positionGeometry.add(
    vec3(
      0,
      texture(clods, trail)
        .level(float(0))
        .r.sub(0.21)
        .mul(0.071)
        .mul(smoothstep(0, 2, bed.x).oneMinus())
        .add(marks.height.mul(0.104)),
      0,
    ),
  )
  mat.roughnessNode = mix(0.89, 0.41, wet).sub(sheen.mul(0.119)).sub(cut.mul(0.09)).add(rim.mul(0.19))
  const fine = mix(texture(relief, road.mul(0.36)).xyz, texture(stoneNormal, gritUV).xyz, gravelMix)
  const ridges = texture(clodNormal, trail).xy.sub(0.5)
  const gradient = ridges.mul(0.86).add(marks.slope.mul(0.49))
  mat.normalNode = normalMap(
    mix(
      vec3(fine.xy.add(gradient.mul(vergeMix.oneMinus())), fine.z),
      texture(bankN, facing).yxz,
      exposure,
    ),
    vec2(hard.mul(-0.38).add(1.17).sub(sheen.mul(0.58))),
  )
  const car = uniform(new T.Vector2()),
    axis = uniform(new T.Vector2())
  const rel = world.sub(car)
  const along = rel.dot(axis)
  const across = rel.dot(vec2(axis.y, axis.x.negate())).abs()
  const grounded = uniform(1)
  const brake = uniform(0)
  // A rounded chassis footprint, plus four small tyre contact patches.
  // Fold into one quadrant in car space so all four cost one evaluation.
  const underbody = vec2(along.abs().sub(1.55), across.sub(0.56)).max(0)
  const chassis = smoothstep(0.04, 1.19, underbody.dot(underbody)).oneMinus()
  const tyre = vec2(along.abs().sub(axle).mul(1.64), across.sub(track).mul(2.65))
  const patch = smoothstep(0.045, 1, tyre.dot(tyre)).oneMinus().mul(grounded)
  const shade = chassis.mul(grounded.mul(0.37).add(0.49)).oneMinus().mul(patch.mul(0.81).oneMinus())
  const color = mix(lane, shoulder, vergeMix).mul(cut.mul(-0.68).add(1).add(rim.mul(0.51)))
  mat.colorNode = color.mul(shade)
  // A pair of soft rear-facing lobes. Use the same light field for dust
  // suspended behind the car, without adding two scene-wide point lights.
  const lamp = vec2(along.add(2.21).mul(0.51), across.sub(0.72))
  const beam = lamp.dot(lamp).mul(1.6).add(1).reciprocal()
  const spill = vec3(1, 0.032, 0.006)
    .mul(beam.mul(beam))
    .mul(smoothstep(1.7, 2.41, along.negate()))
    .mul(brake)
  mat.emissiveNode = spill.mul(color).mul(0.42)
  const meshes = terrain.map((t) => {
    const mesh = new T.Mesh(surface(t.start), mat)
    mesh.receiveShadow = true
    return mesh
  })
  return {
    meshes,
    mat,
    spill,
    update(b: RallyCar) {
      grounded.value = 1 - b.air
      brake.value = Number(b.braking)
      marks.update(b)
      const p = position(b.s, b.r)
      car.value.set(p.x, p.z)
      axis.value.set(Math.sin(b.heading), -Math.cos(b.heading))
    },
  }
}

// Separate the mountain skyline from the sky to keep cloud motion and
// forward scattering live behind the photographic ridges.
export async function highlands() {
  const image = await new T.TextureLoader().loadAsync(panorama)
  image.colorSpace = T.SRGBColorSpace
  image.wrapS = T.MirroredRepeatWrapping
  const mat = new T.MeshBasicNodeMaterial({
    side: T.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  })
  const dir = normalize(positionGeometry)
  const x = atan(dir.x, dir.z.negate()).mul(-0.398).add(0.73)
  const y = asin(dir.y).mul(1.23).add(0.322)
  const ridge = texture(skyline(), vec2(x, 0.5)).r
  const rock = texture(image, vec2(x, y)).rgb
  const haze = smoothstep(0.02, 0.36, dir.y).oneMinus().mul(0.48).add(0.085)
  mat.colorNode = mix(rock.mul(0.79), vec3(0.33, 0.44, 0.57), haze)
  mat.opacityNode = smoothstep(-0.013, 0.047, y.sub(ridge)).oneMinus()
  const mesh = new T.Mesh(new T.SphereGeometry(1540, 58, 24), mat)
  mesh.renderOrder = -5
  return mesh
}
