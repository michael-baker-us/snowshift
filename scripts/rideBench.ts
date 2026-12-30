// Drive the same preview and controls used on Pages. Each level/style sees
// every preset. Rotate the pairings so clear isn't always daytime, etc.
import type { Page } from 'playwright'
import { styleOrder } from '../src/shared/art.ts'
import { snowLevels } from '../src/snow/terrain/levels.ts'
import { trackDraws } from './snowBench.ts'

export async function measureRides(page: Page, base: URL) {
  const all = process.argv.includes('--all-presets')
  const detailed = process.argv.includes('--frames')
  const duration = Number(
    process.argv.find((arg) => arg.startsWith('--ms='))?.slice(5) ?? (all ? 80 : 1600),
  )
  if (!(duration >= 50 && duration <= 60000)) throw new Error('Expected --ms=50..60000')
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 200))
  })
  await page.addInitScript(trackDraws)
  for (const [index, level] of snowLevels.entries()) {
    if (process.argv.includes('--park') && level !== 'park') continue
    const url = new URL(base)
    for (const [name, value] of Object.entries({
      home: level,
      style: 'original',
      rider: 'skier',
      weather: 'variable',
      lighting: 'dawn',
    }))
      url.searchParams.set(name, value)
    await page.goto(url.href)
    await page.waitForSelector('#mountain[data-live]', { timeout: 60000 })
    const frame = page.frames().find((f) => f.parentFrame())!
    await page.click('#play')
    await frame.waitForSelector('body[data-state=running]')
    const rows = await frame.evaluate(
      async ({ index, level, styles, duration, all, detailed }) => {
        const el = (id: string) => document.getElementById(id)!
        const canvas = () => el('game') as HTMLCanvasElement
        const select = (id: string) => el(id) as HTMLSelectElement
        const option = (id: string, i: number) => {
          const field = select(id)
          const value = field.options[i % field.length].value
          if (field.value !== value) {
            field.value = value
            field.dispatchEvent(new Event('change'))
          }
          return value
        }
        const slider = (id: string, value: number) => {
          const field = el(id) as HTMLInputElement
          field.valueAsNumber = value
          field.dispatchEvent(new Event('input'))
        }
        const rates = Number((el('timeSpeed') as HTMLInputElement).max) + 1
        const moves = ['push', 'carve', 'jump-spin', 'tuck', 'switch', 'brake', 'glide']
        const rows = []
        // Hold weather through the transition and lightning pulse. In the
        // stress sweep cycle every hour and rider within that weather block.
        const hours = select('lighting').length
        const block = all ? hours * select('rider').length : 1
        const count = block * select('weather').length
        const pressed = new Set<string>()
        function keys(...codes: string[]) {
          for (const code of pressed)
            if (!codes.includes(code)) {
              pressed.delete(code)
              window.dispatchEvent(new KeyboardEvent('keyup', { code }))
            }
          for (const code of codes)
            if (!pressed.has(code)) {
              pressed.add(code)
              window.dispatchEvent(new KeyboardEvent('keydown', { code }))
            }
        }
        const stats = canvas().dataset.renderer === 'WebGPU' ? window.snowDraws : undefined
        const raf = () => new Promise<number>(requestAnimationFrame)
        let last = await raf()
        for (const [look, style] of styles.entries()) {
          keys('KeyW')
          const before = performance.now()
          if (look) el('live-style').click()
          const switchGaps = []
          while (canvas().dataset.style !== style || el('live-style').ariaBusy === 'true') {
            const now = await raf()
            switchGaps.push(now - last)
            last = now
            if (performance.now() - before > 30000) throw new Error('Could not switch to ' + style)
          }
          const switchMs = Math.round(performance.now() - before)
          for (let sample = 0; sample < count; sample++) {
            const k = Math.floor(sample / block)
            const seed = index * styles.length + look
            const i = k + seed
            const weather = option('weather', i)
            const lighting = option('lighting', all ? sample : k * 3 + seed * 2)
            const rider = option(
              'rider',
              all ? Math.floor(sample / hours) + seed : Math.floor(k / 2) + seed,
            )
            const wind = option('wind', k + seed * 5)
            if ((el('camera').dataset.view === 'Isometric') !== i % 4 >= 2) el('camera').click()
            slider('timeSpeed', all ? 0 : i % rates)
            slider('cloudSpeed', [100, 0, 300][i % 3])
            slider('zoom', [100, 85, 135][i % 3])
            slider('sensitivity', [100, 160, 50][i % 3])
            const turn = i % 2 ? 'ArrowRight' : 'ArrowLeft'
            const move = moves[k % moves.length]
            const gaps: number[] = [],
              speeds: number[] = []
            let air = 0,
              fallen = 0,
              tris = 0,
              calls = 0,
              peakUpload = 0,
              pipelines = 0
            const start = last
            do {
              const t = ((sample % block) + (last - start) / duration) / block
              if (move === 'push' || move === 'tuck') keys('KeyW', 'KeyX')
              if (move === 'carve') {
                if (t < 0.18) keys('KeyW', turn)
                else if (t < 0.45) keys('KeyW', turn === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight')
                else keys('KeyW', 'KeyX')
              }
              if (move === 'jump-spin') {
                if (t < 0.16) keys('KeyJ')
                else if (t < 0.45) keys(turn)
                else keys('KeyX')
              }
              if (move === 'switch') t < 0.08 ? keys('KeyZ') : keys('KeyW', 'KeyX')
              if (move === 'brake') t < 0.35 ? keys('KeyS', turn) : keys('KeyS')
              if (move === 'glide') keys()
              if (stats) stats.vertices = stats.calls = stats.upload = stats.pipelines = 0
              const end = await raf()
              gaps.push(end - last)
              last = end
              speeds.push(Number(el('speed').textContent))
              if (el('slope').dataset.airborne === 'true') air++
              if (el('slope').dataset.drive === 'fallen') fallen++
              if (stats) {
                tris += stats.vertices / 3
                calls += stats.calls
                pipelines += stats.pipelines
                peakUpload = Math.max(peakUpload, stats.upload)
              }
            } while (last - start < duration)
            const n = gaps.length
            const frames = detailed
              ? { gaps: gaps.map((g) => Math.round(g * 10) / 10), speeds }
              : undefined
            gaps.sort((a, b) => a - b)
            const pct = (p: number) => Math.round(gaps[Math.ceil(p * n) - 1] * 10) / 10
            rows.push({
              level,
              style,
              weather,
              lighting,
              rider,
              wind,
              camera: el('camera').dataset.view,
              move,
              backend: canvas().dataset.renderer,
              width: canvas().width,
              height: canvas().height,
              speed: [Math.min(...speeds), Math.max(...speeds)],
              units: el('units').textContent,
              air,
              fallen,
              n,
              frames,
              ms: Math.round(last - start),
              fps: Math.round((n * 10000) / (last - start)) / 10,
              p95: pct(0.95),
              p99: pct(0.99),
              max: pct(1),
              late: gaps.filter((g) => g > 25).length,
              stalls: gaps.filter((g) => g >= 50).length,
              ...(stats
                ? {
                    triangles: Math.round(tris / n),
                    draws: Math.round(calls / n),
                    pipelines,
                    peakKiB: Math.round(peakUpload / 1024),
                  }
                : {}),
              ...(sample === 0 && look
                ? {
                    switchMs,
                    switchFrames: switchGaps.length,
                    switchStalls: switchGaps.filter((g) => g >= 50).length,
                    switchMax: Math.round(Math.max(0, ...switchGaps)),
                    switchLate: switchGaps.filter((g) => g > 25).length,
                  }
                : {}),
            })
          }
        }
        keys()
        return rows
      },
      { index, level, styles: styleOrder, duration, all, detailed },
    )
    if (!rows.length) throw new Error('No frames on ' + level)
    if (all) {
      const presets = new Set(rows.map((r) => [r.style, r.rider, r.weather, r.lighting].join('/')))
      if (presets.size !== rows.length) throw new Error('Duplicate presets on ' + level)
    }
    for (const row of rows) console.log(JSON.stringify(row))
    if (errors.length) throw new Error(errors.slice(0, 3).join('\n'))
  }
}
