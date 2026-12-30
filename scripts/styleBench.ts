import type { SnowLevel } from '../src/snow/terrain/levels.ts'
import type { Page } from 'playwright'
import { defaultStyle, nextStyle } from '../src/shared/art.ts'

// Measure the visible style change in the page. A Playwright round trip
// can add several frames, especially when the GPU is busy.
export async function measureStyles(page: Page, address: URL, level: SnowLevel) {
  address.searchParams.set('level', level)
  address.searchParams.set('standalone', '')
  address.searchParams.set('style', defaultStyle)
  address.searchParams.set('rider', 'skier')
  await page.goto(address.href)
  await page.waitForSelector('#start')
  console.log('Navigation to ready (ms)', await page.evaluate(() => Math.round(performance.now())))
  await page.click('#start')
  const backend = await page.getAttribute('#game', 'data-renderer')
  const restMs = process.argv.includes('--quick') ? 175 : 2600
  const results = []
  let style = defaultStyle
  do {
    style = nextStyle(style)
    const result = await page.evaluate(async ({ expected, restMs }) => {
      const button = document.querySelector<HTMLButtonElement>('#live-style')!
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      const gaps: number[] = []
      let last = performance.now()
      const start = last
      while (last - start < restMs) {
        await frame()
        const now = performance.now()
        gaps.push(now - last)
        last = now
      }
      let visible = 0
      const swap = new MutationObserver(() => {
        if (document.querySelector('#game')?.getAttribute('data-style') === expected)
          visible = performance.now()
      })
      swap.observe(document.querySelector('#slope')!, {
        childList: true,
        subtree: true,
        attributeFilter: ['data-style'],
      })
      const tap = performance.now()
      button.click()
      let longestSwapFrame = 0
      do {
        await frame()
        const now = performance.now()
        longestSwapFrame = Math.max(longestSwapFrame, now - last)
        last = now
        if (now - tap > 20000) throw new Error('Switch timed out: ' + expected)
      } while (!visible)
      swap.disconnect()
      const paint = performance.now()
      const requests = performance.getEntriesByType('resource').filter((e) => e.startTime >= tap)
      return {
        handoffMs: Math.round(visible - tap),
        nextFrameMs: Math.round(paint - tap),
        longestSwapFrameMs: Math.round(longestSwapFrame),
        requests: requests.length,
        longestPriorFrameMs: Math.round(Math.max(...gaps)),
        priorGapsOver50ms: gaps.filter((ms) => ms > 50).length,
      }
    }, { expected: style, restMs })
    results.push({ backend, style, restMs, ...result })
  } while (style !== defaultStyle)
  console.table(results)
}
