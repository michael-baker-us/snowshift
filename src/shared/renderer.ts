import { compact, mobile, recovery, loadFailed } from './launch.ts'
import { readStyle } from './art.ts'
import { artResolution, renderRatio } from './quality.ts'
import * as T from 'three/webgpu'

// Level modules are imported after the startup recovery check.
export const style = recovery ? 'original' : readStyle(new URLSearchParams(location.search))

export function usesWebGPU(renderer: T.WebGPURenderer) {
  return 'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend === true
}

// All levels support the same URL switches. Pick the actual backend
// after init, since Three can fall back even when navigator.gpu exists.
export async function createRenderer(canvas: HTMLCanvasElement, exposure: number) {
  const params = new URLSearchParams(location.search)
  const renderer = new T.WebGPURenderer({
    canvas,
    antialias: !compact && style !== 'pixel',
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
  canvas.dataset.style = style
  if (style === 'pixel') canvas.style.imageRendering = 'pixelated'
  canvas.dataset.renderer = gpu ? 'WebGPU' : 'WebGL2'
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = exposure
  return {
    renderer,
    artQuality:
      style === 'miniature' || style === 'painterly'
        ? artResolution(mobile && gpu && devicePixelRatio > 1.25 && !params.has('lite'))
        : undefined,
    gpu,
    mobile,
    lite: compact,
    stats: params.has('stats'),
  }
}

export type Display = Awaited<ReturnType<typeof createRenderer>>

export function pixelRatio(maxRatio: number, pixelBudget: number, scale = 1) {
  if (style === 'pixel') return Math.min(0.31, 380 / Math.max(innerWidth, innerHeight))
  // Leave room for the extra color and depth surfaces on phones.
  const ratio = renderRatio(
    innerWidth,
    innerHeight,
    devicePixelRatio,
    maxRatio,
    pixelBudget,
    compact,
    recovery,
  )
  if (compact && style !== 'original') {
    return Math.min(
      devicePixelRatio,
      scale * Math.min(ratio, Math.sqrt(520000 / Math.max(1, innerWidth * innerHeight))),
    )
  }
  return ratio * scale
}
