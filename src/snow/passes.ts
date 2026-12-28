import * as T from 'three/webgpu'
import { pass } from 'three/tsl'
import { style } from '../shared/renderer.ts'
import { optics } from '../shared/optics.ts'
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
  if (!gpu || lite || style !== 'original')
    return { mistScene: scene, depth: undefined, pipeline: undefined }
  const beauty = pass(scene, camera)
  const mistScene = new T.Scene()
  renderer.setClearColor(0, 0)
  const hazePass = pass(mistScene, camera)
  hazePass.setResolutionScale(phone ? 0.61 : 0.75)
  const spray = hazePass.getTextureNode('output')
  const depth = beauty.getTextureNode('depth')
  const pipeline = optics(renderer, camera, beauty, 'alpine', phone, {
    spray,
    flow: flowVector,
    shafts: air.shafts(depth, phone),
  })
  return { mistScene, depth: beauty.getTexture('depth'), pipeline }
}
