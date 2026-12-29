import type { Node, Texture } from 'three/webgpu'
import { cameraPosition, float, mix, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import type { Air } from './weather.ts'

// Two folded curtains. Streaks follow magnetic field lines instead of
// sliding over the screen. Use simulation time so pause freezes the lights.
export function aurora(azimuth: Node<'float'>, elevation: Node<'float'>, air: Air, noise: Texture) {
  const t = air.clock.mul(0.115)
  const a = azimuth.add(elevation.mul(0.26)).toVar()
  function curtain(phase: number, base: number, rate: number) {
    const u = a.add(t.mul(rate)).add(phase)
    const fold = sin(u.mul(7).add(t))
      .mul(0.051)
      .add(sin(u.mul(17).sub(t.mul(0.46))).mul(0.022))
      .add(sin(u.mul(41).add(t)).mul(0.004))
    const delta = elevation.sub(base).sub(fold).toVar()
    const striation = texture(noise, vec2(u.mul(0.96), delta.mul(0.059))).r.add(
      texture(noise, vec2(u.mul(3.9), delta.mul(0.12))).r.mul(0.37),
    )
    const streak = striation.mul(1.65).sub(0.26).max(0)
    const fade = delta
      .max(0)
      .mul(-11)
      .exp()
      .mul(smoothstep(-0.031, 0.008, delta))
    const veil = delta.abs().mul(-9).exp().mul(0.145)
    const tint = mix(
      vec3(0.008, 0.66, 0.37),
      vec3(0.21, 0.071, 0.65),
      smoothstep(0.015, 0.158, delta),
    )
    return tint.mul(fade.mul(streak).add(veil))
  }
  return curtain(0, -0.029, 0.12)
    .mul(0.74)
    .add(curtain(0.45, 0.066, -0.09).mul(0.38))
    .mul(air.night)
    .mul(air.cover.oneMinus())
}

// A rolling inversion lives in the valley below the ridge. The nearer
// lobes move faster as the rider traverses the slope.
export function inversion(dir: Node<'vec3'>, sky: Node<'vec3'>, air: Air, noise: Texture) {
  const ray = dir.xz.div(dir.y.negate().max(0.056))
  const pos = cameraPosition.xz.sub(vec2(air.wind, 0)).mul(0.00067)
  const uv = ray.mul(0.061).add(pos)
  const roll = texture(noise, uv)
    .r.mul(0.73)
    .add(texture(noise, uv.mul(3.81).add(pos)).r.mul(0.27))
    .toVar()
  const rim = float(-0.128).add(roll.sub(0.47).mul(0.098))
  const layer = smoothstep(-0.015, 0.06, rim.sub(dir.y)).mul(air.storm.oneMinus())
  const lit = mix(air.fog, air.diffuse.mul(vec3(1.85, 1.49, 1.13)), smoothstep(0.06, 0.65, roll))
  return mix(sky, lit, layer)
}
