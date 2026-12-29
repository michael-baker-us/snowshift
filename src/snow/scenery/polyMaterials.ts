import * as T from 'three/webgpu'
import {
  attribute,
  float,
  mix,
  normalFlat,
  normalView,
  normalWorld,
  positionGeometry,
  smoothstep,
  uv,
  vec3,
} from 'three/tsl'
import type { Air } from '../atmosphere/weather.ts'

// The forms keep their Blender material IDs, so all the lit windows,
// metalwork and timber of a chalet can still share one instanced draw.
export function polyMaterials(air: Air) {
  const tint = attribute('color', 'vec3')
  const is = (id: number) => float(uv().x.sub(id).abs().lessThan(0.25))
  const wood = is(1),
    snow = is(2),
    lamp = is(5),
    paint = is(6)
  const prop = new T.MeshLambertNodeMaterial({ side: T.DoubleSide })
  prop.normalNode = normalFlat
  prop.colorNode = mix(tint, vec3(0.79, 0.94, 1), snow)
  prop.emissiveNode = tint
    .mul(wood.mul(0.34).add(0.054))
    .add(vec3(2.1, 0.61, 0.104).mul(lamp).mul(air.lampStrength))
    .add(vec3(0.16, 0.29, 0.49).mul(snow).mul(air.powderTint))

  const coach = new T.MeshLambertNodeMaterial()
  coach.normalNode = normalFlat
  coach.colorNode = mix(tint, vec3(1, 0.069, 0.025), paint)
  coach.emissiveNode = coach.colorNode.mul(paint.mul(0.35).add(0.098))
  const glazing = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    opacity: 0.87,
  })
  const pane = positionGeometry.y.add(4).add(normalView.x.mul(0.48))
  const band = smoothstep(1.36, 1.4, pane)
  glazing.colorNode = mix(vec3(0.016, 0.035, 0.107), vec3(0.088, 0.301, 0.409), band)
    .mul(air.powderTint)
    .add(air.solar.mul(smoothstep(1.85, 1.92, pane)).mul(0.61))

  const bark = new T.MeshLambertNodeMaterial({ alphaTest: 0.4 })
  bark.colorNode = mix(tint, vec3(0.58, 0.785, 1), snow)
  const winterWood = bark.clone()
  const stone = new T.MeshLambertNodeMaterial({ alphaTest: 0.4, flatShading: true })
  const cap = smoothstep(0.39, 0.52, normalWorld.y)
  stone.colorNode = mix(vec3(0.063, 0.054, 0.119), vec3(0.74, 0.9, 1.08), cap)
  stone.emissiveNode = air.diffuse.mul(cap.mul(0.47).add(0.057))
  return { prop, coach, glazing, stone, bark, winterWood }
}
