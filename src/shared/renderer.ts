import * as T from 'three/webgpu'

export function usesWebGPU(renderer: T.WebGPURenderer) {
  return 'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend === true
}

// Both scenes support the same URL switches. Pick the actual backend
// after init, since Three can fall back even when navigator.gpu exists.
export async function createRenderer(canvas: HTMLCanvasElement, exposure: number) {
  const params = new URLSearchParams(location.search)
  const renderer = new T.WebGPURenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    forceWebGL: params.has('webgl') || !navigator.gpu,
  })
  await renderer.init()
  const gpu = usesWebGPU(renderer)
  canvas.dataset.renderer = gpu ? 'WebGPU' : 'WebGL2'
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = exposure
  return {
    renderer,
    gpu,
    mobile: matchMedia('(pointer:coarse)').matches,
    lite: params.has('lite'),
    stats: params.has('stats'),
  }
}

export type Display = Awaited<ReturnType<typeof createRenderer>>

export function pixelRatio(maxRatio: number, pixelBudget: number) {
  return Math.min(devicePixelRatio, maxRatio, Math.sqrt(pixelBudget / (innerWidth * innerHeight)))
}
