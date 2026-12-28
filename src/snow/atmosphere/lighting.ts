import * as T from 'three/webgpu'
import {
  texture,
  float,
  Fn,
  lightShadowMatrix,
  step,
  vec2,
  vec4,
  positionWorld,
  cameraPosition,
  fog,
  densityFogFactor,
  normalize,
  smoothstep,
  mix as blend,
} from 'three/tsl'
import type { Display } from '../../shared/renderer.ts'
import type { Air } from './weather.ts'
import type { Sky } from '../renderTypes.ts'
import type { Sled } from '../physics.ts'
import { shadowRig, shadowRange } from '../shadows.ts'

export function createLighting(scene: T.Scene, display: Display, sky: Sky, air: Air) {
  const { renderer, mobile: phone, gpu } = display
  const manualDepth = phone && !gpu
  const facing = normalize(positionWorld.sub(cameraPosition)).dot(sky.sun)
  const haze = smoothstep(0.81, 1, facing).pow(3)
  scene.fogNode = fog(blend(air.fog, air.haze, haze.mul(air.warmth)), densityFogFactor(air.fogDensity))
  const light = new T.DirectionalLight(0xffd096, 3.35)
  Object.assign(light, { colorNode: air.light })
  light.castShadow = true
  const size = display.lite ? 1024 : 2048
  const aimShadow = shadowRig(light, size)
  light.shadow.normalBias = 0.038
  light.shadow.bias = -0.00014
  light.shadow.radius = 2.1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = manualDepth ? T.BasicShadowMap : T.PCFShadowMap
  if (manualDepth) {
    // Avoid hardware depth comparison on the WebGL fallback in mobile Safari.
    light.shadow.filterNode = ({ depthTexture, shadowCoord }) => {
      Object.assign(depthTexture, { compareFunction: null })
      const pixel = shadowCoord.xy.mul(size).sub(0.5)
      const blendXY = pixel.fract()
      const test = (u: number, v: number) =>
        step(
          shadowCoord.z,
          texture(
            depthTexture,
            pixel
              .floor()
              .add(vec2(0.5 + u, 0.5 + v))
              .div(size),
          ).r,
        )
      return blend(
        blend(test(0, 0), test(1, 0), blendXY.x),
        blend(test(0, 1), test(1, 1), blendXY.x),
        blendXY.y,
      )
    }
  }
  // Taper shadows inside the moving light frustum. Otherwise an entire
  // tree shadow can appear as the edge of the shadow map crosses the run.
  const shadowFade = (shadow: T.Node<'float'>, coord: T.Node<'vec4'>) => {
    const edge = coord.xy.sub(0.5).abs()
    const rim = smoothstep(0.34, 0.49, edge.x.max(edge.y))
    const ahead = cameraPosition.z.sub(positionWorld.z)
    const distance = smoothstep(shadowRange.full, shadowRange.end, ahead)
    return blend(shadow, 1, rim.max(distance))
  }
  air.shadowFade = (shadow = float(1)) => {
    return shadowFade(shadow, lightShadowMatrix(light).mul(vec4(positionWorld, 1)))
  }
  // Sample the existing sun shadow when the spray first enters the scene.
  // The fallback on mobile uses manual comparison, like the opaque pass.
  air.direct = Fn(() => {
    const map = light.shadow.map?.depthTexture
    if (!map) return air.sun
    const coord = lightShadowMatrix(light).mul(vec4(positionWorld, 1))
    const uv = vec2(coord.x, coord.y.oneMinus())
    const z = coord.z.sub(0.00048)
    const shadow = texture(map, uv)
    // A depth comparison produces one visibility value, even though
    // the generic texture declaration preserves the input channel count.
    const comparison: T.Node = manualDepth ? step(z, shadow.r) : shadow.compare(z)
    const visible = comparison as T.Node<'float'>
    return air.sun.mul(shadowFade(visible, coord).mul(0.79).add(0.21))
  })()
  const fill = new T.HemisphereLight()
  scene.add(light, light.target, fill)

  return function updateLighting(
    time: number,
    s: Sled,
    car: T.Object3D,
    camera: T.PerspectiveCamera,
    dt: number,
  ) {
    aimShadow(s, sky.sun.value)
    air.update(time, s, car, camera, sky, dt)
    const { x, y, z } = air.diffuse.value
    fill.color.setRGB(x, y, z)
    fill.color.multiplyScalar(1 - 0.41 * air.conditions.storm).addScalar(air.conditions.flash * 0.92)
    fill.groundColor.copy(fill.color).multiplyScalar(0.46)
    fill.intensity = 1.12 - 0.13 * air.warmth.value
  }
}
