import type { Sky } from '../rendering/renderTypes.ts'
import type { Sled } from '../physics/sled.ts'
import type { WeatherMode } from './conditions.ts'
import * as T from 'three/webgpu'
import {
  renderGroup,
  uniform,
  vec2,
  vec3,
  screenUV,
  interleavedGradientNoise,
  screenCoordinate,
  float,
  positionWorld,
  smoothstep,
} from 'three/tsl'
import { Conditions } from './conditions.ts'
import { approach, unit } from '../../shared/math.ts'
import { WindField, openWind } from './wind.ts'

interface Lighting {
  sun: T.Node<'float'>
  lampStrength: T.Node<'float'>
  direct: T.Node<'float'>
  powderLight: T.Node<'float'>
  powderTint: T.Node<'vec3'>
  light: T.Node<'vec3'>
  solar: T.Node<'vec3'>
  fog: T.Node<'vec3'>
  haze: T.Node<'vec3'>
  diffuse: T.UniformNode<'vec3', T.Vector3>
  direction: T.UniformNode<'vec3', T.Vector3>
  dye?: T.Texture
  markerOutput?: T.Node<'vec4'>
  reflectedSky: (ray: T.Node<'vec3'>, peaks: T.Node<'vec3'>) => T.Node<'vec3'>
  shadowFade: (shadow?: T.Node<'float'>) => T.Node<'float'>
}
export type Air = ReturnType<typeof weather>
export function weather(conditions = new Conditions()) {
  // These values stay fixed across all objects in a render pass. A
  // shared group avoids uploading them separately for every draw.
  const cover = uniform(0).setGroup(renderGroup),
    clear = uniform(0).setGroup(renderGroup),
    haze = uniform(0).setGroup(renderGroup),
    storm = uniform(0).setGroup(renderGroup)
  const flash = uniform(0).setGroup(renderGroup),
    strikeX = uniform(0).setGroup(renderGroup),
    variant = uniform(new T.Vector2()).setGroup(renderGroup)
  const fogDensity = uniform(0.00665).setGroup(renderGroup)
  let velocity = 0
  const wind = uniform(0).setGroup(renderGroup)
  const clock = uniform(0).setGroup(renderGroup)
  const flow = new WindField()
  const warmth = uniform(1).setGroup(renderGroup)
  const porch = uniform(new T.Vector4(0, 0, 0, 0)).setGroup(renderGroup)
  const lamp = uniform(new T.Vector3()).setGroup(renderGroup)
  const braking = uniform(0).setGroup(renderGroup)
  const distance = positionWorld.sub(lamp)
  const spill = vec3(0.96, 0.068, 0.014)
    .mul(braking)
    .mul(smoothstep(0.18, 2.6, distance.dot(distance)).oneMinus())
  const sunUV = uniform(new T.Vector2()).setGroup(renderGroup)
  const aspect = uniform(1).setGroup(renderGroup)
  const sunPoint = new T.Vector3()
  // Start with neutral lighting until the sky and shadow graphs are connected.
  const white = vec3(1)
  const initialLight: Lighting = {
    sun: float(1),
    lampStrength: float(0),
    direct: float(1),
    powderLight: float(1),
    powderTint: white,
    light: white,
    solar: white,
    fog: white,
    haze: white,
    diffuse: uniform(new T.Vector3(1, 1, 1)).setGroup(renderGroup),
    direction: uniform(new T.Vector3(0, 1, 0)).setGroup(renderGroup),
    reflectedSky: (_ray, peaks) => peaks,
    shadowFade: (shadow = float(1)) => shadow,
  }
  return {
    ...initialLight,
    conditions,
    night: uniform(0).setGroup(renderGroup),
    park: uniform(0).setGroup(renderGroup),
    cover,
    clear,
    hazeAmount: haze,
    storm,
    flash,
    strikeX,
    variant,
    fogDensity,
    setConditions(mode: WeatherMode, dt: number, reducedMotion: boolean, bank = 0) {
      conditions.update(mode, dt, reducedMotion, bank)
      flow.gale = conditions.gale
      clear.value = conditions.clear
      cover.value = conditions.cover
      storm.value = conditions.storm
      const pulse =
        0.5 +
        0.32 * Math.sin(conditions.elapsed * 1.05) +
        0.18 * Math.sin(conditions.elapsed * 2.41)
      haze.value = unit(conditions.haze + conditions.squall * (pulse - 0.5) * 0.29)
      fogDensity.value = 0.00665 - clear.value * 0.0019 + haze.value * 0.035
      flash.value = conditions.flash
      strikeX.value = conditions.strikeX
      variant.value.set(conditions.variant % 2, Math.floor(conditions.variant / 2))
    },
    cloudSpeed: 1,
    get cloudMotion() {
      return { distance: wind.value, time: clock.value, velocity, warmth: warmth.value }
    },
    set cloudMotion(previous) {
      wind.value = previous.distance
      clock.value = previous.time
      velocity = previous.velocity
      warmth.value = previous.warmth
    },
    wind,
    clock,
    flow,
    warmth,
    spill,
    porch,
    // Dither a short radial depth integral to let trees and gondolas break
    // the sun shafts. Reuse the scene depth instead of a second scene pass.
    shafts(depth: T.TextureNode, phone: boolean) {
      const ray = sunUV.sub(screenUV)
      const radius = ray.mul(vec2(aspect, 1)).length()
      const jitter = interleavedGradientNoise(screenCoordinate)
      const taps = phone ? 7 : 12
      let visible: T.Node<'float'> = float(0)
      for (let i = 0; i < taps; i++) {
        const uv = screenUV.add(ray.mul(jitter.add(i).div(taps)))
        const sky = smoothstep(0.9999, 1, depth.sample(uv).r)
        visible = visible.add(sky)
      }
      const halo = smoothstep(0.035, 0.54, radius).oneMinus()
      return this.solar.mul(0.255).mul(visible.div(taps)).mul(halo).mul(warmth.pow(3))
    },
    update(
      time: number,
      s: Pick<Sled, 'brake'>,
      machine: T.Object3D,
      camera: T.PerspectiveCamera,
      sky: Pick<Sky, 'update'> & { sun: { value: T.Vector3 } },
      dt: number,
    ) {
      braking.value = machine.visible ? s.brake * 0.43 + 0.044 : 0
      lamp.value.set(0, 0.38, 1.58).applyQuaternion(machine.quaternion).add(machine.position)
      // Wind aloft responds to sustained changes, not each gust at ground level.
      // Integrate distance so changing the speed never jumps to another sky.
      const reset = time < clock.value || clock.value === 0
      if (reset) wind.value = 0
      clock.value = time
      const targetWind = openWind(0, 0, time, flow.condition, flow.gale)
      velocity =
        reset || flow.condition === 'calm' ? targetWind : approach(velocity, targetWind, 0.53, dt)
      wind.value += velocity * this.cloudSpeed * dt
      const direct = sky.update(camera)
      const target = 0.61 + 0.45 * direct
      warmth.value = reset ? target : approach(warmth.value, target, 8, dt)
      camera.updateMatrixWorld()
      sunPoint.copy(sky.sun.value).multiplyScalar(300).add(camera.position).project(camera)
      // A sun behind the camera projects onto the same screen coordinates
      // as its antipode. Move the scattering kernel out of view instead.
      if (sunPoint.z > 1 || !Number.isFinite(sunPoint.z)) sunUV.value.set(-2, -2)
      else sunUV.value.set(0.5 + sunPoint.x * 0.5, 0.5 - sunPoint.y * 0.5)
      aspect.value = camera.aspect
    },
  }
}
