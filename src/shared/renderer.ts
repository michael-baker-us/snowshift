import { compact, mobile, recovery, loadFailed } from './launch.ts'
import { renderRatio } from './quality.ts'
import * as T from 'three/webgpu'

export function usesWebGPU(renderer: T.WebGPURenderer) {
  return 'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend === true
}

// All levels support the same URL switches. Pick the actual backend
// after init, since Three can fall back even when navigator.gpu exists.
export async function createRenderer(canvas: HTMLCanvasElement, exposure: number) {
  const params = new URLSearchParams(location.search)
  const renderer = new T.WebGPURenderer({
    canvas,
    antialias: !compact,
    alpha: false,
    powerPreference: 'high-performance',
    forceWebGL: recovery || params.has('webgl') || !navigator.gpu,
  })
  const lost = renderer.onDeviceLost.bind(renderer)
  renderer.onDeviceLost = (info) => {
    lost(info)
    loadFailed()
  }
  await renderer.init()
  addEventListener('pagehide', (event) => {
    if (!event.persisted) void renderer.dispose()
  })
  const gpu = usesWebGPU(renderer)
  canvas.dataset.renderer = gpu ? 'WebGPU' : 'WebGL2'
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = exposure
  return {
    renderer,
    gpu,
    mobile,
    lite: compact,
    stats: params.has('stats'),
  }
}

export type Display = Awaited<ReturnType<typeof createRenderer>>

export function pixelRatio(maxRatio: number, pixelBudget: number) {
  return renderRatio(
    innerWidth,
    innerHeight,
    devicePixelRatio,
    maxRatio,
    pixelBudget,
    compact,
    recovery,
  )
}
