import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  mix,
  output,
  positionView,
  positionWorld,
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl'
import { crystalMap, pileScale, pileBase } from './batting.ts'
import type { Air } from './atmosphere/weather.ts'
import type { SnowSurface } from './snowArt.ts'

type Scalar = T.Node<'float'>

// The snowplough angle opens the tails and brings the tips together.
// Continue along the blade to the tail, then hold that width for the plume.
export function bladeMargin(lateral: Scalar, behind: Scalar, spacing: Scalar, wedge: Scalar) {
  return lateral.abs().sub(spacing).sub(behind.clamp(-0.92, 0.84).mul(wedge))
}

export function miniaturePowder(
  air: Air,
  s: SnowSurface,
  relative: T.Node<'vec2'>,
  shade: Scalar,
  close: Scalar,
) {
  const { wadding, depth, lip, slope, contact, equipment, lateralGap } = s
  const point = positionWorld.xz
  const ray = positionWorld.sub(cameraPosition).normalize()
  const distance = positionView.z.negate().div(s.focus.max(1))
  const far = smoothstep(0.953, 3.58, distance)
  const near = smoothstep(0.404, 0.777, distance).oneMinus()
  const softness = near.mul(1.51).add(far.mul(1.29))
  const backlight = ray.dot(air.direction).max(0).mul(0.3).add(0.7)
  const sun = air.sun.mul(backlight)
  // Matched to the raised bedding. Layers of smaller overlapping wisps
  // fill in the gaps, with a different orientation on each scale.
  const pillow = texture(wadding, point.mul(pileScale)).bias(softness.add(0.52))
  const bed = point.mul(vec2(1.29, 0.569))
  const axis = vec2(bed.x.mul(0.8).add(bed.y.mul(0.6)), bed.y.mul(0.8).sub(bed.x.mul(0.6)))
  const curls = texture(wadding, axis.mul(0.463)).bias(softness.add(0.27))
  const fuzz = texture(wadding, bed.mul(0.988)).bias(softness.add(0.25))
  const tips = texture(wadding, axis.mul(1.32)).bias(softness)
  const lint = curls.r.mul(0.42).add(fuzz.r.mul(0.37)).add(tips.r.mul(0.31)).sub(0.284)
  const fringe = pillow.r.sub(pileBase).mul(0.466).add(lint)
  const relief = pillow.gb.sub(0.5).dot(air.direction.xz)
  const nearPile = far.mul(-0.676).add(1)
  const wool = fringe.mul(nearPile.mul(0.107).add(0.199)).add(relief.mul(sun).mul(0.145))

  // Under pressure the fibres bend down instead of disappearing. Feather
  // the boundary along the grain of the material as the cut packs tighter.
  const steep = smoothstep(0.06, 0.77, slope.xz.length())
  const worn = smoothstep(0.016, 0.246, depth.add(lint.mul(0.13).mul(steep)))
  const packed = worn.mul(steep.mul(-0.287).add(1))
  const bank = smoothstep(0.008, 0.131, lip).max(steep.mul(0.71)).mul(packed.oneMinus())
  const crest = bank.mul(fringe.mul(1.48).add(1))
  const gate = point.sub(s.gate.xy)
  const post = vec2(gate.x.abs().sub(s.gate.z), gate.y).length().add(fringe.mul(0.091)).abs()
  const cuff = smoothstep(0.036, 0.117, post)
    .mul(smoothstep(0.125, 0.34, post).oneMinus())
    .mul(s.gate.w)
  const behind = relative.dot(vec2(equipment.y, equipment.x))
  const margin = bladeMargin(lateralGap, behind, equipment.z, s.wedge)
  const sole = smoothstep(0.035, 0.118, margin.abs())
    .oneMinus()
    .mul(smoothstep(0.734, 0.961, behind.abs()).oneMinus())
    .mul(contact.z.pow(4))
  const root = smoothstep(0.067, 0.159, post).oneMinus().mul(s.gate.w)

  // Cool diffuse light penetrates the pile. Even in the shadow of a pine,
  // light is scattered forward through the uppermost tufts towards the eye.
  const grazing = smoothstep(0.327, 0.741, distance).mul(smoothstep(1.04, 1.697, distance).oneMinus())
  const shadeTint = vec3(0.041, 0.082, 0.198)
  const sky = vec3(0.067, 0.117, 0.254).add(output.rgb.mul(far.mul(0.084).add(0.054)))
  const occlusion = smoothstep(0.09, 0.98, attribute('ao', 'float')).mul(0.53).add(0.47)
  const filtered = air.powderLight.add(fringe.mul(0.066).mul(sun))
  const plush = smoothstep(0.457, 0.856, distance)
  const grazingLight = sun.mul(grazing.mul(0.294).add(close.mul(0.134)).add(far.mul(0.158)).sub(0.143))
  const softSun = filtered.mul(plush.mul(0.776).add(0.176)).add(grazingLight).max(0)
  const transmitted = vec3(0.386, 0.245, 0.214).mul(softSun)
  const low = mix(sky.add(transmitted), shadeTint, shade.pow(0.697))
  const bedLight = low.mul(mix(vec3(1), vec3(0.759, 0.78, 0.835), packed))
  const track = mix(bedLight, vec3(0.148, 0.161, 0.229), packed.mul(0.55))
  const diffuse = track
    .mul(wool.mul(packed.mul(-0.287).add(1)).add(1))
    .mul(sole.mul(-0.476).add(1))
    .mul(root.mul(-0.671).add(1))

  // Most of the light spreads through a clump. A few fibre ends and larger
  // crystals return a concentrated highlight, at different viewing angles.
  const map = crystalMap()
  const flakes = texture(map, axis.mul(0.594)).bias(softness.mul(1.15).add(0.114))
  const beads = texture(map, bed.mul(1.16)).bias(softness.mul(1.11).add(0.26))
  const phase = ray.x.mul(31).add(ray.z.mul(49)).add(pillow.r.mul(2.3)).sin()
  const highlights = flakes.r
    .mul(0.237)
    .add(beads.r.mul(0.368))
    .add(curls.a.mul(0.17))
    .add(fuzz.a.mul(0.194))
    .add(tips.a.mul(0.257))
    .mul(phase.mul(0.342).add(0.93))
    .add(smoothstep(0.34, 0.736, beads.r).mul(1.25))
    .add(smoothstep(0.43, 0.758, flakes.r).mul(1.34))
  const across = lateralGap.mul(air.direction.x.mul(8).clamp(-1, 1)).mul(2.4).add(0.62).clamp()
  const outside = smoothstep(0.051, 0.163, margin)
  const stream = smoothstep(0.22, 0.9, behind)
    .mul(smoothstep(1.187, 2.356, behind).oneMinus())
    .mul(s.motion)
    .mul(contact.z)
  const flyaway = smoothstep(0.079, 0.456, margin).oneMinus().mul(s.shear.oneMinus())
  const spray = crest
    .sqrt()
    .mul(0.255)
    .add(flyaway.mul(0.745))
    .mul(stream)
    .mul(outside)
    .mul(across.add(0.101))
  const sunward = slope.xz
    .dot(air.direction.xz.mul(vec2(6, 0.77)))
    .mul(1.77)
    .clamp()
  // Small grains on the ridge glow where their loose ends turn into
  // the sun. The tightest curl lies beside the packed groove.
  const curl = steep.mul(packed.oneMinus()).mul(0.155)
  const trim = crest.mul(sunward.mul(0.232).add(0.061)).add(curl)
  const open = shade.mul(-0.946).add(1)
  const halo = trim.mul(open.mul(0.767).add(0.233)).add(spray.mul(0.984)).add(cuff.mul(open).mul(0.235))
  const sparkle = highlights
    .mul(near.mul(-0.65).add(1))
    .mul(nearPile.pow(1.8))
    .mul(open.mul(bank.mul(0.761).add(1)).add(spray.mul(10.2)))
    .mul(packed.mul(-0.88).add(1))
  return diffuse.add(vec3(1, 0.701, 0.579).mul(halo.add(sparkle)).mul(sun)).mul(occlusion)
}
