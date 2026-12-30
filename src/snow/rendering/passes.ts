import * as T from 'three/webgpu'
import { pass } from 'three/tsl'
import { artPass, colorPass } from './artPass.ts'
import { optics } from '../camera/optics.ts'
import type { Display } from './renderer.ts'
import type { Air } from '../atmosphere/weather.ts'

// The fallback draws the spray directly into the scene. On WebGPU the
// lower-resolution spray pass samples the main scene's depth for occlusion.
export function createPasses(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  display: Display,
  air: Air,
  flowVector: T.Vector3,
) {
  const { renderer, style, mobile: phone, gpu, compact } = display
  if (!gpu || compact || style !== 'original')
    return { mistScene: scene, depth: undefined, screen: artPass(display, scene, camera) }

  // Full Original keeps its dedicated spray, bloom and camera optics.
  // Only one scene uses the full-size colour and depth surfaces at a time.
  const beauty = colorPass(renderer, scene, camera)
  const mistScene = new T.Scene()
  renderer.setClearColor(0, 0)
  const hazePass = pass(mistScene, camera)
  hazePass.setResolutionScale(phone ? 0.61 : 0.75)
  const spray = hazePass.getTextureNode('output')
  const depth = beauty.getTextureNode('depth')
  const pipeline = optics(renderer, camera, beauty, phone, {
    spray,
    flow: flowVector,
    shafts: air.shafts(depth, phone),
  })
  return {
    mistScene,
    depth: beauty.getTexture('depth'),
    screen: {
      target: beauty.renderTarget,
      async compile() {
        beauty.scene = scene
        await beauty.compileAsync(renderer)
        await hazePass.compileAsync(renderer)
      },
      render() {
        beauty.scene = scene
        pipeline.render()
      },
    },
  }
}
