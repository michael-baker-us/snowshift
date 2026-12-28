import * as T from 'three/webgpu'
import {
  normalWorld,
  normalView,
  mix,
  positionGeometry,
  texture,
  uv,
  vec3,
  smoothstep,
} from 'three/tsl'
import type { Air } from '../atmosphere/weather.ts'
import { reflection } from './materials.ts'

// The two Blender models share their albedo atlas with the spruces.
// The window trim stays matte while the glass catches the moving sky.
export function villageMaterial(atlas: T.Texture, peaks: T.Texture, detail: T.Texture, air: Air) {
  const mat = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
  const p = positionGeometry
  const sample = texture(atlas, uv()).rgb
  const c = p.y
    .greaterThan(-1.69)
    .and(uv().y.lessThan(0.48))
    .select(vec3(0.022, 0.019, 0.018), sample)
  const cabin = uv().y.greaterThan(0.48)
  const window = smoothstep(0.72, 0.94, c.r)
    .mul(smoothstep(0.14, 0.5, c.g))
    .mul(smoothstep(0.16, 0.48, c.b).oneMinus())
  const glass = smoothstep(0.18, 0.195, uv().y).mul(smoothstep(0.328, 0.35, uv().y).oneMinus())
  const lamp = cabin.select(window, 0)
  const flake = texture(detail, p.xy.add(p.z.mul(0.54)).mul(0.52)).r
  const snow = smoothstep(0.26, 0.71, c.b)
  const rim = normalView.z.abs().oneMinus().pow(3)
  const sky = reflection(peaks, atlas, p.x.mul(0.031), air)
  const tone = c.mul(cabin.select(0.711, 0.874)).mul(flake.mul(0.824).add(0.557))
  mat.roughnessNode = mix(snow.mul(0.29).add(0.54), 0.158, glass)
  mat.colorNode = tone.mul(0.61)
  const trim = normalWorld.x.mul(air.direction.x.mul(10).clamp(-1, 1)).mul(0.5).add(0.5).pow(4)
  mat.emissiveNode = tone
    .mul(air.diffuse.mul(0.621).add(air.solar.mul(air.sun).mul(0.272)))
    .add(vec3(1, 0.169, 0.009).mul(lamp).mul(air.lampStrength).mul(2.57))
    .add(sky.mul(glass).mul(rim.mul(0.12).add(0.01)))
    .add(
      vec3(1, 0.57, 0.284).mul(air.sun).mul(trim).mul(cabin.select(0.095, 0.241)).mul(flake.add(0.48)),
    )
  return mat
}
