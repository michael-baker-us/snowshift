import { LoadingManager, TextureLoader } from 'three/webgpu'
import { compact } from './launch.ts'

// Resolve Vite's hashed URLs before ImageLoader starts a request. Resizing a
// decoded image in a canvas would keep both copies alive during startup.
const manager = new LoadingManager()
if (compact) {
  const source = import.meta.glob<string>(
    ['../assets/*.{jpg,png,webp}', '../assets/{rally,surfaces}/*.{jpg,png,webp}'],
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
