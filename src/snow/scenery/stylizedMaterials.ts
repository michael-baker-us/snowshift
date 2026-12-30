import { strata } from './strata.ts'
import { inPrism, mountain } from '../terrain/park.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { pigment } from './pigment.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraWorldMatrix,
  float,
  mix,
  normalFlat,
  normalView,
  normalWorld,
  positionGeometry,
  smoothstep,
  uv,
  texture,
  vec2,
  vec3,
} from 'three/tsl'
import type { Air } from '../atmosphere/weather.ts'

// The forms keep their Blender material IDs, so all the lit windows,
// metalwork and timber of a chalet can still share one instanced draw.
export function stylizedMaterials(air: Air, detail: T.Texture, style: ArtStyle) {
  const poly = style === 'poly'
  const pixel = style === 'pixel'
  const felt = style === 'miniature'
  const tint = attribute('color', 'vec3')
  const is = (id: number) => float(uv().x.sub(id).abs().lessThan(0.25))
  const wood = is(1),
    snow = is(2),
    lamp = is(5),
    paint = is(6)
  const prop = new T.MeshLambertNodeMaterial({ side: T.DoubleSide })
  if (!felt) prop.normalNode = normalFlat
  const enamel = pigment(style, detail, tint)
  const frost = felt ? vec3(0.93, 0.88, 0.84) : vec3(0.79, 0.94, 1)
  prop.colorNode = mix(enamel, frost, snow)
  prop.emissiveNode = enamel
    .mul(wood.mul(0.34).add(0.054))
    .add(vec3(2.1, 0.61, 0.104).mul(lamp).mul(air.lampStrength))
    .add(vec3(0.16, 0.29, 0.49).mul(snow).mul(air.powderTint))

  const coach = new T.MeshLambertNodeMaterial()
  coach.normalNode = normalFlat
  const vermilion = pixel ? vec3(0.97, 0.041, 0.093) : vec3(1, 0.069, 0.025)
  coach.colorNode = pigment(style, detail, mix(tint, vermilion, paint))
  coach.emissiveNode = coach.colorNode.mul(paint.mul(0.35).add(0.098))
  const glazing = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    opacity: 0.87,
  })
  const pane = positionGeometry.y.add(4).add(normalView.x.mul(0.48))
  const band = smoothstep(1.36, poly || pixel ? 1.4 : 1.68, pane)
  glazing.colorNode = mix(vec3(0.016, 0.035, 0.107), vec3(0.088, 0.301, 0.409), band)
    .mul(air.powderTint)
    .add(air.solar.mul(smoothstep(1.85, 1.92, pane)).mul(0.61))

  const bark = new T.MeshLambertNodeMaterial({ alphaTest: 0.4 })
  bark.colorNode = mix(enamel, vec3(0.58, 0.785, 1), snow)
  const winterWood = bark.clone()
  const stone = new T.MeshLambertNodeMaterial({ alphaTest: 0.4, flatShading: poly || pixel })
  // Rock vertex red stores snow exposure, green stores height.
  // Cut an irregular snow lip, edged by the darker seam below it.
  const p = positionGeometry
  const patch = texture(detail, vec2(p.x.add(p.z), p.y.mul(2.1)).mul(0.15)).r
  const exposure = tint.r.add(patch.sub(0.5).mul(felt ? 0.28 : 0.53))
  const cap = poly
    ? smoothstep(0.39, 0.52, normalWorld.y)
    : smoothstep(felt ? 0.32 : 0.47, pixel ? 0.49 : 0.6, exposure)
  const seam = smoothstep(0.22, 0.47, exposure).mul(cap.oneMinus())
  const slate = mix(vec3(0.036, 0.028, 0.072), vec3(0.18, 0.213, 0.294), tint.g).mul(
    seam.mul(-0.48).add(1),
  )
  const trial = inPrism || mountain === 'crown'
  const rock =
    trial && !poly
      ? strata(style, detail).stone.mul(tint.g.mul(0.48).add(0.53)).mul(seam.mul(-0.42).add(1))
      : poly
        ? vec3(0.063, 0.054, 0.119)
        : slate
  stone.colorNode = pigment(style, detail, mix(rock, felt ? frost : vec3(0.74, 0.9, 1.08), cap))
  stone.emissiveNode = air.diffuse.mul(cap.mul(0.47).add(0.057))
  if (trial && poly) {
    stone.normalNode = normalFlat
    const facing = normalFlat.transformDirection(cameraWorldMatrix)
    const cut = mix(vec3(0.043, 0.07, 0.19), vec3(0.22, 0.29, 0.47), facing.x.mul(0.5).add(0.5))
    const snowFace = smoothstep(0.41, 0.47, facing.y)
    stone.colorNode = mix(cut, vec3(0.79, 0.94, 1), snowFace)
    stone.emissiveNode = air.diffuse.mul(snowFace.mul(0.23).add(0.028))
  }
  return { prop, coach, glazing, stone, bark, winterWood }
}
