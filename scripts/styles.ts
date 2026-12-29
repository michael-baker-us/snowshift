// Bake from the actual game, without starting 3D renderers in the menu.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { artStyles, cameraOptions, isStyle, posterFolder } from '../src/shared/art.ts'

const server = await preview({ base: '/wildline/', preview: { host: '127.0.0.1', port: 4392 } })
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined })
const shots = [
  ['pass', -0.52, -0.48, 'skier'],
  ['park', 0.45, 0.28, 'snowboarder'],
  ['glacier', 0.06, 0.06, ''],
  ['aurora', -0.09, -0.08, 'skier'],
  ['cinder', 0.16, 0.03, 'snowboarder'],
  ['cloudbreak', -0.13, -0.02, 'skier'],
  ['avalanche', 0, 0, 'snowmobile'],
] as const
try {
  const [course, look, view] = process.argv.slice(2)
  const vista = course === 'vista'
  for (const option of cameraOptions) {
    const camera = option.toLowerCase()
    if (view && view !== camera) continue
    for (const style of Object.keys(artStyles).filter(isStyle)) {
      if (look && look !== 'all' && look !== style) continue
      const folder = 'public/scenes/' + posterFolder(style, option)
      await mkdir(folder, { recursive: true })
      for (const [level, wide, tall, rider] of shots) {
        const escape = level === 'avalanche'
        // Avalanche is only available in a competition build.
        if (escape && course !== 'avalanche' && course !== 'escape') continue
        if (
          !vista &&
          course &&
          course !== 'all' &&
          course !== level &&
          !(escape && course === 'escape')
        )
          continue
        if (
          !vista &&
          !escape &&
          camera === 'chase' &&
          style === 'original' &&
          !['pass', 'aurora', 'cinder', 'cloudbreak'].includes(level)
        )
          continue
        const moving = !vista && level === 'pass'
        const p = await browser.newPage({
          viewport: vista
            ? { width: 1024, height: 832 }
            : moving
              ? { width: 1600, height: 900 }
              : { width: 1280, height: 720 },
        })
        try {
          const client = await p.context().newCDPSession(p)

          const terrain = escape ? 'pass' : level
          const base =
            server.resolvedUrls!.local[0] +
            '?level=' +
            terrain +
            '&style=' +
            style +
            '&camera=' +
            camera +
            (rider ? '&rider=' + rider : '')
          if (escape) {
            await p.goto(base + '&event=' + level)
            await p.waitForSelector('#wl-go')
            await p.evaluate(() => document.body.classList.add('wl-photo'))
          } else if (moving) await p.clock.install()
          else {
            await p.goto(base + (vista ? '&preview&vista' : '&preview'))
            await p.waitForSelector('body[data-state=ready] canvas[data-style=' + style + ']')
          }
          for (const portrait of [false, true]) {
            if (portrait)
              await p.setViewportSize(
                moving ? { width: 840, height: 1584 } : { width: 630, height: 1188 },
              )
            if (escape) {
              await p.waitForTimeout(650)
            } else if (moving) {
              // Capture the same stretch of open powder in every style.
              await p.goto(base)
              await p.waitForSelector('#start')
              await p.clock.pauseAt(new Date(await p.evaluate(() => Date.now() + 250)))
              await p.evaluate(() => {
                document.querySelector<HTMLButtonElement>('#start')!.click()
                document.body.classList.add('wl-photo')
              })
              await p.keyboard.down('w')
              // Step normal animation frames so adaptive resolution stays at full detail.
              await p.clock.runFor(3856)
              await p.keyboard.up('w')
              if (Number(await p.textContent('#meters')) < 18) throw Error('Free roam start failed')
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
                quality: vista ? 79 : style === 'pixel' ? 94 : 86,
                clip: { x: 0, y: 0, width, height, scale },
              })
              await writeFile(folder + level + suffix + '.webp', Buffer.from(data, 'base64'))
            }
            if (vista) {
              await shot('-vista', 1)
              break
            }
            await shot(portrait ? '-tall' : '', 1)
            if (!portrait) await shot('-tile', 384 / width)
            if (moving) await p.clock.resume()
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
