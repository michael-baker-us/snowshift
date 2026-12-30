// Run a production build in iOS Safari without changing the deployed client.
// Only the local benchmark server injects this probe. It binds to loopback.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { cpus } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { installWebView } from './iosWebView.ts'
import { preview } from 'vite'
import { snowCourse, snowLevels } from '../src/snow/terrain/levels.ts'
import { styleOrder } from '../src/shared/art.ts'

interface Counters {
  frames: number[]
  sync: number
  async: number
}

type ProbeWindow = Window & { samples?: Counters }

// This function is serialized into both documents before the game modules.
// Browser rAF callbacks can stay fast even when the game submits no draws.
function measure(endpoint: string, looks: string[]) {
  const send = (value: unknown) =>
    fetch(endpoint, { method: 'POST', body: JSON.stringify(value) }).catch(() => {})
  const now = () => performance.now()
  if (window !== top) {
    const samples: Counters = { frames: [], sync: 0, async: 0 }
    ;(window as ProbeWindow).samples = samples
    let last = now()
    function mark() {
      const t = now()
      samples.frames.push(t - last)
      last = t
    }
    if (typeof GPUDevice !== 'undefined') {
      const device = GPUDevice.prototype
      const sync = device.createRenderPipeline
      const async = device.createRenderPipelineAsync
      device.createRenderPipeline = function (d) {
        samples.sync++
        return sync.call(this, d)
      }
      device.createRenderPipelineAsync = function (d) {
        samples.async++
        return async.call(this, d)
      }
      const context = GPUCanvasContext.prototype
      const texture = context.getCurrentTexture
      let canvas = false
      context.getCurrentTexture = function () {
        canvas = true
        return texture.call(this)
      }
      const submit = GPUQueue.prototype.submit
      GPUQueue.prototype.submit = function (buffers) {
        submit.call(this, buffers)
        if (canvas) {
          canvas = false
          void this.onSubmittedWorkDone().then(mark, () => {})
        }
      }
    }
    // WebGL has no equivalent async queue fence. Count submitted screen
    // draws, ignoring the offscreen colour, depth and shadow passes.
    const gl = WebGL2RenderingContext.prototype
    const getProgram = gl.getProgramParameter
    gl.getProgramParameter = function (program, key) {
      const start = now()
      const result = getProgram.call(this, program, key)
      if (now() - start > 24) void send({ program: key, ms: Math.round(now() - start) })
      return result
    }
    const bind = gl.bindFramebuffer
    let screen = true
    gl.bindFramebuffer = function (target, buffer) {
      if (target !== this.READ_FRAMEBUFFER) screen = !buffer
      bind.call(this, target, buffer)
    }
    const draw = gl.drawArrays
    gl.drawArrays = function (mode, start, count) {
      if (screen && count > 0) mark()
      draw.call(this, mode, start, count)
    }
    return
  }

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  async function until(condition: () => unknown, label: string) {
    const start = now()
    while (!condition()) {
      if (now() - start > 60000) throw Error('Timeout ' + label)
      await wait(16)
    }
  }
  async function run() {
    await send({ userAgent: navigator.userAgent, gpu: !!navigator.gpu, level: location.search })
    await until(() => document.querySelector('#play'), 'menu')
    document.querySelector<HTMLButtonElement>('#play')!.click()
    await until(() => document.querySelector('#mountain[data-live]'), 'mountain')
    const previewMs = Math.round(now())
    await until(
      () => document.querySelector('body[data-state=riding] #mountain[data-live]'),
      'ride',
    )
    const frame = document.querySelector<HTMLIFrameElement>('#mountain')!
    const win = frame.contentWindow as ProbeWindow
    const doc = win.document
    const surface = doc.querySelector<HTMLElement>('#game')!
    const dial = doc.querySelector<HTMLButtonElement>('#live-style')!
    const samples = win.samples!
    await send({
      previewMs,
      loadMs: Math.round(now()),
      backend: surface.dataset.renderer,
      url: frame.src,
    })
    const key = (code: string, down: boolean) =>
      win.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    key('KeyW', true)
    await wait(320)
    for (const [index, target] of [...looks, ...looks].entries()) {
      if (!frame.isConnected) throw Error('Lost mountain')
      const start = now()
      const { sync, async, frames } = samples
      frames.length = 0
      key('KeyJ', true)
      await wait(90)
      key('KeyJ', false)
      const tapped = now()
      dial.click()
      await until(() => surface.dataset.style === target && dial.ariaBusy !== 'true', target)
      const visible = now()
      await wait(650)
      const deltas = [...frames]
      const gaps = deltas
        .concat(Math.max(0, now() - start - deltas.reduce((a, b) => a + b, 0)))
        .sort((a, b) => a - b)
      const swapMs = Math.round(visible - tapped)
      const worst = Math.round(gaps.at(-1)!)
      await send({
        target,
        cycle: Math.floor(index / looks.length) + 1,
        swapMs,
        fps: Math.round((1000 * deltas.length) / (now() - start)),
        p95: Math.round(gaps[Math.floor(0.95 * gaps.length)]),
        worst,
        async: samples.async - async,
        sync: samples.sync - sync,
        meters: doc.querySelector('#meters')?.textContent,
      })
      if (deltas.length < 2) throw Error('No rendered frames')
    }
    // Stop the render loop before opening the next Safari tab.
    frame.remove()
    await send({ done: true })
    location.replace('about:blank')
  }
  void run().catch((error) => send({ error: String(error) }))
}

const flag = (name: string) =>
  process.argv.find((arg) => arg.startsWith('--' + name + '='))?.split('=')[1]
const level = flag('level') ?? 'crown'
if (!snowCourse(level)) throw Error('Unknown mountain ' + level)
const endpoint = '/' + randomUUID()
const html = readFileSync('dist/index.html', 'utf8').replace(
  '<head>',
  '<head><script>(' +
    measure.toString() +
    ')(' +
    JSON.stringify(endpoint) +
    ',' +
    JSON.stringify([...styleOrder.slice(1), styleOrder[0]]) +
    ')</script>',
)
const sim = (...args: string[]) =>
  execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8' }).trim()
// bootstatus completes before the new OS finishes first-boot indexing.
// Give the host time to settle without visiting the game or warming any
// of its caches. --cold-boot also exercises this exceptional CPU load.
async function settleHost() {
  function sample() {
    let idle = 0,
      total = 0
    for (const { times } of cpus()) {
      idle += times.idle
      total += times.user + times.sys + times.nice + times.irq + times.idle
    }
    return { idle, total }
  }
  const start = Date.now()
  let previous = sample()
  let steady = 0
  while (Date.now() - start < 120000 && steady < 5) {
    await wait(1000)
    const next = sample()
    const fraction = (next.idle - previous.idle) / Math.max(1, next.total - previous.total)
    steady = fraction > 0.4 ? steady + 1 : 0
    previous = next
  }
  console.log('Host settling time (s)', Math.round((Date.now() - start) / 1000))
  if (steady < 5) console.warn('Host is under load, timings may vary')
}

const supplied = process.env.SNOWSHIFT_SIM
let finish: (success: boolean) => void
let hitches = 0
const server = await preview({
  preview: { host: '127.0.0.1', port: 4489 },
  plugins: [
    {
      name: 'measure-ride',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.method === 'POST' && req.url === endpoint) {
            let body = ''
            req.on('data', (chunk) => {
              body += chunk
            })
            req.on('end', () => {
              res.end()
              let result
              try {
                result = JSON.parse(body)
              } catch {
                return finish(false)
              }
              console.log(body)
              if (result.worst > 250 || result.swapMs > 1000) hitches++
              if (result.done || result.error) finish(!!result.done)
            })
          } else if (req.url?.startsWith('/?')) {
            res.setHeader('Content-Type', 'text/html')
            res.setHeader('Cache-Control', 'no-store')
            res.end(html)
          } else next()
        })
      },
    },
  ],
})
const id =
  supplied ??
  sim(
    'create',
    'Snowshift performance check',
    'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro-Max',
  )
let timer: ReturnType<typeof setTimeout> | undefined
let browser: ReturnType<typeof installWebView> | undefined
function cleanup() {
  if (supplied) {
    browser?.remove()
    return
  }
  try {
    sim('shutdown', id)
  } finally {
    sim('delete', id)
  }
}
process.once('exit', cleanup)
process.once('SIGINT', () => process.exit(130))
process.once('SIGTERM', () => process.exit(143))
try {
  if (!supplied) {
    sim('bootstatus', id, '-b')
    if (!process.argv.includes('--cold-boot')) await settleHost()
  }
  if (process.argv.includes('--webview')) browser = installWebView(sim, id)
  const base = server.resolvedUrls!.local[0]
  for (const mountain of process.argv.includes('--all') ? snowLevels : [level]) {
    const url =
      base +
      '?home=' +
      mountain +
      '&rider=skier&style=original&weather=clear&lighting=day' +
      (process.argv.includes('--webgl') ? '&webgl' : '')
    console.log(browser ? 'WKWebView' : 'Safari', url)
    const finished = new Promise<boolean>((resolve) => {
      finish = resolve
    })
    timer = setTimeout(() => finish(false), 180000)
    if (browser) browser.open(url)
    else sim('openurl', id, url)
    if (!(await finished)) throw Error('iOS measurement failed on ' + mountain)
    clearTimeout(timer)
  }
  if (hitches) throw Error(hitches + ' switches exceeded a 250 ms frame gap or 1 s handoff')
} finally {
  clearTimeout(timer)
  await server.close()
  process.off('exit', cleanup)
  cleanup()
}
