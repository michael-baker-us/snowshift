import * as T from 'three/webgpu'
import {
  uniform,
  vec2,
  vec3,
  screenUV,
  interleavedGradientNoise,
  screenCoordinate,
  float,
  positionWorld,
  texture,
  smoothstep,
  mix,
} from 'three/tsl'
import { approach, random } from './pass.js'
import { WindField, openWind } from './wind.js'

// One wind field for the light, branches, drifting powder and mist. Sample in
// world space so a shadow continues across the slope as the camera moves.
export function weather() {
  const rng = random(76839)
  const pixels = Uint8Array.from({ length: 64 * 64 }, () => Math.floor(rng() * 256))
  const clouds = new T.DataTexture(pixels, 64, 64, T.RedFormat)
  clouds.wrapS = clouds.wrapT = T.RepeatWrapping
  clouds.minFilter = clouds.magFilter = T.LinearFilter
  clouds.needsUpdate = true
  const wind = uniform(0)
  const clock = uniform(0)
  const flow = new WindField()
  const point = positionWorld.xz.sub(vec2(wind, wind.mul(0.32)))
  const sample = (scale) => {
    const grid = point.mul(scale).add(vec2(12.3, 16.2))
    const f = grid.fract()
    const uv = grid
      .floor()
      .add(f.mul(f).mul(f.mul(-2).add(3)))
      .add(0.5)
      .div(64)
    return texture(clouds, uv).r
  }
  const sun = smoothstep(0.22, 0.72, sample(0.032).mul(0.72).add(sample(0.083).mul(0.28)))
  const light = mix(vec3(1.01, 0.91, 0.79), vec3(4.46, 2.94, 1.46), sun)
  const warmth = uniform(1)
  const porch = uniform(new T.Vector3(0, -999, 0))
  const lamp = uniform(new T.Vector3())
  const braking = uniform(0)
  const distance = positionWorld.sub(lamp)
  const spill = vec3(0.96, 0.068, 0.014)
    .mul(braking)
    .mul(smoothstep(0.18, 2.6, distance.dot(distance)).oneMinus())
  const sunUV = uniform(new T.Vector2())
  const aspect = uniform(1)
  const sunPoint = new T.Vector3()
  return {
    sun,
    light,
    wind,
    clock,
    flow,
    warmth,
    spill,
    porch,
    // Dither a short radial depth integral to let trees and gondolas break
    // the sun shafts. Reuse the scene depth instead of a second scene pass.
    shafts(depth, phone) {
      const ray = sunUV.sub(screenUV)
      const radius = ray.mul(vec2(aspect, 1)).length()
      const jitter = interleavedGradientNoise(screenCoordinate)
      const taps = phone ? 7 : 12
      let visible = float(0)
      for (let i = 0; i < taps; i++) {
        const uv = screenUV.add(ray.mul(jitter.add(i).div(taps)))
        const sky = smoothstep(0.9999, 1, depth.sample(uv).r)
        visible = visible.add(sky)
      }
      const halo = smoothstep(0.035, 0.54, radius).oneMinus()
      return vec3(0.29, 0.164, 0.067).mul(visible.div(taps)).mul(halo).mul(warmth.pow(3))
    },
    update(time, s, car, camera, sky, dt) {
      braking.value = car.visible ? s.brake * 0.43 + 0.044 : 0
      lamp.value.set(0, 0.38, 1.58).applyQuaternion(car.quaternion).add(car.position)
      // Accumulate travel so switching direction doesn't teleport cloud shadows.
      const reset = time < clock.value || clock.value === 0
      if (reset) wind.value = 0
      clock.value = time
      wind.value += openWind(0, 0, time, flow.condition) * dt
      const direct = sky.update(camera)
      const target = 0.61 + 0.45 * direct
      warmth.value = reset ? target : approach(warmth.value, target, 8, dt)
      camera.updateMatrixWorld()
      sunPoint.copy(sky.sun.value).multiplyScalar(300).add(camera.position).project(camera)
      sunUV.value.set(0.5 + sunPoint.x * 0.5, 0.5 - sunPoint.y * 0.5)
      aspect.value = camera.aspect
    },
  }
}
