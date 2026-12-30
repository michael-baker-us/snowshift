import type { Page } from 'playwright'
import { snowLevels } from '../src/snow/terrain/levels.ts'

declare global {
  interface Window {
    snowDraws?: { vertices: number; calls: number; upload: number; writes: number; pipelines: number }
  }
}

// Include shadows and instanced scenery. Renderer.info can reset between
// passes. Count actual draw submissions at the API boundary in this tab only.
export function trackDraws() {
  if (typeof GPURenderPassEncoder === 'undefined') return
  const pass = GPURenderPassEncoder.prototype
  const stats = { vertices: 0, calls: 0, upload: 0, writes: 0, pipelines: 0 }
  window.snowDraws = stats
  const create = GPUDevice.prototype.createRenderPipeline
  GPUDevice.prototype.createRenderPipeline = function (descriptor) {
    stats.pipelines++
    return create.call(this, descriptor)
  }
  const write = GPUQueue.prototype.writeBuffer
  GPUQueue.prototype.writeBuffer = function (buffer, offset, data, start, size) {
    stats.writes++
    const stride = 'BYTES_PER_ELEMENT' in data ? Number(data.BYTES_PER_ELEMENT) : 1
    stats.upload += size === undefined ? data.byteLength - (start ?? 0) * stride : size * stride
    write.call(this, buffer, offset, data, start, size)
  }
  const draw = pass.draw,
    indexed = pass.drawIndexed
  pass.draw = function (count, instances = 1, ...args) {
    stats.vertices += count * instances
    stats.calls++
    draw.call(this, count, instances, ...args)
  }
  pass.drawIndexed = function (count, instances = 1, ...args) {
    stats.vertices += count * instances
    stats.calls++
    indexed.call(this, count, instances, ...args)
  }
}

export async function measureSnow(page: Page, base: string) {
  await page.setViewportSize({ width: 402, height: 844 })
  // Keep the distance sample comparable with previous benchmark runs.
  await page.addInitScript(() => localStorage.setItem('downhill.unit', 'km'))
  await page.addInitScript(trackDraws)
  for (const level of snowLevels) {
    const url = new URL(base)
    url.searchParams.set('level', level)
    url.searchParams.set('standalone', '')
    url.searchParams.set(
      'rider',
      level === 'park' ? 'snowboarder' : level === 'cinder' ? 'snowmobile' : 'skier',
    )
    await page.goto(url.href)
    await page.click('#start')
    await page.keyboard.down('w')
    const result = await page.evaluate(async () => {
      const canvas = document.querySelector<HTMLCanvasElement>('#game')!
      const size = () => canvas.width + '×' + canvas.height
      const initial = size()
      const start = performance.now()
      const deltas: number[] = [],
        uploads: number[] = []
      const stats = window.snowDraws
      let last = 0,
        vertices = 0,
        draws = 0,
        next = 0
      const turns: [number, string | null][] = [
        [2800, 'ArrowRight'],
        [3200, 'ArrowLeft'],
        [3950, 'ArrowRight'],
        [4480, null],
      ]
      while (performance.now() - start < 6600) {
        const t = await new Promise<number>(requestAnimationFrame)
        if (last && t - start > 1100) {
          deltas.push(t - last)
          vertices += stats?.vertices ?? 0
          draws += stats?.calls ?? 0
          if (stats) uploads.push(stats.upload)
        }
        if (stats) stats.calls = stats.vertices = stats.upload = 0
        if (next < turns.length && t - start >= turns[next][0]) {
          const old = turns[next - 1]?.[1],
            code = turns[next++][1]
          if (old) window.dispatchEvent(new KeyboardEvent('keyup', { code: old }))
          if (code) window.dispatchEvent(new KeyboardEvent('keydown', { code }))
        }
        last = t
      }
      deltas.sort((a, b) => a - b)
      uploads.sort((a, b) => a - b)
      const n = deltas.length
      return {
        api: canvas.dataset.renderer,
        initial,
        final: size(),
        frames: n,
        medianMs: Math.round(deltas[Math.floor(n * 0.5)]),
        p95Ms: Math.round(deltas[Math.floor(n * 0.95)]),
        p99Ms: Math.round(deltas[Math.floor(n * 0.99)]),
        over33ms: deltas.filter((delta) => delta > 1000 / 30).length,
        p99UploadKiB: draws && uploads.length
          ? Math.round(uploads[Math.floor(uploads.length * 0.99)] / 1024)
          : undefined,
        triangles: draws ? Math.round(vertices / (3 * n)) : null,
        draws: draws ? Math.round(draws / n) : null,
        metres: document.querySelector('#meters')?.textContent,
      }
    })
    await page.keyboard.up('w')
    console.log(level, JSON.stringify(result))
  }
}
