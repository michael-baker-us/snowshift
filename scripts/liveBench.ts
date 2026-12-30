import type { SnowLevel } from '../src/snow/terrain/levels.ts'
import type { Page } from 'playwright'
import { styleOrder } from '../src/shared/art.ts'
import { trackDraws } from './snowBench.ts'

// Exercise the same hosted preview, drop and live buttons as a player.
// Keep the timing loop inside the frame so automation latency is excluded.
export async function measureLive(page: Page, address: URL, level: SnowLevel) {
  await page.addInitScript(trackDraws)
  address.searchParams.set('home', level)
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
    jumps: process.argv.includes('--jumps'),
    cold: process.argv.includes('--cold'),
  }
  const results = await ride.evaluate(async ({ looks, sustained, jumps, cold }) => {
    function key(code: string, down: boolean) {
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    }
    const slope = document.getElementById('slope')!
    const surface = document.getElementById('game')!
    if (sustained || jumps) key('KeyW', true)
    const stats =
      document.getElementById('game')!.dataset.renderer === 'WebGPU' ? window.snowDraws : undefined
    const style = document.getElementById('live-style')!
    const controls = ['live-rider', 'camera', 'live-weather', 'live-lighting']
    const results = []
    let last = performance.now()
    async function sample(
      phase: string,
      ids: string[],
      count: number,
      interval: number,
      jump = false,
    ) {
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
      let airborneSwaps = 0
      let release = start + 260
      let retry = start + 1000
      if (jump) key('KeyJ', true)
      const requested: number[] = []
      const changesStyles = buttons.includes(style)
      const current = () => document.getElementById('game')!.dataset.style!
      const expected = looks[(looks.indexOf(current() as typeof looks[number]) + count) % looks.length]
      const coalesce = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1
      const observer = new MutationObserver(() => {
        if (!requested.length) return
        if (slope.dataset.airborne === 'true') airborneSwaps++
        longestSwap = Math.max(longestSwap, performance.now() - requested.shift()!)
      })
      if (changesStyles)
        observer.observe(slope, { childList: true, subtree: true, attributeFilter: ['data-style'] })
      do {
        const now = performance.now()
        // Gate the first tap on the actual physics state. A fixed delay
        // can miss a jump, particularly near a ramp or on slow devices.
        if (jump && !taps) {
          if (now >= release) {
            key('KeyJ', false)
            release = Infinity
          }
          if (now >= retry && slope.dataset.airborne !== 'true') {
            key('KeyJ', true)
            release = now + 260
            retry = now + 1000
          }
        }
        const ready =
          !jump || taps > 0 || (release === Infinity && slope.dataset.airborne === 'true')
        const tap = ready && taps < count && now >= due
        if (tap) {
          if (changesStyles) {
            if (coalesce) requested.length = 0
            requested.push(now)
          }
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
      if (surface !== document.getElementById('game'))
        throw new Error('Replaced the visible canvas during ' + phase)
      if (changesStyles && (current() !== expected || (!coalesce && requested.length)))
        throw new Error('Missing style handoff during ' + phase)
      gaps.sort((a, b) => a - b)
      return {
        phase,
        airborneSwaps: jump ? airborneSwaps : undefined,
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
    if (cold) {
      // No settling interval. A first-time visitor can press the dial as
      // soon as the run appears, before the next style has been prepared.
      for (const cycle of ['first', 'repeat']) {
        for (const look of looks) {
          results.push(await sample(cycle + ' ' + look, ['live-style'], 1, 350, jumps))
        }
      }
      return results
    }
    results.push(await sample('drop', [], 1, 1500))
    results.push(await sample('cruise', [], 1, sustained ? 8500 : 2100))
    if (jumps) {
      for (const cycle of ['first', 'repeat']) {
        for (const look of looks)
          results.push(await sample(cycle + ' ' + look, ['live-style'], 1, 1800, true))
      }
    } else if (sustained) {
      for (const label of looks) results.push(await sample(label, ['live-style'], 1, 3300))
    } else {
      for (const id of controls) {
        const count = id === 'camera' ? 4 : id === 'live-rider' ? 6 : 7
        results.push(await sample(id, [id], count, 420))
      }
      results.push(await sample('mixed', controls, 8, 180))
      results.push(await sample('styles', ['live-style'], looks.length, 1050))
    }
    results.push(await sample('burst', [...controls, 'live-style'], looks.length, 135, jumps))
    results.push(await sample('recovery', [], 1, 2000))
    return results
  }, options)
  console.table(results)
}
