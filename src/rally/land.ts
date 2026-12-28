import { textures, illustrated } from '../shared/textures.ts'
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
import { axle, track, position, downhill, ground } from './stage.ts'
import { roadWindow } from './road.ts'
import { tracks } from './tracks.ts'
import { style } from '../shared/renderer.ts'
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
  return Promise.all(
    names.map(async (name) => {
      const t = await textures.loadAsync(name)
      t.wrapS = t.wrapT = T.RepeatWrapping
      t.anisotropy = 4
      t.colorSpace = T.SRGBColorSpace
      return t
    }),
  )
}

// Road coordinates give a pair of worn lines and a loose shoulder, while
// world coordinates break up repeating mineral colour and exposed rocks.
async function roadFinish(mat: T.MeshStandardNodeMaterial, marks: ReturnType<typeof tracks>) {
  const road = uv()
  const bed = attribute('bed', 'vec3')
  const world = positionWorld.xz
  const slope = attribute('normal', 'vec3').y.abs().oneMinus()
  const ao = attribute('cover', 'float')
  const cut = marks.height.negate().mul(2).max(0)
  const rim = marks.height.max(0)
  if (style === 'poly') {
    // Flat bands of grass meet a pale gravel shoulder and two swept lines.
    const patch = world.x
      .mul(0.23)
      .sin()
      .add(world.y.mul(0.34).cos())
      .add(world.x.add(world.y).mul(0.56).sin())
    const band = patch.mul(1.4).floor().mul(0.105).add(0.53).clamp()
    const meadow = mix(vec3(0.057, 0.22, 0.147), vec3(0.41, 0.64, 0.21), band)
    const bank = mix(meadow, vec3(0.16, 0.23, 0.32), smoothstep(0.31, 0.42, slope)).mul(ao)
    const stripe = smoothstep(0.21, 0.3, road.x.abs().sub(track).abs())
    const dirt = mix(vec3(0.39, 0.194, 0.085), vec3(0.59, 0.33, 0.145), stripe)
    const trackColor = mix(dirt, vec3(0.79, 0.57, 0.32), smoothstep(-0.14, 0, bed.x))
    const color = mix(trackColor, bank, smoothstep(0.42, 0.57, bed.x)).mul(
      cut.mul(-0.86).add(1).add(rim.mul(0.52)),
    )
    mat.roughnessNode = float(0.96)
    mat.positionNode = positionGeometry.add(vec3(0, marks.height.mul(0.104), 0))
    return { color, surface: color, gleam: vec3(0) }
  }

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
  const broad = texture(rock, world.mul(0.041)).r.mul(0.81).add(0.041)
  const grain = texture(dirt, road.mul(0.36))
  // Project exposed bedrock vertically down the length of the cutting.
  const facing = vec2(road.y, positionWorld.y.add(road.y.mul(0.077))).mul(0.173)
  const stone = texture(bank, facing)
  const exposure = smoothstep(0.14, 0.58, slope.add(broad.sub(0.19).mul(1.15))).mul(
    smoothstep(0.1, 2.3, bed.x),
  )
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
  const damp = road.y.mul(0.061).sin().mul(0.075).add(broad).add(hard.mul(0.117)).sub(clump.mul(0.27))
  const wet = smoothstep(0.28, 0.49, damp).mul(vergeMix.oneMinus())
  // Damp compacted clay reflects the sky most strongly at grazing angles.
  const sheen = smoothstep(0.394, 0.55, damp).mul(hard).mul(vergeMix.oneMinus())
  const view = normalize(cameraPosition.sub(positionWorld))
  const glancing = view.y.abs().oneMinus().pow(4)
  const gleam = vec3(0.157, 0.218, 0.292).mul(sheen).mul(glancing).mul(cut.oneMinus())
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
  const hillside = downhill
    ? mix(
        shoulder.mul(vec3(1.25, 1.13, 0.88)),
        vec3(0.77, 0.84, 0.93),
        smoothstep(43, 91, road.x.abs().add(broad.mul(45))).mul(
          smoothstep(0.14, 0.42, slope).oneMinus(),
        ),
      )
    : shoulder
  const color = mix(lane, hillside, vergeMix).mul(cut.mul(-0.68).add(1).add(rim.mul(0.51)))
  let surface = color
  if (style !== 'original') {
    const scratch = texture(clods, road.mul(vec2(1.09, 0.172))).r
    const strokes = smoothstep(0.11, 0.32, scratch).mul(0.38).add(0.61)
    surface = color.mul(mix(vec3(0.84, 0.72, 0.68).mul(strokes), vec3(1), vergeMix))
  }
  return { color, surface, gleam }
}

export async function stageFloor(opponents = 0) {
  const mat = new T.MeshStandardNodeMaterial()
  const marks = tracks()
  const { color, surface, gleam } = await roadFinish(mat, marks)
  const world = positionWorld.xz
  const car = uniform(new T.Vector2()),
    axis = uniform(new T.Vector2())
  const clearance = uniform(0)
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
  const cast = downhill
    ? chassis.mul(grounded.mul(0.085).add(0.83)).mul(clearance.mul(-0.5).add(1))
    : chassis.mul(grounded.mul(0.37).add(0.49))
  const shade = cast.oneMinus().mul(patch.mul(0.81).oneMinus())
  // Mobile renders without a directional shadow map. Project the field's
  // contact patches in the same road pass so they follow every bank.
  const shadows = Array.from({ length: opponents }, () => uniform(new T.Vector4()))
  let contact = shade
  for (const runner of shadows) {
    const offset = world.sub(runner.xy)
    const forward = offset.dot(runner.zw)
    const side = offset.dot(vec2(runner.w, runner.z.negate()))
    const edge = vec2(forward.abs().sub(1.55), side.abs().sub(0.62)).max(0)
    contact = contact.mul(smoothstep(0.02, 0.74, edge.dot(edge)).mul(0.82).add(0.18))
  }
  mat.colorNode = surface.mul(contact)
  // A pair of soft rear-facing lobes. Use the same light field for dust
  // suspended behind the car, without adding two scene-wide point lights.
  const lamp = vec2(along.add(2.21).mul(0.51), across.sub(0.72))
  const beam = lamp.dot(lamp).mul(1.6).add(1).reciprocal()
  const spill = vec3(1, 0.032, 0.006)
    .mul(beam.mul(beam))
    .mul(smoothstep(1.7, 2.41, along.negate()))
    .mul(brake)
  const taillights = spill.mul(color).mul(0.42)
  mat.emissiveNode = style === 'original' ? taillights : gleam.add(taillights)
  const roadSurface = roadWindow(mat)
  return {
    road: roadSurface.root,
    mat,
    spill,
    update(b: RallyCar, rivals?: RallyCar[]) {
      for (const [i, shadow] of shadows.entries()) {
        const runner = rivals?.[i]
        if (!runner) shadow.value.set(1e4, 1e4, 0, -1)
        else {
          const p = position(runner.s, runner.r)
          shadow.value.set(p.x, p.z, Math.sin(runner.heading), -Math.cos(runner.heading))
        }
      }
      roadSurface.update(b.s)
      grounded.value = 1 - b.air
      brake.value = Number(b.braking)
      marks.update(b)
      const p = position(b.s, b.r)
      // Offset the soft underbody shadow during flight, including on
      // mobile devices without the directional shadow map.
      const gap = downhill ? Math.max(0, Math.min(5, b.y - ground(b.s, b.r))) : 0
      clearance.value = gap / 5
      car.value.set(p.x - gap * 0.38, p.z + gap * 0.82)
      axis.value.set(Math.sin(b.heading), -Math.cos(b.heading))
    },
  }
}

// Separate the mountain skyline from the sky to keep cloud motion and
// forward scattering live behind the photographic ridges.
export async function highlands() {
  const painted = style === 'painterly' || style === 'pixel'
  const image = await textures.loadAsync(painted ? illustrated('alpine') : panorama)
  image.colorSpace = T.SRGBColorSpace
  image.wrapS = T.MirroredRepeatWrapping
  const mat = new T.MeshBasicNodeMaterial({
    side: T.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  })
  const dir = normalize(positionGeometry)
  const x = atan(dir.x, dir.z.negate())
    .mul(painted ? -0.372 : -0.398)
    .add(painted ? 0.714 : 0.73)
  const y = asin(dir.y)
    .add(downhill ? 0.235 : 0)
    .mul(painted ? 1.29 : 1.23)
    .add(painted ? 0.387 : 0.322)
  const ridge = texture(skyline(), vec2(x, 0.5)).r
  const plate = texture(image, vec2(x, y))
  const rock = plate.rgb
  const haze = smoothstep(0.02, 0.36, dir.y).oneMinus().mul(0.48).add(0.085)
  mat.colorNode = mix(rock.mul(0.79), vec3(0.33, 0.44, 0.57), haze)
  mat.opacityNode = painted ? plate.a : smoothstep(-0.013, 0.047, y.sub(ridge)).oneMinus()
  const mesh = new T.Mesh(new T.SphereGeometry(1540, 58, 24), mat)
  mesh.renderOrder = -5
  return mesh
}
