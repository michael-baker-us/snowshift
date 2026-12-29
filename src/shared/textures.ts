import type { ArtStyle } from './art.ts'
import { LoadingManager, TextureLoader, MirroredRepeatWrapping, SRGBColorSpace } from 'three/webgpu'
import { compact } from './launch.ts'

// Resolve Vite's hashed URLs before ImageLoader starts a request. Resizing a
// decoded image in a canvas would keep both copies alive during startup.
const manager = new LoadingManager()
if (compact) {
  const source = import.meta.glob<string>(
    ['../assets/*.{jpg,png,webp}', '../assets/{rally,surfaces,styles,ranges}/*.{jpg,png,webp}'],
    { eager: true, import: 'default' },
  )
  const mips = import.meta.glob<string>('../assets/mobile/**/*.{jpg,png,webp}', {
    eager: true,
    import: 'default',
  })
  const urls = new Map<string, string>()
  for (const [path, url] of Object.entries(source)) {
    const mip = mips[path.replace('/assets/', '/assets/mobile/')]
    if (mip) urls.set(url, mip)
  }
  manager.setURLModifier((url) => urls.get(url) ?? url)
}

export const textures = new TextureLoader(manager)

const illustrations = import.meta.glob<string>('../assets/styles/*.webp', {
  eager: true,
  import: 'default',
})
export function illustrated(name: string) {
  return illustrations['../assets/styles/' + name + '.webp']
}

export async function loadCloudDeck(style: ArtStyle) {
  if (style === 'original' || style === 'poly') return null
  const map = await textures.loadAsync(illustrated(style + '-clouds'))
  map.colorSpace = SRGBColorSpace
  map.wrapS = MirroredRepeatWrapping
  return map
}
