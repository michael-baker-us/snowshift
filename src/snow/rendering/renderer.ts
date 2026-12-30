import { compact, mobile, limited, recovery, loadFailed } from '../../game/launch.ts'
import { readStyle, type ArtStyle } from '../../shared/art.ts'
import { artResolution, desktopSampling, renderRatio } from '../../game/quality.ts'
import * as T from 'three/webgpu'

// Level modules are imported after the startup recovery check.
export const initialStyle = recovery ? 'original' : readStyle(new URLSearchParams(location.search))

function usesWebGPU(renderer: T.WebGPURenderer) {
  return 'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend === true
}

// All levels support the same URL switches. Pick the actual backend
// after init, since Three can fall back even when navigator.gpu exists.
export async function createRenderer(canvas: HTMLCanvasElement, exposure: number, style: ArtStyle) {
  const params = new URLSearchParams(location.search)
  const renderer = new T.WebGPURenderer({
    canvas,
    antialias:
      !compact &&
      style !== 'pixel' &&
      desktopSampling(innerWidth, innerHeight, devicePixelRatio).antialias,
    alpha: false,
    powerPreference: 'high-performance',
    forceWebGL: recovery || params.has('webgl') || !navigator.gpu,
  })
  let retired = false
  let deviceLost = false
  const lost = renderer.onDeviceLost.bind(renderer)
  renderer.onDeviceLost = (info) => {
    if (retired) return
    deviceLost = true
    // A lost standby context must not interrupt the working ride.
    if (canvas.isConnected) {
      lost(info)
      loadFailed()
    }
  }
  await renderer.init()
  const gpu = usesWebGPU(renderer)
  function hide(event: PageTransitionEvent) {
    if (!event.persisted) void dispose()
  }
  addEventListener('pagehide', hide)
  async function dispose() {
    if (retired) return
    retired = true
    removeEventListener('pagehide', hide)
    // Three leaves caller-supplied WebGL canvases alive on disposal. Free
    // this context before starting another, especially on mobile Safari.
    const gl = !gpu ? canvas.getContext('webgl2') : undefined
    await renderer.dispose()
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  canvas.dataset.style = style
  if (style === 'pixel') canvas.style.imageRendering = 'pixelated'
  canvas.dataset.renderer = gpu ? 'WebGPU' : 'WebGL2'
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = exposure
  return {
    canvas,
    renderer,
    get deviceLost() {
      return deviceLost
    },
    style,
    dispose,
    artQuality: artResolution(
      style !== 'original' && mobile && gpu && devicePixelRatio > 1.25 && !limited,
      limited && !recovery,
    ),
    gpu,
    mobile,
    compact,
    limited,
    stats: params.has('stats'),
  }
}

export type Display = Awaited<ReturnType<typeof createRenderer>>

export function pixelRatio(style: ArtStyle, scale = 1) {
  if (style === 'pixel') return Math.min(0.31, 380 / Math.max(innerWidth, innerHeight))
  // Leave room for the extra color and depth surfaces on phones.
  const ratio = renderRatio(
    innerWidth,
    innerHeight,
    devicePixelRatio,
    2,
    desktopSampling(innerWidth, innerHeight, devicePixelRatio).pixels,
    compact,
    limited || recovery,
  )
  if (compact && style !== 'original') {
    return Math.min(
      devicePixelRatio,
      scale * Math.min(ratio, Math.sqrt(520000 / Math.max(1, innerWidth * innerHeight))),
    )
  }
  return ratio * scale
}
