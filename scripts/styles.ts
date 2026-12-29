// Bake from the actual game, without starting 3D renderers in the menu.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { artStyles, cameraOptions, isStyle, posterFolder } from '../src/shared/art.ts'

const server = await preview({ base: '/wildline/', preview: { host: '127.0.0.1', port: 4392 } })
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined })
const shots = [
  ['rally', -0.79, -0.63, ''],
  ['pass', -0.52, -0.48, 'skier'],
  ['park', 0.45, 0.28, 'snowboarder'],
  ['sea', -0.64, -0.36, ''],
  ['wave', 0.5, 0.4, ''],
  ['glacier', 0.06, 0.06, ''],
  ['timber', -0.38, -0.2, ''],
  ['strait', -0.4, -0.22, ''],
  ['plunge', -0.41, -0.18, ''],
  ['surf', 0, 0, ''],
  ['aurora', -0.09, -0.08, 'skier'],
  ['cinder', 0.16, 0.03, 'snowboarder'],
  ['cloudbreak', -0.13, -0.02, 'skier'],
  ['avalanche', 0, 0, 'snowmobile'],
  ['rockslide', 0, 0, ''],
] as const
try {
  const [course, look, view] = process.argv.slice(2)
  for (const option of cameraOptions) {
    const camera = option.toLowerCase()
    if (view && view !== camera) continue
    for (const style of Object.keys(artStyles).filter(isStyle)) {
      if (look && look !== 'all' && look !== style) continue
      const folder = 'public/scenes/' + posterFolder(style, option)
      await mkdir(folder, { recursive: true })
      for (const [level, wide, tall, rider] of shots) {
        const escape = level === 'avalanche' || level === 'rockslide'
        if (course && course !== 'all' && course !== level && !(escape && course === 'escape'))
          continue
        if (
          !escape &&
          camera === 'chase' &&
          style === 'original' &&
          ![
            'pass',
            'plunge',
            'timber',
            'strait',
            'surf',
            'aurora',
            'cinder',
            'cloudbreak',
          ].includes(level)
        )
          continue
        const slalom = level === 'pass'
        const p = await browser.newPage({
          viewport: slalom ? { width: 1600, height: 900 } : { width: 1280, height: 720 },
        })
        try {
          const client = await p.context().newCDPSession(p)
          if (rider) await p.addInitScript((r) => localStorage.setItem('downhill.rider', r), rider)
          const terrain = level === 'avalanche' ? 'pass' : level === 'rockslide' ? 'plunge' : level
          const base =
            server.resolvedUrls!.local[0] +
            '?level=' +
            terrain +
            '&style=' +
            style +
            '&camera=' +
            camera
          if (escape) {
            await p.goto(base + '&event=' + level)
            await p.waitForSelector('#wl-go')
            await p.evaluate(() => document.body.classList.add('wl-photo'))
          } else if (slalom) await p.clock.install()
          else {
            await p.goto(base + '&preview')
            await p.waitForSelector('body[data-state=ready] canvas[data-style=' + style + ']')
          }
          for (const portrait of [false, true]) {
            if (portrait)
              await p.setViewportSize(
                slalom ? { width: 840, height: 1584 } : { width: 630, height: 1188 },
              )
            if (escape) {
              await p.waitForTimeout(650)
            } else if (slalom) {
              // Freeze all styles at the same point on the first approach.
              await p.goto(base + '&event=slalom')
              await p.waitForSelector('#wl-go')
              await p.clock.pauseAt(new Date(await p.evaluate(() => Date.now() + 250)))
              await p.evaluate(() => {
                document.querySelector<HTMLButtonElement>('#wl-go')!.click()
                document.body.classList.add('wl-photo')
              })
              await p.keyboard.down('w')
              // Step normal animation frames so adaptive resolution stays at full detail.
              await p.clock.runFor(3856)
              await p.keyboard.up('w')
              if (Number(await p.textContent('#meters')) < 18) throw Error('Slalom start failed')
            } else {
              await p.evaluate(
                (angle) => postMessage({ type: 'wildline-orbit', angle }, location.origin),
                camera === 'isometric' && level === 'glacier' ? -0.68 : portrait ? tall : wide,
              )
              await p.waitForTimeout(540)
            }
            const { width, height } = p.viewportSize()!
            async function shot(suffix: string, scale: number) {
              const { data } = await client.send('Page.captureScreenshot', {
                format: 'webp',
                quality: style === 'pixel' ? 94 : 86,
                clip: { x: 0, y: 0, width, height, scale },
              })
              await writeFile(folder + level + suffix + '.webp', Buffer.from(data, 'base64'))
            }
            await shot(portrait ? '-tall' : '', 1)
            if (!portrait) await shot('-tile', 384 / width)
            if (slalom) await p.clock.resume()
          }
          console.log(camera, style, level)
        } finally {
          await p.close()
        }
      }
    }
  }
} finally {
  await browser.close()
  await server.close()
}
