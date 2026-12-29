import type * as T from 'three/webgpu'
import { cameraPosition, mix, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import type { Air } from './weather.ts'

// Use the same ephemeris, wind and cloud field as the moving ground shadows.
// A clear disc, stepped light and long cirrus slivers echo a printed sky.
export function polySky(
  air: Air,
  dir: T.Node<'vec3'>,
  angle: T.Node<'float'>,
  high: T.Texture,
  cirrusUV: T.Node<'vec2'>,
  visibility: T.Node<'float'>,
  stars: T.Node<'float'>,
  curtains: T.Node<'vec3'>,
  cinder: boolean,
) {
  const sun = air.direction
  const dusk = smoothstep(0.027, 0.101, sun.y).oneMinus()
  const y = dir.y
  const sky = mix(
    vec3(0.011, 0.154, 0.405),
    cinder ? vec3(0.068, 0.021, 0.177) : vec3(0.033, 0.057, 0.216),
    dusk,
  )
  const horizon = mix(
    vec3(0.382, 0.89, 1.14),
    mix(cinder ? vec3(1.19, 0.153, 0.094) : vec3(1.27, 0.45, 0.163), air.haze, 0.6),
    dusk,
  )
  const band = mix(vec3(0.074, 0.417, 0.736), vec3(0.448, 0.107, 0.235), dusk)
  const top = mix(band, sky, smoothstep(0.052, 0.308, y))
  const light = mix(horizon, top, smoothstep(-0.055, 0.169, y))
  const night = mix(
    vec3(0.032, 0.089, 0.181),
    vec3(0.005, 0.006, 0.036),
    smoothstep(-0.09, 0.21, y),
  )
  const horizonColor = mix(light, night, air.night).add(stars.mul(1.65)).add(curtains)
  const delta = dir.sub(sun)
  const r = delta.length()
  const extent = air.night.mul(-0.016).add(0.053)
  const edge = r.div(extent)
  const glow = mix(
    mix(vec3(0.47, 0.55, 0.59), vec3(1.54, 0.59, 0.079), dusk),
    vec3(0.15, 0.38, 0.88),
    air.night,
  )
  const halo = r
    .mul(-7.7)
    .exp()
    .add(smoothstep(1.64, 1.68, edge).oneMinus().mul(0.088))
  const orb = mix(
    mix(vec3(3.51, 1.32, 0.41), vec3(4.2, 3.38, 1.46), smoothstep(-0.051, 0.034, delta.y)),
    vec3(1.38, 1.98, 2.1),
    air.night,
  )
  const shine = visibility.mul(air.cover.oneMinus()).mul(air.hazeAmount.oneMinus())
  const sunlit = horizonColor.add(glow.mul(halo).mul(shine))
  const disc = smoothstep(0.976, 1.008, edge).oneMinus().mul(shine)
  const clear = mix(sunlit, orb, disc)
  // Two wind speeds and a sharp upper rim give thin clouds a cut edge.
  const u = angle.div(Math.PI * 2).sub(air.wind.mul(0.000138)).add(cameraPosition.x.mul(0.000045))
  const v = y.mul(0.89).add(0.33)
  const streaks = texture(high, cirrusUV).r
  const veil = texture(high, vec2(u.mul(2).sub(air.wind.mul(0.00013)), v.mul(2.9))).r
  const shape = streaks.mul(0.76).add(veil.mul(0.24)).add(air.cover.mul(0.327))
  // Fold the high cloud deck into long, thin shelves. Integer repeats
  // around the sky keep the shapes continuous through a full camera turn.
  const row = y.mul(12).add(0.19)
  const x = u.mul(9).add(row.floor().mul(0.418)).add(0.136).fract().sub(0.5)
  const cut = x.abs().mul(0.94).add(x.add(0.042).mul(3).fract().sub(0.5).abs().mul(0.27))
  const profile = row.fract().sub(0.49).mul(1.14).abs().add(cut).sub(shape.mul(0.25))
  const mask = smoothstep(0.259, 0.287, profile).oneMinus().mul(air.clear.oneMinus())
  const rim = smoothstep(0.41, 0.47, row.fract()).oneMinus()
  const shadow = mix(vec3(0.57, 0.68, 0.91), air.haze.mul(0.46).add(vec3(0.047, 0.01, 0.13)), dusk)
  const cloud = mix(shadow, vec3(0.032, 0.047, 0.139), air.night)
    .add(air.solar.mul(rim.mul(0.42).add(halo.mul(0.34))))
    .mul(smoothstep(0.59, 0.605, shape).mul(-0.32).add(1))
  const field = mix(clear, cloud, mask.mul(0.69))
  // Keep a stepped underside to the storm deck and let the fog pool
  // against the lower ridges without flattening the entire sky.
  const shelves = shape.mul(5).floor().mul(0.15).add(mask.mul(0.17))
  const storm = air.fog.mul(shelves.oneMinus().add(0.27)).mul(air.storm.mul(-0.51).add(1))
  const veilDepth = smoothstep(-0.12, 0.19, y).mul(-0.7).add(1)
  return mix(mix(field, storm, smoothstep(0, 0.9, air.cover)), air.fog, air.hazeAmount.mul(veilDepth))
}
