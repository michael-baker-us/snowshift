import type { Page } from 'playwright'

declare global {
  interface Window {
    gpuRequests?: { textures: number; buffers: number }
  }
}

// Sum allocations requested through first draw. This estimates our own WebGPU
// workload, excluding driver overhead, alignment and the browser's swapchain.
// Intermediate allocations are counted even if released during setup.
function trackRequests() {
  if (typeof GPUDevice === 'undefined') return
  const device = GPUDevice.prototype
  const texture = device.createTexture,
    buffer = device.createBuffer
  const totals = { textures: 0, buffers: 0 }
  window.gpuRequests = totals
  const texelBytes: Record<string, number> = {
    r8unorm: 1,
    rg8unorm: 2,
    r16float: 2,
    depth16unorm: 2,
    rgba16float: 8,
    rg32float: 8,
    rgba32float: 16,
  }
  device.createTexture = function (options) {
    const t = texture.call(this, options)
    let w = t.width,
      h = t.height,
      d = t.depthOrArrayLayers
    for (let i = 0; i < t.mipLevelCount; i++) {
      totals.textures += w * h * d * t.sampleCount * (texelBytes[t.format] ?? 4)
      w = Math.max(1, w >> 1)
      h = Math.max(1, h >> 1)
      if (t.dimension === '3d') d = Math.max(1, d >> 1)
    }
    return t
  }
  device.createBuffer = function (options) {
    const b = buffer.call(this, options)
    totals.buffers += b.size
    return b
  }
}

export async function measureLoads(page: Page, url: string) {
  await page.addInitScript(trackRequests)
  const events = {
    pass: 'slalom',
    glacier: 'race',
    park: 'slopestyle',
    aurora: 'sprint',
    cinder: 'sprint',
    cloudbreak: 'sprint',
    sea: 'pots',
    wave: 'sprint',
    rally: 'sprint',
    plunge: 'sprint',
    surf: 'sprint',
    timber: 'race',
    strait: 'race',
  }
  for (const [level, event] of Object.entries(events)) {
    await page.goto(url + '?' + new URLSearchParams({ level, event }))
    await page.waitForSelector('#wl-go')
    const metrics = await page.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
      const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-renderer]')!
      const assets = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
      const gpu = window.gpuRequests
      return {
        renderer: canvas.dataset.renderer,
        readyMs: Math.round(performance.now()),
        pixels: canvas.width * canvas.height,
        assetMiB: +(assets.reduce((sum, r) => sum + r.encodedBodySize, 0) / 2 ** 20).toFixed(1),
        requestedMiB:
          gpu && (gpu.textures || gpu.buffers)
            ? Math.round((gpu.textures + gpu.buffers) / 2 ** 20)
            : undefined,
      }
    })
    console.log(level, metrics)
  }
}
