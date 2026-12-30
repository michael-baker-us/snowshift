import type { NodeMaterial } from 'three/webgpu'
import {
  cameraPosition,
  interleavedGradientNoise,
  positionWorld,
  screenCoordinate,
  smoothstep,
  uniform,
} from 'three/tsl'
import type { Air } from '../atmosphere/weather.ts'

// Sample the same crosswind as the rider once per frame. Give the material
// some inertia when entering tree cover or changing the wind setting.
export function markerWeather(
  material: NodeMaterial,
  air: Air,
  fadeStart: number,
  fadeEnd: number,
) {
  if (air.markerOutput) {
    material.fog = false
    material.outputNode = air.markerOutput
  }
  material.receivedShadowNode = air.shadowFade
  // Cull the back of a passing sign before it can fill the chase view.
  const distance = positionWorld.sub(cameraPosition).length()
  const opacity = smoothstep(3.5, 5.6, distance).mul(
    smoothstep(fadeStart, fadeEnd, distance).oneMinus(),
  )
  material.maskNode = opacity.greaterThan(interleavedGradientNoise(screenCoordinate))
  const gust = uniform(0)
  let previous = -1
  function update(x: number, d: number) {
    const now = air.clock.value
    const delta = now - previous
    const target = Math.tanh(air.flow.at(x, d, 3) * 0.19)
    gust.value += (target - gust.value) * (previous < 0 || delta < 0 ? 1 : 1 - Math.exp(-6 * delta))
    previous = now
  }
  return { gust, update }
}
