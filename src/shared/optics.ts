import * as T from 'three/webgpu'
import { luminance, mix, screenSize, screenUV, smoothstep, uniform, vec3, vec4 } from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'

const looks = {
  gravel: { radius: 0.68, contact: 0.53, threshold: 1.36, glow: 0.26, vignette: 0.27, contrast: 0.12 },
  ocean: { radius: 1.24, contact: 0.4, threshold: 1.18, glow: 0.23, vignette: 0.29, contrast: 0.075 },
  alpine: { radius: 0.53, contact: 0.63, threshold: 1.51, glow: 0.16, vignette: 0.25, contrast: 0.085 },
}
type Look = keyof typeof looks
type RGB = T.Node<'vec3'>

// Project world velocity through the camera. The fragment shader supplies
// inverse distance so poles streak past without dragging the horizon.
export function projectFlow(
  out: T.Vector3,
  camera: T.PerspectiveCamera,
  x: number,
  y: number,
  z: number,
  gain: number,
) {
  if (!gain) return out.setScalar(0)
  const m = camera.matrixWorld.elements
  const focal = 0.5 / Math.tan((camera.fov * Math.PI) / 360)
  return out
    .set(
      (-(m[0] * x + m[1] * y + m[2] * z) * focal) / camera.aspect,
      (m[4] * x + m[5] * y + m[6] * z) * focal,
      -(m[8] * x + m[9] * y + m[10] * z),
    )
    .multiplyScalar(gain)
}

export function optics(
  renderer: T.WebGPURenderer,
  camera: T.PerspectiveCamera,
  beauty: T.PassNode,
  look: Look,
  phone: boolean,
  layers: {
    flow?: T.Vector3
    spray?: T.TextureNode
    shafts?: RGB
  } = {},
) {
  const style = looks[look]
  const hdr = beauty.getTextureNode('output')
  const depth = beauty.getTextureNode('depth')
  const edge = screenUV.sub(0.5)
  const radius = edge.length()
  const inverseDepth = mix(1 / camera.near, 1 / camera.far, depth.r)

  // Isolate the light source in the downsample itself. A red brake light
  // can carry very high energy while reading darker than white snow in luma.
  const glow = bloom(hdr, style.glow, 0.4, style.threshold)
  glow.setResolutionScale(phone ? 0.26 : 0.42)
  glow.highPassFn = ({ input, threshold }) => {
    const rgb = input.rgb.max(0)
    const peak = rgb.r.max(rgb.g).max(rgb.b)
    const energy = mix(luminance(rgb), peak, 0.48)
    const amount = smoothstep(threshold, threshold.add(0.85), energy)
    return vec4(rgb.mul(amount).div(peak.mul(0.032).add(1)), 1)
  }

  let lit: RGB = hdr.rgb
  if (layers.flow) {
    const flow = uniform(layers.flow)
    const shutter = smoothstep(0.24, 0.54, radius).mul(inverseDepth.min(0.8)).mul(0.0045)
    // Limit the gap between taps in physical pixels. Otherwise a fast-moving
    // fence post turns into several separate silhouettes at high resolution.
    const taps = phone ? 2 : 4
    const vector = edge.mul(flow.z).add(flow.xy).mul(shutter)
    const reach = vector.mul(screenSize).length()
    const step = vector.div(reach.div(1.42).max(taps))
    let total = hdr.rgb.mul(taps + 1)
    for (let i = 1; i <= taps; i++) {
      const delta = step.mul(i)
      const pair = hdr.sample(screenUV.sub(delta)).rgb.add(hdr.sample(screenUV.add(delta)).rgb)
      total = total.add(pair.mul(taps + 1 - i))
    }
    lit = total.div((taps + 1) ** 2)
  }
  if (!phone) {
    // GTAO can reconstruct normals from depth. Avoid an extra full-size
    // normal buffer, and fade contact shading out before it can stain haze.
    const contact = ao(depth, null!, camera)
    contact.resolutionScale = 0.5
    contact.samples.value = 8
    contact.radius.value = style.radius
    contact.thickness.value = style.radius * 0.83
    const local = smoothstep(0.004, 0.04, inverseDepth)
    const diffuse = smoothstep(0.65, 2, luminance(lit)).oneMinus()
    const occlusion = contact.getTextureNode().r.oneMinus().mul(style.contact)
    lit = lit.mul(occlusion.mul(local).mul(diffuse).oneMinus())
  }
  if (layers.spray) lit = lit.mul(layers.spray.a.oneMinus()).add(layers.spray.rgb)
  if (layers.shafts) lit = lit.add(layers.shafts)

  // Grade diffuse values in linear light before Three's single ACES output
  // transform. Preserve hue through the shoulder and keep night blacks black.
  const luma = luminance(lit)
  const shadows = smoothstep(0.015, 0.34, luma).oneMinus()
  const mid = smoothstep(0.045, 0.56, luma).sub(0.52).mul(style.contrast)
  const balance =
    look === 'gravel'
      ? vec3(-0.068, 0.009, 0.103)
      : look === 'ocean'
        ? vec3(-0.04, 0.048, 0.069)
        : vec3(-0.032, 0.013, 0.055)
  const graded = lit.mul(balance.mul(shadows).add(mid).add(1))
  const falloff = smoothstep(0.19, 0.78, radius).mul(style.vignette).oneMinus()
  return new T.RenderPipeline(renderer, vec4(graded.add(glow.rgb).mul(falloff), 1))
}
