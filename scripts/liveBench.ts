import type { Page } from 'playwright'
import { styleOrder } from '../src/shared/art.ts'
import { trackDraws } from './snowBench.ts'

// Exercise the same hosted preview, drop and live buttons as a player.
// Keep the timing loop inside the frame so automation latency is excluded.
export async function measureLive(page: Page, address: URL) {
  await page.addInitScript(trackDraws)
  address.searchParams.set('home', process.argv.includes('--park') ? 'park' : 'pass')
  address.searchParams.set('style', 'original')
  address.searchParams.set('rider', 'skier')
  await page.goto(address.href)
  await page.waitForSelector('#mountain[data-live]', { timeout: 60000 })
  const previewMs = await page.evaluate(() => Math.round(performance.now()))
  const ride = page.frames().find((frame) => frame.parentFrame())!
  await page.click('#play')
  await ride.waitForSelector('body[data-state=running] #live-style')
  console.log(
    'Navigation to live preview (ms)',
    previewMs,
    '·',
    await ride.getAttribute('#game', 'data-renderer'),
  )
  const options = {
    looks: [...styleOrder.slice(1), styleOrder[0]],
    sustained: process.argv.includes('--sustained'),
  }
  const results = await ride.evaluate(async ({ looks, sustained }) => {
    if (sustained) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))
    const stats =
      document.getElementById('game')!.dataset.renderer === 'WebGPU' ? window.snowDraws : undefined
    const style = document.getElementById('live-style')!
    const controls = ['live-rider', 'camera', 'live-weather', 'live-lighting']
    const results = []
    let last = performance.now()
    async function sample(phase: string, ids: string[], count: number, interval: number) {
      const buttons = ids.map((id) => document.getElementById(id)!)
      const gaps: number[] = []
      const vertices = stats?.vertices ?? 0
      const writes = stats?.writes ?? 0
      const pipelines = stats?.pipelines ?? 0
      const start = last
      let due = start,
        taps = 0,
        longestResponse = 0,
        longestSwap = 0
      const requested: number[] = []
      const changesStyles = buttons.includes(style)
      const observer = new MutationObserver(() => {
        if (requested.length)
          longestSwap = Math.max(longestSwap, performance.now() - requested.shift()!)
      })
      if (changesStyles) observer.observe(document.getElementById('slope')!, { childList: true })
      do {
        const now = performance.now()
        const tap = taps < count && now >= due
        if (tap) {
          if (changesStyles) requested.push(now)
          for (const button of buttons) button.click()
          due = now + interval
          taps++
        }
        await new Promise(requestAnimationFrame)
        const t = performance.now()
        if (tap && buttons.length) longestResponse = Math.max(longestResponse, t - now)
        gaps.push(t - last)
        last = t
        if (t - start > 60000) throw new Error('Timed out during ' + phase)
      } while (taps < count || last < due || style.ariaBusy === 'true')
      observer.disconnect()
      if (requested.length) throw new Error('Missing style handoff during ' + phase)
      gaps.sort((a, b) => a - b)
      return {
        phase,
        fps: Math.round((1000 * gaps.length) / (last - start)),
        p95Ms: Math.round(gaps[Math.floor(gaps.length * 0.95)]),
        p99Ms: Math.round(gaps[Math.floor(gaps.length * 0.99)]),
        maxMs: Math.round(gaps.at(-1)!),
        over33ms: gaps.filter((gap) => gap > 1000 / 30).length,
        worstTapToFrameMs: Math.round(longestResponse) || undefined,
        worstTapToSwapMs: Math.round(longestSwap) || undefined,
        trianglesK: stats && Math.round((stats.vertices - vertices) / (3000 * gaps.length)),
        writesPerFrame: stats && Math.round((stats.writes - writes) / gaps.length),
        syncPipelines: stats && stats.pipelines - pipelines,
        elapsedMs: Math.round(last - start),
      }
    }
    results.push(await sample('drop', [], 1, 1500))
    results.push(await sample('cruise', [], 1, sustained ? 8500 : 2100))
    if (sustained) {
      for (const label of looks) results.push(await sample(label, ['live-style'], 1, 3300))
    } else {
      for (const id of controls) {
        const count = id === 'camera' ? 4 : id === 'live-rider' ? 6 : 7
        results.push(await sample(id, [id], count, 420))
      }
      results.push(await sample('mixed', controls, 8, 180))
      results.push(await sample('styles', ['live-style'], looks.length, 1050))
    }
    results.push(await sample('burst', [...controls, 'live-style'], looks.length, 135))
    results.push(await sample('recovery', [], 1, 2000))
    return results
  }, options)
  console.table(results)
}
