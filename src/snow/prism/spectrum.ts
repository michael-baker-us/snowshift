import type * as T from 'three/webgpu'
import {
  atan,
  attribute,
  cameraPosition,
  cos,
  float,
  mix,
  positionWorld,
  sin,
  smoothstep,
  texture,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import type { Air } from '../atmosphere/weather.ts'
import type { ArtStyle } from '../../shared/art.ts'

type RGB = T.Node<'vec3'>
type Value = T.Node<'float'>

// A snow lens over a luminous diffraction grating. Preserve the lighting,
// grooves and displaced powder from each style's regular snow shader.
export function spectrum(base: T.Node<'vec4'>, air: Air, style: ArtStyle) {
  const x = attribute('lateral', 'float')
  const d = positionWorld.z.negate()
  const lane = x.mul(0.4)
  const phase = (style === 'poly' || style === 'pixel' ? lane.floor() : lane)
    .mul(0.745)
    .add(d.mul(0.024))
    .sub(1.25)
  const hue = cos(vec3(0, -2.094, 2.094).add(phase))
    .mul(0.5)
    .add(0.5)
  const dye = hue.mul(hue).add(vec3(0.015, 0.024, 0.087))
  const end = smoothstep(64, 131, positionWorld.sub(cameraPosition).length()).oneMinus()
  const across = d.mul(0.25).fract()
  const seam = smoothstep(0.457, 0.499, across.sub(0.5).abs())
    .max(smoothstep(0.479, 0.5, lane.fract().sub(0.5).abs()))
    .mul(end)
  const edge = x.abs()
  const border = smoothstep(7.85, 9.72, edge)
  const pin = smoothstep(0.043, 0.106, edge.sub(8.66).abs()).oneMinus()
  const pulse = sin(d.mul(0.37).sub(air.clock.mul(5.5)))
    .mul(0.5)
    .add(0.5)
  const body = base.rgb
    .mul(mix(vec3(1), dye, 0.61))
    .mul(0.79)
    .add(dye.mul(border.mul(0.58).add(0.15)))
    .add(dye.mul(seam.mul(0.37)))
    .add(vec3(0.43, 0.64, 1).mul(pin.mul(pulse.add(0.8))))
  return vec4(body, base.a)
}

// The sky is evaluated along view rays so the globe and its dust rings
// stay round at wide angles and the constellations follow the camera.
export function orbitalSky(
  dir: RGB,
  air: Air,
  high: T.Texture,
  stars: T.Texture,
  night: Value,
  style: ArtStyle,
) {
  const t = air.clock
  const a = atan(dir.x, dir.z.negate())
  const p = vec2(a, dir.y)
  const dust = texture(high, p.mul(vec2(0.37, 0.76)).add(vec2(t.mul(0.0017), 0.21))).r
  const grain = texture(high, p.mul(vec2(2.7, 4.2))).r
  const arc = dir.y
    .add(sin(a.mul(2.3).add(t.mul(0.026))).mul(0.14))
    .add(dust.mul(0.21))
    .add(grain.mul(0.034))
    .add(0.14)
  const belt = arc.abs().mul(-4.95).exp()
  const fold = sin(a.mul(5).add(dust.mul(5.2)))
    .mul(0.5)
    .add(0.5)
  const tint = mix(vec3(0.021, 0.39, 0.85), vec3(0.74, 0.034, 0.47), fold)
  const milky = belt.mul(dust.mul(0.86).add(grain.mul(0.16)).add(0.12))
  let sky = vec3(0.009, 0.007, 0.047)
    .add(tint.mul(milky))
    .add(vec3(0.075, 0.021, 0.23).mul(belt.sqrt()))
    .add(vec3(0.011, 0.044, 0.12).mul(night.oneMinus()))
  const dots = texture(stars, p.mul(vec2(0.57, 0.64))).r
  const sparks = texture(stars, p.mul(1.4).add(0.33)).r
  sky = sky.add(vec3(0.71, 0.9, 1).mul(dots.mul(5).add(sparks.mul(2))))
  const flare = dir.dot(vec3(-0.43, 0.027, -0.902).normalize()).max(0)
  sky = sky.add(vec3(1.5, 0.39, 0.13).mul(flare.pow(40).mul(0.34).add(flare.pow(2450).mul(3))))
  const center = vec3(0.246, 0.018, -0.969).normalize()
  const point = dir.sub(center)
  const radius = point.length().mul(5.62)
  const x = point.x.mul(0.969).add(point.z.mul(0.246)).mul(5.62)
  const y = point.y.mul(5.62)
  const u = x.mul(0.955).add(y.mul(0.296))
  const v = y.mul(0.955).sub(x.mul(0.296))
  const z = float(1).sub(radius.mul(radius)).max(0).sqrt()
  const latitude = v.add(z.mul(0.22)).add(grain.mul(0.043))
  const bands = sin(latitude.mul(48))
    .mul(0.045)
    .add(sin(latitude.mul(13)).mul(0.12))
  const light = z.mul(0.37).sub(x.mul(0.81)).add(y.mul(0.38))
  const face = smoothstep(-0.17, 0.82, light)
  const lit = style === 'poly' ? face.mul(6).floor().div(6) : face
  const planet = mix(
    vec3(0.018, 0.009, 0.107),
    mix(vec3(0.83, 0.076, 0.21), vec3(1.88, 0.79, 0.31), latitude.mul(0.54).add(0.51).add(bands)),
    lit,
  ).add(vec3(0.5, 0.2, 0.81).mul(radius.min(1).pow(9)))
  const disk = smoothstep(0.997, 1.005, radius).oneMinus()
  sky = mix(sky, planet, disk).add(vec3(0.71, 0.24, 0.54).mul(radius.sub(1).abs().mul(-10).exp()))
  const r = vec2(u, v.mul(5.8)).length()
  const rings = smoothstep(1.22, 1.42, r)
    .mul(smoothstep(2.05, 2.12, r).oneMinus())
    .mul(smoothstep(0.013, 0.037, r.sub(1.77).abs()))
    .mul(sin(r.mul(143)).mul(0.16).add(0.81))
    .mul(disk.mul(smoothstep(-0.004, 0.004, v)).oneMinus())
  sky = mix(sky, mix(vec3(0.46, 0.19, 0.8), vec3(1.58, 0.68, 0.51), u.mul(-0.21).add(0.59)), rings)
  return sky.mul(air.cover.mul(-0.39).add(1)).add(air.flash.mul(0.52))
}
