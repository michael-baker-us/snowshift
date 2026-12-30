// Capture real menu poses without baking controls, gradients or a second
// runtime renderer into the carousel. Serve only the requested orientation.
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { cameraOptions, styleOrder, summitURL } from '../src/shared/art.ts'
import { snowLevels } from '../src/snow/terrain/levels.ts'
import { isRider, riders } from '../src/game/riders.ts'

const server = await preview({ base: '/wildline/', preview: { host: '127.0.0.1', port: 4394 } })
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined })
const [course, look, view] = process.argv.slice(2)
try {
  for (const style of styleOrder) {
    if (look && look !== 'all' && look !== style) continue
    for (const level of snowLevels) {
      if (course && course !== 'all' && course !== level) continue
      const page = await browser.newPage()
      try {
        const client = await page.context().newCDPSession(page)
        const query = new URLSearchParams({
          home: level,
          style,
          rider: 'skier',
          weather: 'variable',
          lighting: 'dawn',
          camera: 'chase',
        })
        await page.goto(server.resolvedUrls!.local[0] + '?' + query)
        await page.waitForSelector('#mountain[data-live]', { timeout: 60000 })
        await page.addStyleTag({
          content:
            'body > :not(#mountain) { visibility: hidden !important } #mountain {transition:none!important}',
        })
        const frame = page.frames().find((f) => f.parentFrame())!
        for (const camera of cameraOptions) {
          if (view && view !== camera.toLowerCase()) continue
          const iso = camera === 'Isometric'
          if ((await page.getAttribute('#change-camera', 'aria-pressed')) !== String(iso))
            await page.evaluate(() => document.getElementById('change-camera')!.click())
          for (const tall of [false, true]) {
            const size = tall ? { width: 512, height: 1060 } : { width: 1024, height: 622 }
            await page.setViewportSize(size)
            for (const rider of Object.keys(riders).filter(isRider)) {
              await frame.selectOption('#rider', rider, { force: true })
              await frame.waitForFunction(
                ({ rider, width }) =>
                  document.body.dataset.vehicle === rider && innerWidth === width,
                { rider, width: size.width },
              )
              await page.waitForTimeout(380)
              const { data } = await client.send('Page.captureScreenshot', {
                format: 'webp',
                clip: { x: 0, y: 0, ...size, scale: 1 },
                quality: style === 'pixel' ? 86 : 73,
              })
              const path = 'public/' + summitURL(level, rider, style, camera, tall)
              await mkdir(path.slice(0, path.lastIndexOf('/')), { recursive: true })
              await writeFile(path, Buffer.from(data, 'base64'))
            }
          }
          console.log(level, style, camera)
        }
      } finally {
        await page.close()
      }
    }
  }
} finally {
  await browser.close()
  await server.close()
}
