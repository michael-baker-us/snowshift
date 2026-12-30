import type { Texture } from 'three/webgpu'

// Bake deterministic texels once per mountain. Never bind the template to
// a renderer. Reuse a sampler only for identical settings on one device.
export function staticTexture<T extends Texture>(bake: () => T) {
  let tile: T | undefined
  let shared: T | undefined
  return (reuse = false) => {
    tile ??= bake()
    return reuse ? (shared ??= tile.clone()) : tile.clone()
  }
}
