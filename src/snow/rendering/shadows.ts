import type { Position } from '../types.ts'
import type * as T from 'three/webgpu'
import { DirectionalLight, ShadowNode, Vector3 } from 'three/webgpu'
import { center, height } from '../terrain/heightfield.ts'

// At golden hour the light runs almost parallel to the course. A tree
// or gondola well beyond the visible shadow can still cover nearby snow.
export const shadowRange = {
  full: 45,
  end: 78,
  casterFull: 100,
  casterEnd: 134,
}

// The regular compile only sees the colour pass. The snowmobile's instanced
// tread and two-sided panels also need distinct depth pipelines. Reuse the
// light's shadow material and target without drawing into the live map.
export async function compileMachineShadows(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  machine: T.Object3D,
) {
  const sun = scene.children.find((part) => part instanceof DirectionalLight)
  if (!sun?.shadow.map) return
  const target = renderer.getRenderTarget()
  const override = scene.overrideMaterial
  try {
    scene.overrideMaterial = new ShadowNode(sun).getShadowMaterial()
    renderer.setRenderTarget(sun.shadow.map)
    await renderer.compileAsync(machine, sun.shadow.camera, scene)
  } finally {
    renderer.setRenderTarget(target)
    scene.overrideMaterial = override
  }
}

export function shadowRig(light: T.DirectionalLight, size: number) {
  const halfWidth = 32,
    halfHeight = 28
  const { shadow } = light
  shadow.mapSize.set(size, size)
  Object.assign(shadow.camera, {
    left: -halfWidth,
    right: halfWidth,
    bottom: -halfHeight,
    top: halfHeight,
    near: 1,
    far: 196,
  })
  shadow.camera.updateProjectionMatrix()
  const right = new Vector3()
  const up = new Vector3()
  const target = light.target.position
  function snap(axis: T.Vector3, halfSpan: number) {
    const step = (2 * halfSpan) / size
    const projected = target.dot(axis)
    target.addScaledVector(axis, Math.round(projected / step) * step - projected)
  }
  return (s: Position, sun: Vector3) => {
    // Follow the mean grade instead of lifting the shadow map on jumps.
    // Snap in the light's own axes so a fixed sun keeps the same texel
    // lattice on the snow as the rider advances and changes direction.
    const d = s.d + 26
    // On a side trail the fall line can be 180 m away. Follow the
    // rider's corridor and terrain without chasing airborne height.
    const x = s.x + Math.max(-7, Math.min(7, (center(d) - s.x) * 0.5))
    const y = height(s.x, s.d) * 0.25 + height(x, d) * 0.75
    target.set(x, y - 1.45, -d)
    right.set(sun.z, 0, -sun.x).normalize()
    up.crossVectors(sun, right)
    snap(right, halfWidth)
    snap(up, halfHeight)
    light.position.copy(target).addScaledVector(sun, 144)
  }
}
