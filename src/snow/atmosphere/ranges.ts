import type { ArtStyle } from '../../shared/art.ts'
import type { Node, Texture } from 'three/webgpu'
import { cameraPosition, float, mix, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import type { Air } from './weather.ts'

// Two folded curtains. Streaks follow magnetic field lines instead of
// sliding over the screen. Use simulation time so pause freezes the lights.
export function aurora(
  azimuth: Node<'float'>,
  elevation: Node<'float'>,
  air: Air,
  noise: Texture,
  style: ArtStyle,
) {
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
    // Keep the folds moving continuously. Change the edge and pigment
    // inside each curtain, so the lights also read at the Pixel resolution.
    const edge = style === 'pixel' ? 0.005 : style === 'miniature' ? 0.056 : 0.031
    const fade = delta
      .max(0)
      .mul(-11)
      .exp()
      .mul(smoothstep(-edge, 0.008, delta))
    const veil = delta.abs().mul(-9).exp().mul(0.145)
    const tint = mix(
      vec3(0.008, 0.66, 0.37),
      vec3(0.21, 0.071, 0.65),
      smoothstep(0.015, 0.158, delta),
    )
    const strength = fade.mul(streak).add(veil)
    if (style === 'pixel') return tint.mul(strength.mul(7).add(0.5).floor().div(7))
    if (style === 'miniature') return tint.mul(fade.mul(streak.mul(0.48).add(0.33)).add(veil))
    if (style === 'painterly') {
      const brush = texture(noise, vec2(a.mul(2.2).add(t.mul(rate)), delta.mul(0.27))).r
      return tint.mul(strength.mul(brush.mul(0.98).add(0.57)))
    }
    return tint.mul(strength)
  }
  return curtain(0, -0.029, 0.12)
    .mul(0.74)
    .add(curtain(0.45, 0.066, -0.09).mul(0.38))
    .mul(air.night)
    .mul(air.cover.oneMinus())
}

// A rolling inversion lives in the valley below the ridge. The nearer
// lobes move faster as the rider traverses the slope.
export function inversion(
  dir: Node<'vec3'>,
  sky: Node<'vec3'>,
  air: Air,
  noise: Texture,
  style: ArtStyle,
) {
  const ray = dir.xz.div(dir.y.negate().max(0.056))
  const pos = cameraPosition.xz.sub(vec2(air.wind, 0)).mul(0.00067)
  const uv = ray.mul(0.061).add(pos)
  const roll = texture(noise, uv)
    .r.mul(0.73)
    .add(texture(noise, uv.mul(3.81).add(pos)).r.mul(0.27))
    .toVar()
  if (style === 'pixel' || style === 'painterly' || style === 'miniature') {
    // The same two moving cloud scales form scalloped cotton, blocks
    // or long strokes of paint across the face of the mountain.
    const pixel = style === 'pixel'
    const felt = style === 'miniature'
    const marks = texture(noise, uv.mul(felt ? vec2(1.7, 1.7) : vec2(1.1, 7.2))).r
    const body = roll.mul(0.71).add(marks.mul(0.29))
    const height = body
      .sub(0.5)
      .mul(felt ? 0.16 : 0.09)
      .sub(dir.y)
      .sub(0.138)
    const softness = felt ? 0.031 : pixel ? 0.003 : 0.012
    const edge = smoothstep(-softness, softness, height)
    const value = body.add(smoothstep(0, 0.064, height).oneMinus().mul(0.24))
    const tone = pixel ? value.mul(5).floor().div(5) : value
    const cloud = mix(air.fog, air.diffuse.mul(vec3(1.74, 1.49, 1.2)), smoothstep(0.22, 0.74, tone))
    return mix(sky, cloud, edge.mul(air.storm.oneMinus()))
  }
  const rim = float(-0.128).add(roll.sub(0.47).mul(0.098))
  const layer = smoothstep(-0.015, 0.06, rim.sub(dir.y)).mul(air.storm.oneMinus())
  const lit = mix(air.fog, air.diffuse.mul(vec3(1.85, 1.49, 1.13)), smoothstep(0.06, 0.65, roll))
  return mix(sky, lit, layer)
}

// Sheltered water below the volcanic stacks. Horizontal wind streaks
// compress with distance. Keep the same waterline under the Poly mesh.
export function fjord(dir: Node<'vec3'>, sky: Node<'vec3'>, air: Air) {
  const phase = dir.x.mul(24).add(dir.z.mul(13))
  const shore = dir.y.add(sin(phase).mul(0.005)).add(sin(phase.mul(2.4)).mul(0.003))
  const depth = smoothstep(-0.21, -0.095, shore)
  const wave = sin(dir.y.mul(560).add(air.clock.mul(0.52)).add(phase.mul(6).sin().mul(3.4)))
  const water = air.diffuse.mul(mix(vec3(0.026, 0.26, 0.42), vec3(0.26, 0.66, 0.83), depth))
  const glint = wave.max(0).pow(11).mul(0.018).mul(air.solar)
  return mix(
    sky,
    water.add(glint).add(air.fog.mul(0.23)),
    smoothstep(-0.177, -0.161, shore).oneMinus(),
  )
}
