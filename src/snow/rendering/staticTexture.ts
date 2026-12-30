import type { Texture } from 'three/webgpu'

// Bake deterministic texels once per mountain. Never bind the template to
// a renderer. Each view gets its own sampler settings and disposal events.
export function staticTexture<T extends Texture>(bake: () => T) {
  let tile: T | undefined
  return () => (tile ??= bake()).clone()
}
