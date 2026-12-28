import * as T from 'three/webgpu'
import {
  cameraPosition,
  float,
  normalWorldGeometry,
  normalize,
  positionWorld,
  smoothstep,
  uniform,
  uv,
  vec3,
} from 'three/tsl'
import type { Atmosphere } from './sky.ts'
import { beacon, rangeLight, ledge } from './headlands.ts'
import { islands } from './chart.ts'
import { clamp } from '../shared/math.ts'

const source = (x: number, y: number, z: number) => uniform(new T.Vector3(x, y, z))

// Intersect the beam with tall headlands, refining each candidate radius
// against the same polar outline used by navigation. No extra shadow pass.
export function beamReach(origin: T.Vector3, dir: T.Vector3) {
  let reach = 315
  for (const p of islands) {
    if (p.high < origin.y + reach * Math.min(0, dir.y)) continue
    const dx = p.x - origin.x,
      dz = p.z - origin.z
    const along = dx * dir.x + dz * dir.z
    const across = dx * dir.z - dz * dir.x
    if (along <= 0 || along - p.radius * 1.25 > reach || Math.abs(across) > p.radius * 1.25) continue
    const half = Math.sqrt((1.25 * p.radius) ** 2 - across * across)
    const end = Math.min(reach, along + half)
    for (let t = Math.max(0, along - half); t < end; t += 1.5) {
      const x = dir.x * t - dx,
        z = dir.z * t - dz
      const a = Math.atan2(z, x)
      const h = origin.y + t * dir.y
      if (h > p.high || Math.hypot(x, z) > ledge(p, a, h / p.high).radius) continue
      reach = t
      break
    }
  }
  return Math.max(1, reach)
}

function halo(scene: T.Scene, location: T.Vector3, color: T.Node<'vec3'>, size: number) {
  const material = new T.SpriteNodeMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const r = uv().sub(0.5).length()
  const bloom = r.mul(-10).exp().mul(0.54).add(r.mul(-39).exp().mul(4))
  material.colorNode = color
  material.opacityNode = bloom.mul(smoothstep(0.36, 0.5, r).oneMinus())
  const sprite = new T.Sprite(material)
  sprite.position.copy(location)
  sprite.scale.setScalar(size)
  sprite.renderOrder = 6
  scene.add(sprite)
  return sprite
}

// Shade the chord through a tapered volume instead of painting its sides.
// The housing, sweeping light on stone and water use one optical axis.
function shaft(
  scene: T.Scene,
  lamp: T.Node<'vec3'>,
  axis: T.Node<'vec3'>,
  intensity: T.Node<'vec3'>,
  length: T.Node<'float'>,
  styled: boolean,
) {
  const shape = new T.CylinderGeometry(0.92, 24, 315, 36, 1, false)
  shape.translate(0, -157.5, 0)
  shape.rotateX(-Math.PI / 2)
  const mat = new T.MeshBasicNodeMaterial({
    side: T.BackSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    fog: false,
  })
  const ray = normalize(positionWorld.sub(cameraPosition))
  const from = cameraPosition.sub(lamp)
  const alignment = ray.dot(axis)
  const t = from
    .dot(axis)
    .sub(from.dot(ray).mul(alignment))
    .div(alignment.mul(alignment).oneMinus().max(0.0001))
    .clamp(0, length)
  const centre = axis.mul(t).sub(from)
  const distance = centre.sub(ray.mul(centre.dot(ray).max(0))).length()
  const width = t.mul(0.057).add(0.86)
  const radial = distance.div(width)
  const core = radial.mul(radial).mul(-3.7).exp()
  const falloff = smoothstep(0.63, 1, t.div(length)).oneMinus().mul(t.mul(-0.009).exp())
  mat.colorNode = intensity
  mat.opacityNode = core
    .mul(falloff)
    .mul(smoothstep(0, 3, t))
    .mul(float(styled ? 0.35 : 0.14).add(alignment.abs().pow(6).mul(0.19)))
  const mesh = new T.Mesh(shape, mat)
  mesh.renderOrder = 4
  scene.add(mesh)
  return mesh
}

export function coastalLights(
  scene: T.Scene | null,
  air: Atmosphere,
  sunlight: T.Node<'float'>,
  styled = false,
) {
  const main = source(beacon.x, beacon.high + 23.32, beacon.z)
  const range = source(rangeLight.x, rangeLight.high + 12.97, rangeLight.z)
  const deck = source(0, 0, 0)
  const axis = source(0, 0, 1)
  const reach = uniform(300)
  const gain = uniform(1)
  const flash = uniform(0)
  const visible = uniform(1)
  const rangeVisible = uniform(1)
  const warm = styled ? vec3(1.32, 0.72, 0.26) : vec3(1, 0.73, 0.39)
  const red = vec3(1, 0.065, 0.018)
  const toward = normalize(cameraPosition.sub(main))
  const direct = smoothstep(0.978, 0.9998, toward.xz.normalize().dot(axis.xz.normalize()))
  const strength = gain.mul(direct.mul(3.7).add(0.83))
  const beam =
    scene && shaft(scene, main, axis, warm.mul(gain).mul(air.storm.mul(0.52).add(0.8)), reach, styled)
  beam?.position.copy(main.value)
  const glare = scene && halo(scene, main.value, warm.mul(strength), 25)
  const marker = scene && halo(scene, range.value, red.mul(flash), 15)
  const station = new T.Vector3(beacon.x + 7.45, beacon.high + 2, beacon.z + 4.2)
  if (scene) halo(scene, station, warm.mul(gain).mul(0.37), 10)
  const cottage = source(station.x, station.y, station.z)
  const sweep = positionWorld.sub(main)
  const distance = sweep.length().max(1)
  const incidence = normalize(sweep).dot(axis)
  const spot = smoothstep(0.993, 0.999, incidence)
    .mul(normalWorldGeometry.dot(normalize(sweep).negate()).max(0))
    .mul(smoothstep(0.96, 1.16, distance.div(reach)).oneMinus())
    .mul(distance.mul(-0.008).exp())
  const spill = (source: T.Node<'vec3'>) => positionWorld.sub(source).length().mul(-0.24).exp()
  const rockLight = warm
    .mul(spot.mul(3.6).add(spill(cottage).mul(2.8)))
    .mul(gain)
    .add(red.mul(spill(range).mul(flash).mul(3)))
  const clipping = uniform(-100)
  const aboveWater = positionWorld.y.greaterThan(clipping)
  const mirror = uniform(new T.Matrix4())
  // Estimate the angular width of each reflected lamp over the wave facets.
  // A surface point must be between the source and the eye. The footprint
  // shortens as the camera rises, and ripples break it into narrow glints.
  function reflections(v: T.Node<'vec3'>, normal: T.Node<'vec3'>, grain: T.Node<'float'>) {
    function path(light: T.Node<'vec3'>, rough: number) {
      const delta = light.sub(positionWorld)
      const incident = normalize(delta)
      const half = normalize(incident.add(v))
      const slope = normal.dot(half).max(0)
      const mismatch = half.xz.length()
      const spread = mismatch
        .mul(mismatch)
        .mul(-1 / (rough * rough))
        .exp()
      const broken = slope.pow(66).mul(1.65).add(slope.pow(12).mul(0.24)).mul(grain.mul(1.4).add(0.26))
      return broken.mul(spread).mul(delta.length().mul(-0.0048).exp())
    }
    return warm
      .mul(path(main, 0.25).mul(strength).mul(visible).mul(0.59))
      .add(red.mul(path(range, 0.21)).mul(flash).mul(rangeVisible).mul(0.48))
      .add(vec3(1, 0.44, 0.13).mul(path(deck, 0.31)).mul(gain).mul(0.38))
  }

  const target = new T.Vector3()
  function update(
    time: number,
    day: number,
    ship: T.Object3D,
    eye: T.Vector3,
    hull: { cabin: number; length: number },
  ) {
    gain.value = 0.45 + (1 - day) * 1.55 + air.storm.value * 0.32
    if (!beam || !glare || !marker) return
    const angle = time * 0.53 + (styled ? 0.68 : 1.05)
    axis.value.set(Math.sin(angle), -0.048, Math.cos(angle)).normalize()
    reach.value = beamReach(main.value, axis.value)
    beam.scale.set(1, 1, Math.min(1, (reach.value + 1) / 315))
    beam.lookAt(target.copy(main.value).add(axis.value))
    flash.value = gain.value * (0.066 + 1.7 * Math.max(0, Math.cos(time * 2.18)) ** 12)
    deck.value
      .set(0, 4.3 * hull.cabin, 5.1 * hull.length)
      .applyQuaternion(ship.quaternion)
      .add(ship.position)
    // Move glow sprites toward the eye to avoid self-occlusion by the lens.
    for (const [sprite, origin] of [
      [glare, main.value],
      [marker, range.value],
    ] as const) {
      target.subVectors(eye, origin)
      sprite.position.copy(origin).addScaledVector(target.normalize(), 2.34)
    }
    for (const [lamp, visibility] of [
      [main, visible],
      [range, rangeVisible],
    ] as const) {
      target.subVectors(eye, lamp.value)
      target.y = 0
      const distance = target.length()
      visibility.value = clamp((beamReach(lamp.value, target.normalize()) - distance + 10) / 15, 0, 1)
    }
  }
  return {
    sunlight,
    rockLight,
    aboveWater,
    clipping,
    mirror,
    reflections,
    strength,
    flash,
    gain,
    red,
    warm,
    update,
  }
}
export type Lights = ReturnType<typeof coastalLights>
