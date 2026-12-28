import * as T from 'three/webgpu'
import { mix, positionWorld, smoothstep, texture, uniform, vec2, vec4 } from 'three/tsl'

// The boat's fine shadow map covers just 36 m. The static coast gets a
// separate sun view, reused across frames, both cameras and all wave motion.
export const landLayer = 1
export function coastalShadow(size: number) {
  const extent = 395
  const camera = new T.OrthographicCamera(-extent, extent, extent, -extent, 1, 1800)
  camera.layers.set(landLayer)
  const caster = new T.MeshBasicMaterial({ side: T.DoubleSide, fog: false })
  const depthTexture = new T.DepthTexture(size, size)
  const target = new T.RenderTarget(size, size, { depthTexture })
  const matrix = uniform(new T.Matrix4())
  const clip = matrix.mul(vec4(positionWorld, 1))
  const uv = clip.xy.mul(vec2(0.5, -0.5)).add(0.5)
  const fade = smoothstep(0.84, 1, clip.xy.abs().x.max(clip.xy.abs().y))
  // Average comparisons, not depths, at the edge of an occluder.
  function tap(x: number, y: number) {
    const depth = texture(depthTexture, uv.add(vec2(x / size, y / size))).r
    return smoothstep(0.00046, 0.00183, clip.z.sub(depth))
  }
  const shade = tap(-0.43, 0.27)
    .add(tap(0.43, -0.27))
    .add(tap(-0.27, -0.43))
    .add(tap(0.27, 0.43))
    .mul(0.25)
  const sunlight = mix(shade.oneMinus(), 1, fade)
  const last = new T.Vector3()
  const focus = new T.Vector3(0, 20, -85)
  function update(renderer: T.WebGPURenderer, scene: T.Scene, sun: T.Vector3, courseZ?: number) {
    const z = courseZ === undefined ? -85 : Math.round(courseZ / 240) * 240 - 85
    if (last.distanceToSquared(sun) < 0.000001 && z === focus.z) return
    focus.z = z
    last.copy(sun)
    camera.position.copy(focus).addScaledVector(sun, 900)
    camera.lookAt(focus)
    camera.updateMatrixWorld()
    scene.overrideMaterial = caster
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    scene.overrideMaterial = null
    matrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (camera.coordinateSystem === T.WebGLCoordinateSystem) {
      matrix.value.premultiply(new T.Matrix4().makeScale(1, 1, 0.5))
      matrix.value.elements[14] += 0.5
    }
  }
  return { sunlight, update }
}
