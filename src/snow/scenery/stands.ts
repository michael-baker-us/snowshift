import { venueBatch, venueFade, type ParkView } from './venueBatch.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { pigment } from './pigment.ts'
import { modelMesh } from '../rendering/models.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Position } from '../types.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  uv,
  uniform,
  vec3,
  sin,
  varying,
  float,
  normalWorldGeometry,
  normalFlat,
  smoothstep,
  positionLocal,
  positionWorld,
  cameraPosition,
  screenCoordinate,
  interleavedGradientNoise,
} from 'three/tsl'
import { galleries, parkHeight, parkLength, towers as fixtures } from '../terrain/park.ts'
import { shadowRange } from '../rendering/shadows.ts'

// The two banks repeat every 72 m. Evaluate the nearest of each at
// vertices, with zero irradiance before the next bank takes over. This
// keeps the cost independent of draw distance and screen resolution.
export function floodLight(air?: Air) {
  if (!air) return vec3(0)
  let sum: T.Node<'float'> = float(0)
  for (const { x, d } of fixtures) {
    const along = positionWorld.z
      .negate()
      .sub(d)
      .div(parkLength)
      .add(0.5)
      .fract()
      .sub(0.5)
      .mul(parkLength)
    const height = positionWorld.z
      .add(along)
      .mul(0.315)
      .add(parkHeight(x, 0) + 12.2)
    const ray = vec3(float(x).sub(positionWorld.x), height.sub(positionWorld.y), along)
    const axis = vec3(Math.sign(x) * 0.66, 0.62, -0.42)
    const dir = ray.normalize()
    const beam = smoothstep(0.43, 0.94, dir.dot(axis))
    const cosine = dir.dot(normalWorldGeometry).mul(0.8).add(0.2).clamp()
    const range = smoothstep(128, 1089, ray.dot(ray)).oneMinus().pow(2)
    sum = sum.add(beam.mul(cosine).mul(range))
  }
  return vec3(0.73, 0.86, 1).mul(varying(sum)).mul(air.night.mul(0.81).add(0.036)).mul(air.park)
}

// Dither out beyond the playable line and clear the view between the
// chase camera and the rider. Fade the casters independently of the eye.
export function venueMaterial(
  air: Air,
  origin: T.Node<'float'>,
  config: T.MeshStandardNodeMaterialParameters,
) {
  const material = new T.MeshStandardNodeMaterial(config)
  const distance = cameraPosition.z.sub(positionWorld.z)
  const noise = interleavedGradientNoise(screenCoordinate)
  const behind = positionWorld.z.sub(origin)
  material.maskNode = smoothstep(125, venueFade.ahead, distance)
    .max(smoothstep(0.7, venueFade.behind, behind))
    .lessThanEqual(noise)
  material.maskShadowNode = smoothstep(
    shadowRange.casterFull,
    shadowRange.casterEnd,
    behind.negate(),
  ).lessThanEqual(noise)
  material.receivedShadowNode = air.shadowFade
  return material
}

export function stands(
  scene: T.Object3D,
  air: Air,
  origin: T.Node<'float'>,
  models: T.Object3D,
  environment: T.Texture,
  style: ArtStyle,
  detail: T.Texture,
) {
  const mat = venueMaterial(air, origin, { envMap: environment, envMapIntensity: 0.64 })
  const color = pigment(style, detail, attribute('color', 'vec3'))
  if (style === 'poly' || style === 'pixel') mat.normalNode = normalFlat
  // Blender bakes local occlusion into the vertex colours. UV.x identifies
  // galvanized steel, bulbs and fans. UV.y sets the weight above the boots.
  const kind = uv().x
  const metal = kind.sub(3).abs().lessThan(0.1)
  const light = kind.sub(5).abs().lessThan(0.1)
  const fan = kind.greaterThanEqual(9)
  const phase = kind.fract().mul(6.283)
  const beat = air.clock.mul(phase.mul(0.25).add(4.5)).add(phase)
  const cheer = uniform(0)
  const sway = fan.select(uv().y, 0)
  const wave = sin(beat).mul(cheer.mul(0.067).add(0.028))
  mat.positionNode = positionLocal.add(
    vec3(wave, wave.add(0.064).mul(cheer), wave.mul(0.58)).mul(sway),
  )
  mat.colorNode = color
  const realistic = style === 'original'
  mat.roughnessNode = metal.select(realistic ? 0.38 : 0.72, 0.86)
  mat.metalnessNode = metal.select(realistic ? 0.63 : 0.16, 0)
  const power = air.night.mul(5.2).add(air.cover.mul(1.7)).add(0.72)
  mat.emissiveNode = color.mul(
    light.select(power, fan.select(air.night.mul(0.095).add(0.046), 0.018)),
  )
  const slots = 4
  function batch(name: string) {
    return venueBatch(
      scene,
      modelMesh(models, name).geometry,
      mat,
      2 * slots,
      modelMesh(models, name + 'Far').geometry,
    )
  }
  const towers = batch('Floodlight')
  const seats = batch('Gallery')

  // Depth-tested forward scatter around the lamps. Render after opaque
  // geometry so branches and athletes can silhouette against the glow.
  const glow = new T.MeshBasicNodeMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const dist = cameraPosition.z.sub(positionWorld.z)
  const radius = uv().sub(0.5).length().mul(2)
  const falloff = smoothstep(0, 1, radius).oneMinus().pow(4)
  const visibility = smoothstep(3, 15, dist).mul(smoothstep(80, 155, dist).oneMinus())
  glow.colorNode = vec3(0.65, 0.82, 1)
  glow.opacityNode = falloff
    .mul(visibility)
    .mul(air.night.mul(0.49).add(air.hazeAmount.mul(0.18)).add(0.051))
  const halos = new T.InstancedMesh(new T.PlaneGeometry(14, 10), glow, 2 * slots)
  halos.frustumCulled = false
  scene.add(halos)
  const matrix = new T.Matrix4()
  let previous: number
  let count = 0
  function layout(start: number) {
    const index = Math.floor((start - 16) / parkLength)
    count = 0
    let lamps = 0
    for (let i = 0; i < slots; i++) {
      const base = (index + i) * parkLength
      for (const { x, d } of galleries(index + i)) {
        if (base + d < start - 16 || base + d > start + 198) continue
        const y = parkHeight(x, d + base)
        seats.set(
          count++,
          matrix.makeRotationY((-Math.sign(x) * Math.PI) / 2).setPosition(x, y, -base - d),
        )
      }
      for (let j = 0; j < 2; j++) {
        const { x, d: local } = fixtures[j],
          side = Math.sign(x),
          d = base + local
        if (d < start - 16 || d > start + 198) continue
        const y = parkHeight(x, d)
        towers.set(lamps, matrix.makeRotationY(-side * 0.63).setPosition(x, y, -d))
        halos.setMatrixAt(lamps++, matrix.makeTranslation(x - side * 0.46, y + 12.2, -d + 1.13))
      }
    }
    halos.count = lamps
    halos.instanceMatrix.needsUpdate = true
  }
  return (sled: Position, view: ParkView) => {
    cheer.value = smoothstepCheer(sled)
    const start = Math.floor(sled.d / 8) * 8
    if (previous !== start) {
      previous = start
      layout(start)
    }
    towers.update(halos.count, sled.d, view)
    seats.update(count, sled.d, view)
  }
}

function smoothstepCheer(sled: Position) {
  return T.MathUtils.smoothstep(sled.y - parkHeight(sled.x, sled.d), 0.35, 2.1)
}
