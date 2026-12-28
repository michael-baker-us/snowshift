import * as T from 'three/webgpu'
import { flockAtlas, pileScale, pileBase, pileMip } from './batting.ts'
import { bladeMargin } from './miniatureSnow.ts'
import { bindingShadows, type SnowSurface } from './snowArt.ts'
import {
  hash,
  instanceIndex,
  vec2,
  vec3,
  vec4,
  texture,
  smoothstep,
  uv,
  varying,
  positionView,
  mix,
  float,
} from 'three/tsl'
import type { Air } from './atmosphere/weather.ts'
import type { SnowHeight, Scalar } from './renderTypes.ts'

type V2 = T.Node<'vec2'>
export function flock(
  air: Air,
  phone: boolean,
  ground: SnowHeight,
  surface: Pick<
    SnowSurface,
    'contact' | 'gate' | 'equipment' | 'wadding' | 'motion' | 'shear' | 'wedge'
  >,
  read: (p: V2) => T.Node<'vec3'>,
  cover: (p: V2) => Scalar,
) {
  const { contact, gate, equipment, wadding, motion, shear } = surface
  const n = phone ? 112 : 190
  const material = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const tufts = new T.Sprite(material)
  tufts.count = n * n
  tufts.frustumCulled = false
  tufts.renderOrder = 1
  // Wrap a jittered world grid a whole repeat at a time. Each seed stays at
  // its original position during a pan, a turn or a wake texture rebase.
  const noise = (c: number) => hash(instanceIndex.mul(13).add(c))
  const cell = vec2(instanceIndex.mod(n), instanceIndex.div(n))
  const tile = cell.add(vec2(noise(0), noise(1))).mul(10 / n)
  const start = contact.xy.sub(vec2(5, 5.75))
  const p = tile.add(start.sub(tile).div(10).ceil().mul(10))
  const relative = p.sub(contact.xy)
  const clip = smoothstep(2.06, 4.98, relative.add(vec2(0, 0.75)).length()).oneMinus()
  // The wake stores compression, displaced snow and the combined height offset.
  const local = read(p)
  const pocket = texture(wadding, p.mul(vec2(pileScale, -pileScale))).level(float(pileMip)).r
  const packed = smoothstep(0.05, 0.367, local.r.add(noise(10).sub(0.5).mul(0.133)))
  const rim = smoothstep(0.012, 0.169, local.g)
  const delta = p.mul(vec2(1, -1)).sub(gate.xy)
  const distance = vec2(delta.x.abs().sub(gate.z), delta.y).length()
  const cuff = smoothstep(0.084, 0.326, distance).oneMinus().mul(gate.w)
  const lateral = relative.dot(equipment.xy)
  const tail = relative.dot(vec2(equipment.y, equipment.x.negate()))
  const margin = bladeMargin(lateral, tail, equipment.z, surface.wedge)
  const edge = margin.abs()
  const track = smoothstep(0.028, 0.089, edge)
    .oneMinus()
    .mul(smoothstep(0.72, 1.08, relative.length()).oneMinus())
    .mul(contact.z)
  // Loose fibres lift by a few centimetres behind an edge, then settle.
  const disturbed = smoothstep(0.59, 1.041, tail)
    .mul(smoothstep(1.17, 2.016, tail).oneMinus())
    .mul(motion)
  const rimLight = smoothstep(0.035, 0.081, edge).mul(smoothstep(0.109, 0.254, edge).oneMinus())
  const lobe = lateral.mul(air.direction.x.mul(6.5).clamp(-1, 1)).mul(1.77).add(0.51).clamp()
  const outer = smoothstep(-0.101, 0.07, margin)
  const dislodged = rimLight.mul(disturbed).mul(outer).mul(rim.mul(0.412).add(0.588))
  const lift = dislodged.mul(noise(11).mul(0.088).add(0.043)).mul(shear.mul(0.66).add(1))
  const loose = packed.oneMinus().mul(track.oneMinus())
  const amount = pocket.mul(0.59).add(0.901).add(rim.mul(0.19)).add(cuff.mul(0.39))
  const density = clip.mul(loose).mul(cover(p))
  const w = noise(2)
    .pow(1.7)
    .mul(0.094)
    .add(0.058)
    .mul(amount)
    .mul(phone ? 1.29 : 1)
  const axis = vec2(w, w.mul(noise(4).mul(0.52).add(0.568)))
  const y = ground(p.x, p.y)
    .add(local.b)
    .add(lift)
    .add(pocket.sub(pileBase).mul(0.108))
    .add(noise(5).mul(0.031))
    .sub(0.006)
    .add(cuff.mul(0.012))
    .add(rim.mul(0.009))
  material.positionNode = vec3(p.x, y, p.y.negate())
  material.scaleNode = axis.mul(density.sqrt())
  material.rotationNode = noise(6).sub(0.5).mul(1.45)

  // Shade each cluster in the same light as the underlying bed.
  const origin = varying(vec2(noise(7), noise(8)).mul(4).floor())
  const cotton = texture(flockAtlas(), uv().add(origin).div(4)).bias(float(0.799))
  const params = varying(vec4(density, noise(9), rim, cuff))
  const shine = params.y.mul(0.63).add(0.7)
  const { footprint, gateShade } = bindingShadows(
    p.mul(vec2(1, -1)),
    air,
    contact,
    equipment,
    'miniature',
    gate,
  )
  const occluded = varying(footprint.max(gateShade))
  const direct = air.direct.mul(occluded.oneMinus())
  const blue = vec3(0.048, 0.078, 0.203)
  const white = vec3(0.378, 0.301, 0.314)
  const gleam = varying(
    dislodged.mul(lobe.mul(0.557).add(0.247)).add(cuff.mul(0.203).mul(gateShade.oneMinus())),
  )
  // A portion of the sun filters through the translucent ends even
  // when their base sits in the shadow of a branch.
  const backlit = smoothstep(0.18, 0.78, uv().y).mul(shine).mul(air.sun).mul(occluded.oneMinus())
  const tint = mix(blue, white, direct)
    .add(vec3(0.059, 0.045, 0.039).mul(backlit))
    .add(vec3(1, 0.68, 0.469).mul(gleam).mul(air.sun))
  const tips = cotton.r.mul(1.17).add(0.619).mul(shine)
  const crystals = cotton.g.mul(3.08).mul(direct.add(0.21)).mul(shine)
  material.colorNode = tint
    .mul(tips)
    .add(vec3(1, 0.8, 0.651).mul(crystals))
    .mul(air.night.mul(-0.9).add(1))
  const fade = smoothstep(1.03, 1.8, positionView.z.negate())
  material.opacityNode = cotton.a
    .mul(params.x)
    .mul(fade)
    .mul(params.z.mul(0.152).add(0.228).add(gleam.mul(0.343)).add(params.w.mul(0.197)))
    .mul(air.night.mul(-0.62).add(1))
  return tufts
}
