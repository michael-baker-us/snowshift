import type { ArtStyle } from '../../shared/art.ts'
import { dye } from './paint.ts'
import type { Air } from '../atmosphere/weather.ts'
import { floodLight } from '../scenery/stands.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  mix,
  normalWorld,
  normalFlat,
  normalView,
  positionGeometry,
  positionWorld,
  cameraPosition,
  normalize,
  smoothstep,
  texture,
  uniform,
  vec3,
} from 'three/tsl'

export function riderMaterials(
  powder: T.Texture,
  environment: T.Texture,
  detail: T.Texture,
  air: Air | undefined,
  style: ArtStyle,
) {
  // Powder shed by a tree stays on the shoulder that brushed it.
  // Project onto the rider's lateral axis even as the arms and head turn.
  const coating = uniform(new T.Vector2())
  const lateral = uniform(new T.Vector4())
  const sideMask = smoothstep(-0.115, 0.115, positionWorld.xz.sub(lateral.xy).dot(lateral.zw))
  const dust = mix(coating.x, coating.y, sideMask)
  const miniature = style === 'miniature'
  const poly = style === 'poly'
  const p = positionGeometry
  const flecks = texture(powder, p.xy.add(p.z.mul(0.68)).mul(2.8)).g
  const weave = texture(detail, p.xy.add(p.z.mul(0.57)).mul(2.55))
  const fibre = weave.gb.sub(0.5)
  const fabric = new T.MeshStandardNodeMaterial({ roughness: 0.84 })
  const base = dye(attribute('color', 'vec3'))
  const frost = smoothstep(0.594, 0.886, flecks)
    .mul(smoothstep(-0.21, 0.75, normalWorld.y))
    .mul(dust)
  fabric.colorNode = mix(
    base.mul(flecks.mul(0.39).add(0.72).add(weave.r.mul(0.135))),
    vec3(0.78, 0.87, 1),
    frost,
  )
  fabric.roughnessNode = weave.r.mul(0.29).add(0.651)
  fabric.normalNode = normalize(normalView.add(vec3(fibre.x, fibre.y, 0).mul(0.147)))
  // Grazing skylight on nylon helps read the far arm against a dark jacket.
  const rim = normalize(cameraPosition.sub(positionWorld))
    .dot(normalWorld)
    .clamp()
    .oneMinus()
    .pow(3)
  fabric.emissiveNode = rim.mul(vec3(0.037, 0.057, 0.081)).add(base.mul(0.042))
  // Anchor the reflective stripe to the unskinned jacket. Its folds follow
  // the waist bones and it stays clear of the pack and sleeve materials.
  if (style !== 'original') {
    const edge = rim.mul(vec3(0.35, 0.16, 0.069)).mul(air?.sun ?? 1)
    fabric.emissiveNode = edge.add(base.mul(0.123))
    if (miniature) {
      const nap = texture(detail, p.xy.add(p.z.mul(0.58)).mul(0.683))
      const plush = nap.a.mul(0.649).add(nap.g.mul(0.492)).add(0.473)
      const sun = air?.sun ?? 1
      const side = air ? air.direction.x.mul(10).clamp(-1, 1) : -1
      const warm = normalWorld.x.mul(side).mul(0.5).add(0.5)
      const grazing = warm
        .pow(10)
        .mul(0.299)
        .add(rim.mul(warm.pow(3.9)).mul(0.982))
        .mul(sun)
        .mul(smoothstep(-0.925, -0.277, normalWorld.y))
      fabric.colorNode = fabric.colorNode.mul(plush).mul(vec3(1.026, 0.829, 0.707))
      fabric.emissiveNode = base
        .mul(0.084)
        .mul(plush)
        .add(vec3(0.007, 0.006, 0.009).mul(sun))
        .add(
          grazing
            .mul(vec3(1, 0.53, 0.318))
            .mul(smoothstep(0.019, 0.35, base.r).mul(0.33).add(0.67))
            .mul(plush),
        )
    }
  }
  if (poly) {
    // Compute face normals only in the fragment shader. Skinning and
    // shadow bias still need the mesh normals in the vertex shader.
    fabric.normalNode = normalFlat
    fabric.roughnessNode = null
    fabric.colorNode = mix(base, vec3(0.75, 0.94, 1), smoothstep(0.39, 0.52, frost))
    const sunlight = air?.sun ?? 1
    fabric.emissiveNode = base.mul(0.19).add(
      vec3(0.12, 0.085, 0.065)
        .mul(smoothstep(0.47, 0.83, rim))
        .mul(sunlight),
    )
  }
  const raceStripe = style === 'painterly' || style === 'original' || poly
  const jacket = raceStripe ? fabric.clone() : fabric
  if (raceStripe) {
    const chevron = p.y.add(p.x.abs().mul(0.34))
    const band = poly
      ? smoothstep(0.018, 0.022, chevron.sub(0.028).abs()).mul(
          smoothstep(0.006, 0.009, chevron.add(0.014).abs()),
        )
      : style === 'original'
        ? smoothstep(0.011, 0.018, p.y.sub(0.083).add(p.x.abs().mul(0.28)).abs())
        : smoothstep(0.016, 0.023, p.y.abs())
    jacket.colorNode = mix(vec3(0.96, 0.88, 0.7), fabric.colorNode, band)
    jacket.emissiveNode = rim
      .mul(vec3(0.39, 0.16, 0.055))
      .add(base.mul(0.13))
      .add(band.oneMinus().mul(0.22))
  }
  const hard = new T.MeshStandardNodeMaterial({
    roughness: 0.36,
    metalness: 0.12,
    envMap: environment,
    envMapIntensity: 0.46,
  })
  const crust = smoothstep(0.78, 0.945, flecks)
    .mul(smoothstep(0.28, 0.88, normalWorld.y))
    .mul(dust.mul(0.89).add(0.12))
    .clamp()
  hard.colorNode = mix(base, vec3(0.71, 0.83, 0.97), miniature ? crust.mul(0.56) : crust)
  if (miniature) {
    const edge = rim.mul(air?.sun ?? 1).mul(vec3(0.172, 0.094, 0.044))
    hard.colorNode = hard.colorNode.mul(weave.a.mul(0.55).add(0.42))
    hard.emissiveNode = edge
  }
  hard.roughnessNode = weave.r.mul(0.186).add(0.254).add(crust.mul(0.46))
  if (poly) {
    hard.normalNode = normalFlat
    hard.roughnessNode = null
  }
  const shovel = uniform(0)
  const equipment = hard.clone()
  // A loaded ski flexes upwards in front of the toe piece as the
  // blade pushes a bow of loose powder ahead of the binding.
  const flex = smoothstep(0.164, 0.786, p.z.negate())
  equipment.positionNode = p.add(vec3(0, flex.mul(shovel), 0))
  const packed = smoothstep(0.73, 0.94, flecks)
    .mul(smoothstep(0.12, 0.78, normalWorld.y))
    .mul(dust.add(0.17))
    .clamp()
  equipment.colorNode = mix(base, vec3(0.81, 0.9, 0.99), packed)
  equipment.roughnessNode = weave.r.mul(0.13).add(0.172).add(packed.mul(0.63))
  if (style !== 'original') {
    const tip = smoothstep(0.21, 0.26, p.z).mul(smoothstep(0.632, 0.679, p.z).oneMinus())
    equipment.colorNode = mix(equipment.colorNode, vec3(0.98, 0.91, 0.86), tip.mul(0.16))
    const skiLight = mix(
      base.mul(miniature ? 0.047 : 0.21),
      miniature ? vec3(0.164, 0.093, 0.067) : vec3(0.25, 0.23, 0.21),
      smoothstep(0.29, 0.67, base.b).max(tip),
    )
    equipment.emissiveNode = skiLight
    if (miniature) {
      const grit = texture(detail, p.xz.mul(0.62))
      const drift = smoothstep(0.31, 0.79, texture(powder, p.xz.mul(1.64)).r)
      const wood = smoothstep(0.75, 0.768, p.z)
      const cap = smoothstep(0.04, 0.68, p.z).mul(smoothstep(0.83, 0.963, p.z).oneMinus())
      equipment.colorNode = mix(equipment.colorNode, vec3(1, 0.819, 0.65), cap.mul(0.94))
      const width = smoothstep(0.041, 0.067, p.x.abs())
      const heel = smoothstep(0.15, 0.54, p.z)
      equipment.colorNode = equipment.colorNode
        .mul(vec3(0.92, 0.721, 0.63))
        .mul(grit.a.mul(1.24).add(0.432))
        .mul(width.mul(-0.721).add(1))
        .mul(heel.mul(0.67).add(0.33))
      equipment.colorNode = mix(equipment.colorNode, vec3(0.236, 0.071, 0.027), wood)
      const crystals = smoothstep(0.719, 0.899, grit.g.mul(0.57).add(drift.mul(0.43)))
        .mul(normalWorld.y.clamp())
        .mul(wood.oneMinus())
        .mul(dust.add(0.34).clamp())
        .mul(air?.sun ?? 1)
      equipment.emissiveNode = mix(
        skiLight
          .mul(grit.r.mul(0.81).add(0.55))
          .mul(heel.mul(0.86).add(0.14))
          .mul(drift.mul(0.87).add(0.53)),
        vec3(0.1, 0.031, 0.012),
        wood,
      ).add(crystals.mul(vec3(0.845, 0.91, 1.05)))
    }
  }
  // Racing chevrons on the running surface. Keep the steel edges,
  // curved tips and painted topsheets clear of the base print.
  const print = smoothstep(0.002, 0.012, p.y)
    .oneMinus()
    .mul(smoothstep(0.55, 0.61, p.z.abs()).oneMinus())
  const chevron = p.z.sub(p.x.abs().mul(0.89)).add(0.17)
  const stripe = smoothstep(0.048, 0.059, chevron.abs())
    .oneMinus()
    .max(smoothstep(0.019, 0.03, chevron.add(0.15).abs()).oneMinus())
  const color = mix(
    vec3(0.016, 0.07, 0.125),
    vec3(0.01, 0.61, 0.59),
    smoothstep(0.07, 0.08, chevron),
  )
  const graphic = mix(color, vec3(1, 0.7, 0.19), stripe)
  equipment.colorNode = mix(equipment.colorNode, graphic, print)
  equipment.emissiveNode = mix(
    (equipment.emissiveNode as T.Node<'vec3'> | null) ?? vec3(0),
    graphic.mul(0.19),
    print,
  )
  const mirror = new T.MeshStandardNodeMaterial({
    roughness: 0.115,
    metalness: 0.86,
    envMap: environment,
    envMapIntensity: miniature ? 0.92 : 1.21,
  })
  mirror.colorNode = miniature
    ? mix(vec3(0.39, 0.074, 0.018), vec3(0.057, 0.17, 0.36), rim)
    : mix(
        mix(vec3(0.75, 0.055, 0.009), vec3(1, 0.29, 0.029), smoothstep(0.072, 0.145, p.y)),
        vec3(0.076, 0.186, 0.46),
        smoothstep(0.128, 0.181, p.y).max(rim),
      )

  const helmetTint = uniform(0)
  const enamel = hard.clone()
  enamel.colorNode = mix(
    base,
    base.mul(vec3(0.065, 0.095, 0.13)),
    helmetTint.mul(smoothstep(0.3, 0.52, base.b)),
  )
  if (poly) {
    const stripe = smoothstep(0.011, 0.014, p.x.abs().sub(0.034).abs()).oneMinus()
    const paint = mix(vec3(0.023, 0.052, 0.124), vec3(1, 0.562, 0.076), stripe)
    enamel.colorNode = mix(enamel.colorNode, paint, smoothstep(0.046, 0.057, p.y))
    enamel.emissiveNode = paint.mul(0.17).mul(smoothstep(0.046, 0.057, p.y))
  }
  if (style === 'original') {
    // Twin racing stripes in helmet space, clear of the strap and goggles.
    const stripe = smoothstep(0.007, 0.01, p.x.abs().sub(0.032).abs())
      .oneMinus()
      .mul(smoothstep(0.117, 0.131, p.y))
    enamel.colorNode = mix(enamel.colorNode, vec3(0.96, 0.18, 0.032), stripe)
    enamel.emissiveNode = rim.mul(vec3(0.085, 0.12, 0.161))
  }
  enamel.colorNode = mix(enamel.colorNode, vec3(0.81, 0.91, 1), frost)
  if (miniature) {
    enamel.emissiveNode = rim
      .mul(vec3(0.329, 0.224, 0.118))
      .mul(air?.sun ?? 1)
      .mul(weave.r.mul(0.76).add(0.69))
    enamel.roughness = 0.23
  }
  const spill = floodLight(air)
  for (const m of [fabric, hard, equipment, enamel]) {
    m.emissiveNode = (m.colorNode as T.Node<'vec3'>)
      .mul(spill)
      .add((m.emissiveNode as T.Node<'vec3'> | null) ?? vec3(0))
  }

  return {
    fabric,
    jacket,
    hard,
    equipment,
    mirror,
    enamel,
    uniforms: { coating, lateral, shovel, helmetTint },
  }
}
