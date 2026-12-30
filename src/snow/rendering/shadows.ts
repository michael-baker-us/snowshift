import { roofHeight } from '../crown/contact.ts'
import type { Position } from '../types.ts'
import type * as T from 'three/webgpu'
import {
  BackSide,
  DoubleSide,
  FrontSide,
  NodeMaterial,
  DirectionalLight,
  Mesh,
  ShadowNode,
  Sprite,
  Vector3,
} from 'three/webgpu'
import { center, height } from '../terrain/heightfield.ts'

// At golden hour the light runs almost parallel to the course. A tree
// or gondola well beyond the visible shadow can still cover nearby snow.
export const shadowRange = {
  full: 45,
  end: 78,
  casterFull: 100,
  casterEnd: 134,
}

// The regular compile only sees the colour pass. On WebGL prepare the
// detached view's depth programs with parallel shader compilation. On a
// fresh scene only the hidden snowmobile needs extra depth programs.
export async function compileDepth(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  casters: T.Object3D,
  variants?: Map<NodeMaterial, NodeMaterial>,
) {
  const sun = scene.children.find((part) => part instanceof DirectionalLight)
  if (!sun?.shadow.map) return
  const target = renderer.getRenderTarget()
  const override = scene.overrideMaterial
  const hidden: T.Object3D[] = []
  const originals = new Map<Mesh, NodeMaterial>()
  const base = new ShadowNode(sun).getShadowMaterial()
  let compiling: Promise<void>
  try {
    casters.traverseVisible((part) => {
      if ((part instanceof Mesh || part instanceof Sprite) && !part.castShadow) {
        hidden.push(part)
        part.visible = false
      } else if (variants && part instanceof Mesh && part.material instanceof NodeMaterial) {
        const source = part.material
        const depth = variants.get(source) ?? shadowVariant(renderer, base, source)
        if (!depth) return
        variants.set(source, depth)
        originals.set(part, source)
        part.material = depth
      }
    })
    scene.overrideMaterial = base
    renderer.setRenderTarget(sun.shadow.map)
    compiling = renderer.compileAsync(casters, sun.shadow.camera, scene)
  } finally {
    for (const [part, material] of originals) part.material = material
    for (const part of hidden) part.visible = true
    renderer.setRenderTarget(target)
    scene.overrideMaterial = override
  }
  await compiling
}

// Three r188 queues material references in compileAsync, then restores the
// shared depth override *before* compiling them. Snapshot each caster's
// actual mask and deformation so Three can compile those pipelines async.
// This optional renderer hook is version-specific. The regular zero-draw
// shadow pass below still covers every caster if the hook is unavailable.
function shadowVariant(renderer: T.WebGPURenderer, base: NodeMaterial, source: NodeMaterial) {
  const nodes = (
    renderer as T.WebGPURenderer & {
      _getShadowNodes?(material: NodeMaterial): Partial<NodeMaterial>
    }
  )._getShadowNodes?.(source)
  if (!nodes) return
  const depth = base.clone()
  depth.allowOverride = false
  // Match the override's cache key. Three resolves opaque node materials
  // to a null backdrop here, which has a distinct pipeline key from false.
  Object.assign(depth, { isShadowPassMaterial: true, transparent: source.transparent || null })
  depth.positionNode = nodes.positionNode ?? base.positionNode
  depth.colorNode = nodes.colorNode ?? base.colorNode
  depth.depthNode = nodes.depthNode ?? base.depthNode
  depth.alphaTest = source.alphaTest
  depth.side =
    source.shadowSide ??
    (source.side === DoubleSide ? DoubleSide : source.side === FrontSide ? BackSide : FrontSide)
  return depth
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
  return (s: Position & { roof?: boolean }, sun: Vector3) => {
    // Follow the mean grade instead of lifting the shadow map on jumps.
    // Snap in the light's own axes so a fixed sun keeps the same texel
    // lattice on the snow as the rider advances and changes direction.
    const d = s.d + 26
    // On a side trail the fall line can be 180 m away. Follow the
    // rider's corridor and terrain without chasing airborne height.
    const x = s.x + Math.max(-7, Math.min(7, (center(d) - s.x) * 0.5))
    const y =
      (s.roof ? roofHeight : height)(s.x, s.d) * 0.25 + (s.roof ? roofHeight : height)(x, d) * 0.75
    target.set(x, y - 1.45, -d)
    right.set(sun.z, 0, -sun.x).normalize()
    up.crossVectors(sun, right)
    snap(right, halfWidth)
    snap(up, halfHeight)
    light.position.copy(target).addScaledVector(sun, 144)
  }
}

// A colour compile doesn't exercise the per-material shadow overrides for
// animated trees, cloth, skis and clothing. Before switching views, warm the
// actual depth pipelines in small batches without rasterizing a full map.
export async function warmShadows(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  pause: () => Promise<void>,
  precompileVariants: boolean,
) {
  const variants = new Map<NodeMaterial, NodeMaterial>()
  try {
    if (precompileVariants) {
      await compileDepth(renderer, scene, scene, variants)
      await pause()
    }
    await bindShadows(renderer, scene, pause)
  } finally {
    // Retain the compiled pipelines until the real materials own them.
    for (const depth of variants.values()) depth.dispose()
  }
}

async function bindShadows(renderer: T.WebGPURenderer, scene: T.Scene, pause: () => Promise<void>) {
  const sun = scene.children.find((part) => part instanceof DirectionalLight)
  if (!sun?.shadow.map) return
  const { map, camera } = sun.shadow
  const target = renderer.getRenderTarget()
  const override = scene.overrideMaterial
  const renderObject = renderer.getRenderObjectFunction()
  const depth = new ShadowNode(sun).getShadowMaterial()
  let done = 0
  // The visible scene can use the same renderer between batches. Never
  // leave a shadow override or a custom draw function installed at a yield.
  for (;;) {
    const start = done
    let seen = 0
    const deadline = performance.now() + 3
    try {
      scene.overrideMaterial = depth
      renderer.setRenderTarget(map)
      renderer.setRenderObjectFunction((...args) => {
        if (!args[0].castShadow || ++seen <= start) return
        if (done > start && performance.now() >= deadline) return
        warmObject(renderer, args)
        done++
      })
      renderer.render(scene, camera)
    } finally {
      renderer.setRenderObjectFunction(renderObject)
      renderer.setRenderTarget(target)
      scene.overrideMaterial = override
    }
    if (done >= seen) break
    await pause()
  }
}

// Pipeline selection and binding happen before the vertex draw. Preserve
// the real material, geometry layout and target but submit no triangles.
function warmObject(
  renderer: T.WebGPURenderer,
  args: Parameters<T.WebGPURenderer['renderObject']>,
) {
  const range = args[3].drawRange
  const count = range.count
  try {
    range.count = 0
    renderer.renderObject(...args)
  } finally {
    range.count = count
  }
}

export function warmOutput(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  draw: () => void,
  offscreen?: T.RenderTarget,
) {
  const sun = scene.children.find((part) => part instanceof DirectionalLight)
  const shadow = sun?.shadow
  const auto = shadow?.autoUpdate ?? false
  const previous = renderer.getRenderObjectFunction()
  const target = offscreen ? renderer.getRenderTarget() : null
  try {
    if (shadow) shadow.autoUpdate = false
    if (offscreen) renderer.setRenderTarget(offscreen)
    renderer.setRenderObjectFunction((...args) => warmObject(renderer, args))
    draw()
  } finally {
    renderer.setRenderObjectFunction(previous)
    if (offscreen) renderer.setRenderTarget(target)
    if (shadow) shadow.autoUpdate = auto
  }
}
