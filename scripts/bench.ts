import { snowCourse, snowLevels } from '../src/snow/terrain/levels.ts'
import { measureRides } from './rideBench.ts'
import { measureStyles } from './styleBench.ts'
import { measureLive } from './liveBench.ts'
import { measureSnow } from './snowBench.ts'
import { measureLoads } from './loading.ts'
import { chromeIOSAgent } from './iosWebView.ts'
import { browserTarget } from './browserTarget.ts'
import { chromium, webkit, devices, type Page } from 'playwright'

// Compare specific mountains through the carousel (--live --jumps) or
// standalone (--styles). Reject typos rather than timing the default level.
const target = process.argv.find((arg) => arg.startsWith('--level='))
const level = target ? target.slice('--level='.length) : process.argv.includes('--park') ? 'park' : 'pass'
if (!snowCourse(level)) throw new Error('Expected --level=' + snowLevels.join('|'))
const { url, published, server } = await browserTarget(4389)
console.log('Benchmarking', url)
const menu = process.argv.includes('--menu')
const loads = process.argv.includes('--load')
const styles = process.argv.includes('--styles')
const matrix = process.argv.includes('--matrix')
const live = process.argv.includes('--live')
const snow = process.argv.includes('--snow')
const garage = process.argv.includes('--garage')
const profile = new URLSearchParams()
for (const option of ['lite', 'webgl']) {
  if (process.argv.includes('--' + option)) profile.set(option, '')
}

// Count from tab selection through a paint opportunity after the real model
// is drawn. Re-entering the tab uses the decoded mesh and a new GPU context.
async function measureGarage(page: Page) {
  for (const course of ['pass', 'park', 'cinder']) {
    await page.goto(url + '?home=' + course)
    await page.waitForSelector('#scene img')
    const result = await page.evaluate(async () => {
      const frame = () => new Promise(requestAnimationFrame)
      const button = document.querySelector<HTMLButtonElement>('[data-page=Garage]')!
      async function open() {
        const t = performance.now()
        button.click()
        while (!document.querySelector('#turntable[data-model]:not([hidden])')) {
          if (performance.now() - t > 20000) throw new Error('Garage timed out')
          await frame()
        }
        await frame()
        return Math.round(performance.now() - t)
      }
      const firstMs = await open()
      const t = performance.now()
      document.querySelector<HTMLButtonElement>('[data-paint="1"]')!.click()
      await frame()
      await frame()
      const paintMs = Math.round(performance.now() - t)
      document.querySelector<HTMLButtonElement>('#close')!.click()
      await frame()
      return { firstMs, paintMs, reopenMs: await open() }
    })
    console.log(course, result)
  }
}

async function measureMenu(page: Page, mobile: boolean) {
  await page.goto(url)
  await page.waitForSelector('#next-course')
  await page.waitForSelector('#mountain[data-live]')
  // Time settled changes separately from the burst of swipes below.
  // A decoded capture can respond while the next renderer is still loading.
  const carousel = await page.evaluate(async (count) => {
    const samples = []
    const next = document.querySelector<HTMLButtonElement>('#next-course')!
    for (let i = 0; i < count; i++) {
      await new Promise((resolve) => setTimeout(resolve, 350))
      const start = performance.now()
      next.click()
      const id = document.querySelector<HTMLElement>('#hero')!.dataset.course
      let previewMs: number | undefined
      let liveMs: number | undefined
      while (previewMs === undefined || liveMs === undefined) {
        await new Promise(requestAnimationFrame)
        const elapsed = Math.round(performance.now() - start)
        const photo = document.querySelector<HTMLImageElement>('#scene img:first-child')
        if (photo && photo.dataset.course === id && photo.naturalWidth) previewMs ??= elapsed
        if (document.querySelector('#mountain[data-live]:not([data-browsing])')) liveMs ??= elapsed
        if (elapsed > 45000) throw new Error('Mountain timed out ' + id)
      }
      samples.push({ id, previewMs, liveMs })
    }
    return samples
  }, snowLevels.length)
  console.table(carousel)
  let requests = 0,
    worlds = 0
  page.on('request', (r) => {
    requests++
    if (r.isNavigationRequest() && new URL(r.url()).searchParams.has('level')) worlds++
  })
  const stats = await page.evaluateHandle(() => {
    const gaps: number[] = []
    let last = 0
    function frame(now: number) {
      if (last) gaps.push(now - last)
      last = now
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    return gaps
  })
  for (const selector of [
    ...Array(6).fill('#next-course'),
    '#course-list',
    '#dismiss',
    '#categories [data-category=rider]',
    '[data-page=Garage]',
    '[data-paint="1"]',
    '[data-paint="2"]',
    '#close',
  ]) {
    if (mobile) await page.tap(selector)
    else await page.click(selector)
    await page.waitForTimeout(650)
  }
  await page.waitForTimeout(1700)
  await page.waitForSelector('#mountain[data-live]:not([data-browsing])')
  const gaps = await stats.jsonValue()
  const drop = await page.evaluate(async () => {
    const frame = document.querySelector<HTMLIFrameElement>('#mountain')!
    const t = performance.now()
    document.querySelector<HTMLButtonElement>('#play')!.click()
    if (frame.contentDocument?.body.dataset.state !== 'running')
      throw new Error('Prepared mountain did not start on the same click')
    const runningMs = Math.round(performance.now() - t)
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    return { runningMs, twoFramesMs: Math.round(performance.now() - t) }
  })
  return {
    requests,
    worlds,
    ...drop,
    gapsOver50ms: gaps.filter((g) => g > 50).length,
    maxGapMs: Math.round(Math.max(...gaps)),
  }
}

const retina = process.argv.includes('--retina')
// Run --live --park --jumps --throttle=4 to stress cold shader builds
// under a tight CPU budget. CDP throttling is available only in Chromium.
const throttle = process.argv.find((arg) => arg.startsWith('--throttle='))
const iosChrome = process.argv.includes('--chrome-ios')
const rate = live && throttle && !iosChrome ? Number(throttle.split('=')[1]) : 1
const configs = iosChrome
  ? ([['WebKit (Chrome iOS profile)', webkit, true, '']] as const)
  : rate > 1
    ? ([[`Chrome mobile (${rate}x CPU slowdown)`, chromium, true, '']] as const)
    : retina
      ? ([['WebKit Retina', webkit, false, '']] as const)
      : ([
          ['Chrome', chromium, false, ''],
          ['WebKit', webkit, true, ''],
          ['WebKit fallback', webkit, true, '?webgl'],
        ] as const)
try {
  for (const [name, engine, mobile, path] of configs) {
    if ((live || styles) && process.argv.includes('--mobile') && (!mobile || path)) continue
    if (matrix && (path || (!retina && mobile === process.argv.includes('--desktop')))) continue
    if ((loads || snow) && (!mobile || path)) continue
    if ((garage || menu) && path) continue
    const browser = await engine.launch(
      engine === chromium ? { channel: process.env.CHROME_CHANNEL || undefined } : {},
    )
    try {
      const page = await browser.newPage({
        viewport: loads || (mobile && (matrix || process.argv.includes('--jumps')))
          ? { width: 440, height: 956 }
          : mobile
            ? { width: 402, height: 780 }
            : retina
              ? { width: 1512, height: 891 }
              : { width: 1440, height: 900 },
        deviceScaleFactor: mobile ? 3 : retina ? 2 : 1,
        // WebKit keeps the Mac user agent and can report zero touch points
        // even with touch events enabled. Exercise the iOS renderer as well.
        userAgent: iosChrome
          ? chromeIOSAgent
          : mobile && engine === webkit ? devices['iPhone 16 Pro Max'].userAgent : undefined,
        isMobile: mobile,
        hasTouch: mobile,
      })
      if (rate > 1) {
        const session = await page.context().newCDPSession(page)
        await session.send('Emulation.setCPUThrottlingRate', { rate })
      }
      if (published) page.setDefaultTimeout(45000)
      page.on('pageerror', (e) => console.error(e))
      page.on('console', (m) => {
        if (m.type() === 'error') console.error(m.text().slice(0, 500))
      })
      if (styles || live || matrix) {
        console.log(name, matrix ? 'matrix' : level)
        const address = new URL(url + path)
        for (const [name, value] of profile) address.searchParams.set(name, value)
        if (matrix) await measureRides(page, address)
        else if (live) await measureLive(page, address, level)
        else await measureStyles(page, address, level)
        continue
      }
      if (snow) {
        await measureSnow(page, url + '?' + profile)
        continue
      }
      if (loads) {
        await measureLoads(page, url + '?' + profile)
        continue
      }
      if (garage) {
        console.log(name)
        await measureGarage(page)
        continue
      }
      if (menu) {
        console.log(name, await measureMenu(page, mobile))
        continue
      }
      if (process.argv.includes('--blizzard')) {
        await page.addInitScript(() => localStorage.setItem('downhill.weather', 'blizzard'))
      }
      const course = new URL(url + path)
      course.searchParams.set('level', level)
      course.searchParams.set('standalone', '')
      await page.goto(course.href)
      await page.click('#start')
      const result = await page.evaluate(async (carve) => {
        const game = document.querySelector<HTMLCanvasElement>('#game')!
        const t0 = performance.now()
        const samples = []
        const initial = [game.width, game.height]
        let last = 0
        let nextTurn = 0
        const turns: [number, string | null][] = [
          [4200, 'ArrowRight'],
          [4650, 'ArrowLeft'],
          [5450, 'ArrowRight'],
          [6250, 'ArrowLeft'],
          [7030, 'ArrowRight'],
          [7750, 'ArrowLeft'],
          [8400, 'ArrowRight'],
          [9050, 'Space'],
          [9440, null],
        ]
        while (last - t0 < 10000) {
          const t = await new Promise<number>(requestAnimationFrame)
          if (last - t0 > 1500) samples.push(t - last)
          if (carve && nextTurn < turns.length && t - t0 >= turns[nextTurn][0]) {
            const old = turns[nextTurn - 1]?.[1]
            const code = turns[nextTurn++][1]
            if (old) window.dispatchEvent(new KeyboardEvent('keyup', { code: old }))
            if (code) window.dispatchEvent(new KeyboardEvent('keydown', { code }))
          }
          last = t
        }
        samples.sort((a, b) => a - b)
        return {
          backend: game.dataset.renderer,
          initial,
          final: [game.width, game.height],
          frames: samples.length,
          median: samples[Math.floor(samples.length * 0.5)],
          p95: samples[Math.floor(samples.length * 0.95)],
          m: document.getElementById('meters')!.textContent,
        }
      }, process.argv.includes('--carve'))
      console.log(name, result)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server?.close()
}
