import { rideHost } from '../../game/rideHost.ts'
import { compact, ios, mobile, limited, recovery, loadFailed } from '../../game/launch.ts'
import { readStyle, type ArtStyle } from '../../shared/art.ts'
import { artResolution, desktopSampling, renderRatio } from '../../game/quality.ts'
import * as T from 'three/webgpu'

// Level modules are imported after the startup recovery check.
export const initialStyle = readStyle(new URLSearchParams(location.search))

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
  // Removing an iframe need not deliver pagehide on Safari. Release the
  // device explicitly when the carousel moves to a different mountain.
  const signal = rideHost?.signal
  const release = () => void dispose()
  if (signal?.aborted) {
    await dispose()
    signal.throwIfAborted()
  }
  signal?.addEventListener('abort', release, { once: true })
  async function dispose() {
    if (retired) return
    retired = true
    signal?.removeEventListener('abort', release)
    removeEventListener('pagehide', hide)
    // Three leaves caller-supplied WebGL canvases alive on disposal. Free
    // this context before starting another, especially on mobile Safari.
    const gl = !gpu ? canvas.getContext('webgl2') : undefined
    await renderer.dispose()
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  showStyle(canvas, style)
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
    // A live switch on mobile reuses this display and its measured scale.
    artQuality: artResolution(mobile, (ios || limited) && !recovery),
    gpu,
    mobile,
    compact,
    limited: ios || limited || recovery,
    stats: params.has('stats'),
  }
}

export type Display = Awaited<ReturnType<typeof createRenderer>>

export function showStyle(canvas: HTMLCanvasElement, style: ArtStyle) {
  canvas.dataset.style = style
  canvas.style.imageRendering = style === 'pixel' ? 'pixelated' : ''
}

export function pixelRatio(style: ArtStyle, scale = 1) {
  if (!mobile && style === 'pixel') return Math.min(0.31, 380 / Math.max(innerWidth, innerHeight))
  // Leave room for the extra color and depth surfaces on phones.
  const ratio = renderRatio(
    innerWidth,
    innerHeight,
    devicePixelRatio,
    2,
    desktopSampling(innerWidth, innerHeight, devicePixelRatio).pixels,
    compact,
    ios || limited || recovery,
  )
  return ratio * scale
}
