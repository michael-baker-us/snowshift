import type { ArtStyle } from '../../shared/art.ts'
import { pigment } from './pigment.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Prop } from '../types.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  cos,
  sin,
  float,
  mix,
  normalFlat,
  positionGeometry,
  positionLocal,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import { approach, clamp } from '../../shared/math.ts'

// Swivels rotate about the vertical pole. The fabric trails a reversal,
// and stays slack in calm conditions. Strength and azimuth are independent.
export function flagMotion(
  p: Pick<Prop, 'x' | 'd' | 'yaw' | 'angle' | 'tension'>,
  wind: number,
  dt: number,
): [number, number, number, number] {
  const side = Math.cos(p.yaw)
  const phase = p.d * 0.34 + p.x * 0.61
  const rest = 0.52 + 0.21 * Math.sin(phase)
  const target = wind === 0 ? rest : Math.atan2(0.64 + 0.17 * Math.sin(phase), wind * side)
  p.angle = approach(p.angle ?? target, target, 5.4, dt)
  p.tension = approach(p.tension ?? 0, clamp(Math.abs(wind) * 0.15, 0, 1), 7, dt)
  return [p.angle, p.tension, phase, Math.floor(p.d / 24) % 2 === 0 ? 0 : 1]
}

export function gateFabric(air: Air, detail: T.Texture, motion: T.Node<'vec4'>, style: ArtStyle) {
  const mat = new T.MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 0.84 })
  const p = positionGeometry
  const fabric = float(uv().x.greaterThan(7.5))
  const u = p.x.sub(0.027).div(0.928).clamp()
  const v = p.y.sub(1.675).div(1.04).clamp()
  const taut = motion.y
  const phase = motion.z.add(air.clock.mul(10.4)).sub(u.mul(9.6)).add(v.mul(0.82))
  const wave = sin(phase)
    .mul(0.098)
    .add(sin(phase.mul(1.74).add(v.mul(4))).mul(0.044))
  const fold = sin(u.mul(16).add(motion.z).add(v.mul(1.26))).mul(0.077)
  const lateral = mix(fold, wave, taut).mul(u.sqrt())
  const stretch = u.mul(taut.mul(0.39).add(0.484)).add(0.027)
  const hang = u.mul(taut.mul(0.367).sub(0.423)).add(wave.mul(taut).mul(u).mul(0.51))
  const a = motion.x
  const dx = stretch
    .mul(cos(a))
    .sub(lateral.mul(sin(a)))
    .sub(p.x)
  const dz = stretch.mul(sin(a)).add(lateral.mul(cos(a)))
  const side = attribute('hoist', 'float')
  const bow = p.y.max(0).pow(2).mul(0.008).mul(taut).mul(cos(a)).mul(side)
  mat.positionNode = positionLocal
    .add(vec3(dx.mul(side), hang, dz).mul(fabric))
    .add(vec3(bow, 0, 0))
  const base = attribute('color', 'vec3')
  const dye = mix(vec3(0.84, 0.054, 0.006), vec3(0.01, 0.193, 0.54), motion.w)
  const edge = u.min(u.oneMinus()).min(v.min(v.oneMinus()))
  const border = smoothstep(0.012, 0.024, edge)
  const stripe = smoothstep(0.398, 0.405, v.sub(0.5).abs()).mul(
    smoothstep(0.433, 0.44, v.sub(0.5).abs()).oneMinus(),
  )
  // Printed double summit with a cut-out under the high peak.
  const peak = (x: number, y: number, w: number) =>
    smoothstep(-0.012, 0.012, v.sub(0.365)).mul(
      smoothstep(-0.012, 0.012, float(y).sub(u.sub(x).abs().mul(w)).sub(v)),
    )
  const logo = peak(0.425, 0.651, 1.08)
    .max(peak(0.637, 0.568, 1.1))
    .sub(peak(0.425, 0.505, 1.07))
    .clamp()
  const thread = texture(detail, vec2(u, v).mul(vec2(5, 3))).r
  const print = mix(dye, vec3(0.97, 0.94, 0.82), stripe.max(logo)).mul(border.mul(0.48).add(0.52))
  const cloth =
    style === 'original' ? print.mul(thread.mul(0.21).add(0.89)) : pigment(style, detail, print)
  mat.colorNode = mix(base, cloth, fabric)
  mat.emissiveNode = cloth.mul(fabric).mul(air.sun.mul(0.24).add(0.077))
  mat.normalNode = normalFlat
  return mat
}
