import { LoadingManager, TextureLoader, MirroredRepeatWrapping, SRGBColorSpace } from 'three/webgpu'
import { compact } from '../../game/launch.ts'

// Resolve Vite's hashed URLs before ImageLoader starts a request. Resizing a
// decoded image in a canvas would keep both copies alive during startup.
const manager = new LoadingManager()
const source = import.meta.glob<string>(
  ['../../assets/*.{jpg,png,webp}', '../../assets/{surfaces,styles,ranges}/*.{jpg,png,webp}'],
  { eager: true, import: 'default' },
)
if (compact) {
  const mips = import.meta.glob<string>('../../assets/mobile/**/*.{jpg,png,webp}', {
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

export function textureURL(path: string) {
  const url = source['../../assets/' + path]
  if (!url) throw new Error('Unknown texture ' + path)
  return url
}

export async function loadCloudDeck(path: string | null) {
  if (!path) return null
  const map = await textures.loadAsync(textureURL(path))
  map.colorSpace = SRGBColorSpace
  map.wrapS = MirroredRepeatWrapping
  return map
}
