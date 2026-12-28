import * as T from 'three/webgpu'
import { pass, screenUV, uniform, smoothstep, vec4, mix as blend } from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import type { Display } from '../shared/renderer.ts'
import type { Air } from './atmosphere/weather.ts'

// The fallback draws the spray directly into the scene. On WebGPU the
// lower-resolution spray pass samples the main scene's depth for occlusion.
export function createPasses(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  display: Display,
  air: Air,
  flowVector: T.Vector3,
) {
  const { renderer, mobile: phone, gpu, lite } = display
  if (!gpu || lite) return { mistScene: scene, depth: undefined, pipeline: undefined }
  const beauty = pass(scene, camera)
  const mistScene = new T.Scene()
  renderer.setClearColor(0, 0)
  const hazePass = pass(mistScene, camera)
  hazePass.setResolutionScale(phone ? 0.61 : 0.75)
  const spray = hazePass.getTextureNode('output')
  const hdr = beauty.getTextureNode('output')
  const halo = bloom(hdr, 0.18, 0.49, 1.08)
  halo.setResolutionScale(phone ? 0.28 : 0.46)
  // Short directional exposure in the existing composite. Leave the
  // central rider, jump lip and HUD crisp. No velocity pass or history.
  const flow = uniform(flowVector)
  const offset = screenUV.sub(0.5)
  const edge = offset.length()
  const depth = beauty.getTextureNode('depth').r
  const inverseDepth = blend(1 / camera.near, 1 / camera.far, depth)
  const shutter = smoothstep(0.23, 0.51, edge).mul(inverseDepth.min(0.8)).mul(0.0045)
  const smear = offset.mul(flow.z).add(flow.xy).mul(shutter).clamp(-0.014, 0.014)
  const sides = hdr.sample(screenUV.sub(smear)).rgb.add(hdr.sample(screenUV.add(smear)).rgb)
  let lit = hdr.rgb.mul(0.5).add(sides.mul(0.25))
  if (!phone) {
    // Reconstruct normals from the existing depth target, without a second
    // geometry pass. Limit AO to local contact points.
    // The add-on accepts null to reconstruct normals from depth.
    const contact = ao(beauty.getTextureNode('depth'), null!, camera)
    contact.resolutionScale = 0.5
    contact.samples.value = 8
    contact.radius.value = 0.53
    contact.thickness.value = 0.48
    lit = lit.mul(contact.getTextureNode().r.mul(0.72).add(0.28))
  }
  const falloff = smoothstep(0.14, 0.78, edge).mul(0.28).oneMinus()
  const pipeline = new T.RenderPipeline(
    renderer,
    vec4(
      lit
        .mul(spray.a.oneMinus())
        .add(spray.rgb)
        .add(halo.rgb)
        .add(air.shafts(beauty.getTextureNode('depth'), phone))
        .mul(falloff),
      1,
    ),
  )
  return { mistScene, depth: beauty.getTexture('depth'), pipeline }
}
