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

const loader = new TextureLoader(manager)

// onload only guarantees that the bytes arrived. Wait for decode away
// from the render task, before copyExternalImageToTexture can force it.
export async function loadTexture(url: string) {
  const map = await loader.loadAsync(url)
  const image = map.image as HTMLImageElement
  if (image.decode) {
    try {
      await image.decode()
    } catch (error) {
      if (!image.naturalWidth) throw error
    }
  }
  return map
}

export function textureURL(path: string) {
  const url = source['../../assets/' + path]
  if (!url) throw new Error('Unknown texture ' + path)
  return url
}

export async function loadCloudDeck(path: string | null) {
  if (!path) return null
  const map = await loadTexture(textureURL(path))
  map.colorSpace = SRGBColorSpace
  map.wrapS = MirroredRepeatWrapping
  return map
}
