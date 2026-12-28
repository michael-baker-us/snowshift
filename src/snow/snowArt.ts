import { miniaturePowder } from './miniatureSnow.ts'
import * as T from 'three/webgpu'
import {
  output,
  float,
  vec2,
  vec3,
  vec4,
  mix,
  smoothstep,
  texture,
  cameraPosition,
  positionWorld,
  fwidth,
} from 'three/tsl'
import type { ArtStyle } from '../shared/art.ts'
import { random } from '../shared/math.ts'
import type { Air } from './atmosphere/weather.ts'

type Scalar = T.Node<'float'>
type V4 = T.Node<'vec4'>
export interface SnowSurface {
  focus: Scalar
  shear: Scalar
  wedge: Scalar
  depth: Scalar
  lip: Scalar
  ice: Scalar
  dye: Scalar
  contact: V4
  equipment: V4
  gate: V4
  wadding: T.Texture
  slope: T.Node<'vec3'>
  motion: Scalar
  lateralGap: Scalar
}

// Each cell holds an independent value, a jittered crystal centre and a
// phase. Nearest filtering keeps the edges of the paint and pixels intact.
function pigmentGrid() {
  const size = 128
  const bytes = new Uint8Array(size * size * 4)
  const rand = random(5891)
  for (let i = 0; i < bytes.length; i++) bytes[i] = rand() * 256
  const grid = new T.DataTexture(bytes, size, size)
  grid.wrapS = grid.wrapT = T.RepeatWrapping
  grid.needsUpdate = true
  return (uv: T.Node<'vec2'>) => texture(grid, uv.floor().add(0.5).div(size)).level(float(0))
}

// Keep the original surface lighting, dyes, shadows and moving weather.
// Interpret the relief and reflected light in the medium of each board.
export function snowArt(style: Exclude<ArtStyle, 'original'>, air: Air, surface: SnowSurface) {
  const { depth, lip, ice, dye, contact, equipment, gate } = surface
  const point = positionWorld.xz
  const ray = positionWorld.sub(cameraPosition).normalize()
  const span = fwidth(point).length()
  const near = smoothstep(0.026, 0.12, span).oneMinus()
  const compact = smoothstep(0.053, 0.235, depth)
  const bank = smoothstep(0.032, 0.081, lip)
  const raking = ray.dot(air.direction).max(0).pow(4)
  const downhill = ray.y.negate()
  const close = smoothstep(0.27, 0.8, downhill)
  const daylight = air.night.oneMinus().mul(air.cover.mul(-0.53).add(1))
  const { relative, footprint, gateShade } = bindingShadows(point, air, contact, equipment, style, gate)
  const influence = daylight.mul(ice.oneMinus()).mul(dye.oneMinus())
  if (style === 'gridlock') {
    // Banded ice, bright powder lips and blue grooves follow the live wake.
    const stripe = point.x.add(point.y.mul(0.19)).mul(0.17).fract().step(0.51)
    const shade = footprint.max(gateShade).max(compact.mul(0.76))
    const iceBlue = mix(vec3(0.53, 0.8, 1.06), vec3(0.65, 0.87, 1.07), stripe)
    const snow = output.rgb.mul(iceBlue).mul(mix(vec3(1), vec3(0.16, 0.44, 0.74), shade))
    return vec4(mix(output.rgb, snow.add(bank.mul(0.26)), influence), output.a)
  }
  if (style === 'miniature') {
    const shade = footprint.mul(1.312).clamp().max(gateShade)
    const powder = miniaturePowder(air, surface, relative, shade, close)
    return vec4(mix(output.rgb, powder, influence), output.a)
  }
  const grid = pigmentGrid()
  let pigment: Scalar, glint: Scalar
  if (style === 'pixel') {
    const p = point.mul(vec2(27, 22))
    const small = grid(p).r
    const chunks = grid(p.div(vec2(3, 2))).r
    const fleck = small.mul(0.48).add(chunks.mul(0.52))
    pigment = fleck.mul(5).floor().mul(0.073).add(0.85)
    glint = smoothstep(0.941, 0.968, small).mul(bank).mul(1.3)
  } else {
    // Stagger the ends of each daub and run a finer, dry brush down it.
    const u = point.x.mul(16).add(point.y.mul(0.26))
    const v = point.y.mul(1.17).add(u.floor().mul(1.618))
    const wash = grid(vec2(u, v))
    const bristles = grid(vec2(u.mul(5), v.mul(1.6).add(u.mul(1.8))))
    const bristle = bristles.r.sub(0.5).mul(0.25)
    const stroke = wash.r.sub(0.5).mul(0.41).add(bristle)
    pigment = stroke.add(0.99)
    glint = smoothstep(0.71, 0.99, bristles.g).mul(bank).mul(0.19)
  }
  const paint = mix(float(1), pigment, near)
  const cold = vec3(0.096, 0.168, 0.397)
  const tone = mix(vec3(0.46, 0.51, 0.8), cold, close)
  const shade = mix(vec3(1), vec3(0.65, 0.78, 0.89), compact)
  const irradiance = output.rgb.mul(tone)
  const ambient = vec3(0.074, 0.096, 0.14)
  // Diffuse light scatters back through the snow even in a trough.
  // Compress the direct/indirect contrast in the near field.
  const scattered = mix(irradiance, ambient.mul(2.28), close.mul(0.26))
  const lit = scattered
    .add(ambient.mul(close.mul(0.53).add(0.34)))
    .mul(paint)
    .mul(shade)
  const rim = bank.mul(0.205).mul(paint).add(glint.mul(near))
  const bounce = vec3(1, 0.79, 0.62).mul(rim).mul(air.sun).mul(raking.mul(0.68).add(0.57))
  const shadeTint = mix(vec3(1), vec3(0.24, 0.42, 0.73), footprint)
  return vec4(mix(output.rgb, lit.mul(shadeTint).add(bounce), influence), output.a)
}

export function bindingShadows(
  point: T.Node<'vec2'>,
  air: Air,
  contact: V4,
  equipment: V4,
  style: ArtStyle,
  gate: V4,
) {
  // Resolve the short contact shadows that fall below a shadow texel.
  // Project the two bindings onto the mean slope. A board uses one
  // broad shadow and an airborne rider lifts away from the surface.
  const relative = point.sub(vec2(contact.x, contact.y.negate()))
  const stance = equipment.xy.mul(vec2(1, -1)).mul(equipment.z)
  const away = air.direction.xz.mul(vec2(style === 'miniature' ? -4.06 : -4.36, -1)).normalize()
  const across = vec2(away.y.negate(), away.x)
  const shadow = (p: T.Node<'vec2'>) => {
    const along = p.dot(away)
    const lateral = p.dot(across).abs()
    const reach = smoothstep(0, 0.12, along).mul(
      smoothstep(
        style === 'miniature' ? 1.49 : 0.57,
        style === 'miniature' ? 3.07 : 1.8,
        along,
      ).oneMinus(),
    )
    const width = along.mul(0.057).add(style === 'miniature' ? 0.086 : 0.074)
    return smoothstep(width.mul(0.59), width.add(style === 'miniature' ? 0.102 : 0.033), lateral)
      .oneMinus()
      .mul(reach)
  }
  const footprint = shadow(relative.sub(stance))
    .max(shadow(relative.add(stance)))
    .mul(contact.z.pow(4))
    .mul(air.sun)
    .mul(smoothstep(1, 2, contact.w))
  // Shade the bed and all the fibres up to the sleeve together.
  const delta = point.sub(gate.xy)
  const post = vec2(delta.x.sub(delta.x.sign().mul(gate.z)), delta.y)
  const contactShade = smoothstep(0.052, 0.144, post.length()).oneMinus()
  const gateShade = contactShade.max(shadow(post).mul(air.sun)).mul(gate.w)
  return { relative, footprint, gateShade }
}
