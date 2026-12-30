import * as T from 'three/webgpu'
import {
  texture,
  output,
  renderGroup,
  uniform,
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
import type { Display } from '../rendering/renderer.ts'
import type { Air } from './weather.ts'
import type { Sky } from '../rendering/renderTypes.ts'
import type { Sled } from '../physics/sled.ts'
import { shadowRig, shadowRange } from '../rendering/shadows.ts'

export function createLighting(scene: T.Scene, display: Display, sky: Sky, air: Air) {
  const { renderer, style, mobile: phone, gpu } = display
  const manualDepth = phone && !gpu
  const facing = normalize(positionWorld.sub(cameraPosition)).dot(sky.sun)
  const haze = smoothstep(0.81, 1, facing).pow(3)
  const styled = style !== 'original'
  const key = new T.Vector3()
  // Fog runs in every opaque pass. Share the shader across styles and
  // vary the sun halo, density and quadratic falloff through scene data.
  const profile = uniform(
    new T.Vector3(styled ? 0.18 : 1, style === 'poly' ? 1.38 : 1, style === 'miniature' ? 0.53 : 0),
  ).setGroup(renderGroup)
  const fogTint = blend(air.fog, air.haze, haze.mul(air.warmth).mul(profile.x))
  const overhead = uniform(0).setGroup(renderGroup)
  // In the isometric view the camera can be 60 m above the skier. The
  // valley fog lies along the trail, not between the lens and the rider.
  const rider = uniform(new T.Vector2()).setGroup(renderGroup)
  const alongTrail = positionWorld.xz.sub(rider).mul(air.fogDensity)
  const valley = alongTrail.dot(alongTrail).mul(-1.35).exp().oneMinus()
  const depth = blend(densityFogFactor(air.fogDensity.mul(profile.y)), valley, overhead)
  // Keep the gold edge of the nearest trees visible through valley mist.
  scene.fogNode = fog(fogTint, depth.mul(depth.sub(1).mul(profile.z).add(1)))
  // Reflective tape is readable one bend ahead in a whiteout. Preserve
  // the same fog colour, overhead projection and distant extinction.
  const signal = air.fogDensity.mul(profile.y).min(0.026)
  const offset = positionWorld.xz.sub(rider).mul(air.fogDensity.min(0.026))
  const valleySignal = offset.dot(offset).mul(-1.35).exp().oneMinus()
  const veil = blend(densityFogFactor(signal), valleySignal, overhead)
  air.markerOutput = vec4(
    blend(output.rgb, fogTint, veil.mul(veil.sub(1).mul(profile.z).add(1))),
    output.a,
  )
  const light = new T.DirectionalLight(0xffd096, 3.35)
  Object.assign(light, { colorNode: air.light })
  light.castShadow = true
  const size = display.limited ? 768 : display.compact ? 1024 : 2048
  const aimShadow = shadowRig(light, size)
  light.shadow.normalBias = 0.038
  light.shadow.bias = -0.00014
  light.shadow.radius = style === 'miniature' ? 2.55 : 2.1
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
    const distance = smoothstep(shadowRange.full, shadowRange.end, ahead).mul(overhead.oneMinus())
    return blend(shadow, 1, rim.max(distance))
  }
  air.shadowFade = (shadow = float(1)) => {
    return shadowFade(shadow, lightShadowMatrix(light).mul(vec4(positionWorld, 1)))
  }
  // Sample the existing sun shadow when the spray first enters the scene.
  // The fallback on mobile uses manual comparison, like the opaque pass.
  const sunVisibility = (radius: number) =>
    Fn(() => {
      const map = light.shadow.map?.depthTexture
      if (!map) return air.sun
      const coord = lightShadowMatrix(light).mul(vec4(positionWorld, 1))
      const uv = vec2(coord.x, coord.y.oneMinus())
      const z = coord.z.sub(0.00048)
      const read = (offset: T.Node<'vec2'>) => {
        const shadow = texture(map, uv.add(offset))
        // Depth comparison returns a scalar for either sampler.
        const comparison: T.Node = manualDepth ? step(z, shadow.r) : shadow.compare(z)
        return comparison as T.Node<'float'>
      }
      let visible = read(vec2(0))
      if (radius) {
        // Sample a wider footprint on the snow. Translucent flock scatters
        // light beneath the silhouette of the branches and small tufts.
        const taps = phone ? 4 : 8
        for (let i = 0; i < taps; i++) {
          const t = i * 2.4
          const r = (Math.sqrt((i + 0.5) / taps) * radius) / 64
          visible = visible.add(read(vec2(Math.cos(t) * r, Math.sin(t) * r * 0.68)))
        }
        visible = visible.div(taps + 1)
      }
      const bounce = radius ? 0.114 : 0.21
      return air.sun.mul(
        shadowFade(visible, coord)
          .mul(1 - bounce)
          .add(bounce),
      )
    })()
  air.direct = sunVisibility(0)
  air.powderLight = style === 'miniature' ? sunVisibility(0.405) : air.direct
  const fill = new T.HemisphereLight()
  scene.add(light, light.target, fill)

  return function updateLighting(
    time: number,
    s: Sled,
    machine: T.Object3D,
    camera: T.PerspectiveCamera,
    dt: number,
    isometric: boolean,
  ) {
    overhead.value = Number(isometric)
    rider.value.set(s.x, -s.d)
    key.copy(sky.sun.value)
    // Open up the angle of the key on the portrait slope so cast
    // shadows separate from ski tracks, following the sun across noon.
    if (isometric) {
      key.x += 0.54
      key.y = Math.max(0.91, key.y)
      key.normalize()
    } else if (styled) {
      key.x *=
        1 +
        (style === 'miniature' ? 3.94 : style === 'poly' ? 2.15 : 0.26) *
          Math.min(1, camera.aspect ** -2 * 0.42)
      key.normalize()
    }
    aimShadow(s, key)
    air.update(time, s, machine, camera, sky, dt)
    const { x, y, z } = air.diffuse.value
    fill.color.setRGB(x, y, z)
    // At night the sky palette already accounts for the loss of daylight.
    // Keep enough bounced blue light to read the trail between strikes.
    const stormShade = 0.41 * air.conditions.storm * (1 - air.night.value)
    fill.color.multiplyScalar(1 - stormShade).addScalar(air.conditions.flash * 0.92)
    fill.groundColor.copy(fill.color).multiplyScalar(0.46)
    fill.intensity = 1.12 - 0.13 * air.warmth.value
    return light
  }
}
