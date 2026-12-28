// Bake from the actual game, without starting 3D renderers in the menu.
// The original posters remain the default and aren't overwritten.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { artStyles } from '../src/shared/art.ts'

const server = await preview({ base: '/wildline/', preview: { host: '127.0.0.1', port: 4392 } })
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined })
const shots = [
  ['rally', -0.79, -0.63, ''],
  ['pass', -0.52, -0.48, 'skier'],
  ['park', 0.45, 0.28, 'snowboarder'],
  ['sea', -0.64, -0.36, ''],
  ['wave', 0.5, 0.4, ''],
  ['glacier', 0.06, 0.06, ''],
] as const
try {
  for (const style of Object.keys(artStyles)) {
    if (style === 'original') continue
    const folder = 'public/scenes/' + style
    await mkdir(folder, { recursive: true })
    for (const [level, wide, tall, rider] of shots) {
      if (process.argv[2] && process.argv[2] !== level) continue
      const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
      try {
        const client = await p.context().newCDPSession(p)
        if (rider) await p.addInitScript((r) => localStorage.setItem('downhill.rider', r), rider)
        await p.goto(server.resolvedUrls!.local[0] + '?level=' + level + '&preview&style=' + style)
        await p.waitForSelector('body[data-state=ready] canvas[data-style=' + style + ']')
        for (const portrait of [false, true]) {
          if (portrait) await p.setViewportSize({ width: 630, height: 1188 })
          if (portrait && level === 'pass') {
            // Match the chase view in the slalom brief at the first gate.
            await p.goto(server.resolvedUrls!.local[0] + '?level=pass&event=slalom&style=' + style)
            await p.click('#wl-go')
            await p.keyboard.down('w')
            await p.evaluate(() => document.body.classList.add('wl-photo'))
            await p.waitForFunction(() => Number(document.querySelector('#meters')?.textContent) >= 20)
          } else {
            await p.evaluate(
              (angle) => postMessage({ type: 'wildline-orbit', angle }, location.origin),
              portrait ? tall : wide,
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
            await writeFile(folder + '/' + level + suffix + '.webp', Buffer.from(data, 'base64'))
          }
          await shot(portrait ? '-tall' : '', 1)
          if (!portrait) await shot('-tile', 0.3)
        }
        console.log(style, level)
      } finally {
        await p.close()
      }
    }
  }
} finally {
  await browser.close()
  await server.close()
}
