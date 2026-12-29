import { chromium, webkit } from 'playwright'
const mobile = process.argv.includes('mobile')
const b = mobile ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const page = await b.newPage({
  viewport: mobile ? { width: 402, height: 795 } : { width: 1350, height: 810 },
  deviceScaleFactor: mobile ? 1.5 : 1,
  hasTouch: mobile,
})
page.on('pageerror', (e) => console.log('error', e))
page.on('console', (e) => console.log(e.text().slice(0, 1400)))
const url = process.env.URL || 'http://localhost:5175/?level=pass'
await page.goto(url)
await page.waitForSelector('#start', { timeout: 15000 })
await page.waitForTimeout(900)
const snap = async (name: string) =>
  page.screenshot({ path: '/tmp/' + (mobile ? 'm' : '') + name + '.jpg', quality: 93 })
console.log(await page.locator('canvas').first().getAttribute('data-renderer'))
await snap('dawn')
await page.click('#start')
await page.waitForFunction(() => Number(document.querySelector('#speed')!.textContent) >= 27) // mph
await snap('straight')
await page.keyboard.down('ArrowRight')
await page.waitForTimeout(440)
await snap('hard')
await page.keyboard.up('ArrowRight')
await page.keyboard.down('ArrowLeft')
await page.waitForTimeout(465)
await snap('cross')
await page.keyboard.up('ArrowLeft')
await page.keyboard.down('Space')
await page.waitForTimeout(500)
await snap('braking')
await b.close()
