import type { DataTexture } from 'three/webgpu'

// Bake deterministic texels once per mountain. Never bind the template to
// a renderer. Each view gets its own sampler settings and disposal events.
export function staticTexture(bake: () => DataTexture) {
  let tile: DataTexture | undefined
  return () => (tile ??= bake()).clone()
}
