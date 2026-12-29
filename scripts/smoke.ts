// Run the same checks against the local build or the published Pages site.
import { preview } from 'vite'
import { webkit, chromium, type Frame } from 'playwright'
import assert from 'node:assert/strict'

const competition = process.argv.includes('--competition')
const published = process.argv.includes('--pages')
const server = published
  ? null
  : await preview({ base: '/wildline/', preview: { host: '127.0.0.1', port: 4388 } })
const url = server ? server.resolvedUrls!.local[0] : 'https://michael-baker-us.github.io/wildline/'
console.log('Checking', url)
try {
  for (const mobile of [true, false]) {
    const browser = mobile
      ? await webkit.launch()
      : await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined })
    try {
      const errors: string[] = []
      const page = await browser.newPage({
        viewport: mobile ? { width: 402, height: 780 } : { width: 1366, height: 768 },
        deviceScaleFactor: mobile ? 3 : 1,
        isMobile: mobile,
        hasTouch: mobile,
      })
      page.setDefaultTimeout(published ? 45000 : 15000)
      page.on('pageerror', (e) => errors.push(page.url() + ' · ' + e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      page.on('response', (r) => {
        if (!r.ok() && r.status() !== 304) errors.push(r.url())
        if (
          r.status() === 200 &&
          r.url().endsWith('.webp') &&
          !r.headers()['content-type']?.startsWith('image/')
        ) {
          errors.push('Invalid artwork response for ' + r.url())
        }
      })
      const press = (id: string) => (mobile ? page.tap('#' + id) : page.click('#' + id))
      const waitForPoster = (path: string) => {
        const { width, height } = page.viewportSize()!
        const suffix = competition ? (width < height ? '-tall' : '') : '-vista'
        return page.waitForSelector(`#scene img[src$="/${path}${suffix}.webp"]`)
      }
      const category = async (id: string) => {
        if (competition) return
        if (id === 'mountain') {
          if (await page.isVisible('#back-mountain')) await press('back-mountain')
          return
        }
        if ((await page.getAttribute('#wheel', 'data-category')) === id) return
        const choice = page.locator('#categories [data-category=' + id + ']')
        if (mobile) await choice.tap()
        else await choice.click()
        await page.waitForSelector('#wheel[data-category=' + id + ']')
      }
      const dragPreview = async (dx: number, dy = 0) => {
        const { width, height } = page.viewportSize()!
        const x = width / 2,
          y = height * 0.34
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + dx, y + dy, { steps: 4 })
        await page.mouse.up()
      }
      const startRide = competition ? 'wl-go' : 'start'
      const checkPause = async () => {
        // Playwright can scroll an overflowing dialog to click a clipped
        // tab. The player should see all tabs and Resume at the same time.
        const clipped = await page.locator('#pause').evaluate((dialog) => {
          const box = dialog.getBoundingClientRect()
          const targets = dialog.querySelectorAll('[data-settings], #close, #resume')
          return [...targets]
            .filter((button) => {
              const rect = button.getBoundingClientRect()
              return (
                rect.height < 44 ||
                rect.width < 44 ||
                rect.top < Math.max(0, box.top) ||
                rect.bottom > Math.min(innerHeight, box.bottom) ||
                rect.left < Math.max(0, box.left) ||
                rect.right > Math.min(innerWidth, box.right)
              )
            })
            .map((button) => button.textContent?.trim() || button.id)
        })
        assert.deepEqual(clipped, [], 'Clipped or undersized pause controls')
      }
      const switchStyle = async (scene: Frame, style: string) => {
        const metrics = async () =>
          Promise.all(['#meters', '#speed', '#localTime'].map((id) => scene.textContent(id)))
        const before = await metrics()
        await scene.selectOption('#art-style', style)
        await scene.waitForSelector('#pause[aria-busy=false]')
        assert.equal(await scene.isVisible('#style-error'), false)
        assert.equal(await scene.getAttribute('body', 'data-state'), 'paused')
        assert.equal(await scene.getAttribute('#game', 'data-style'), style)
        assert.equal(await scene.locator('#slope canvas').count(), 1)
        assert.equal(await page.evaluate(() => localStorage.getItem('wildline.artStyle')), style)
        assert.deepEqual(await metrics(), before)
      }
      const waitForRide = async () => {
        await page.waitForSelector('#' + startRide)
        if (!competition) {
          assert.equal(await page.locator('#wl-overlay, #wl-hud, [data-event]').count(), 0)
          assert.equal(new URL(page.url()).searchParams.has('event'), false)
        }
      }
      const drop = async () => {
        if (competition) {
          await press(startRide)
          return page.mainFrame()
        }
        await page.waitForSelector('body[data-state=riding] #mountain[data-live]')
        const scene = page.frames().find((frame) => frame.parentFrame())
        assert.ok(scene)
        await scene.waitForSelector('body[data-state=running]')
        assert.equal(await scene.isVisible('#start'), false)
        assert.equal(await scene.isVisible('#levels'), false)
        assert.equal(await page.locator('iframe').count(), 1)
        return scene
      }
      await page.goto(url)
      await page.waitForSelector('#scene img')
      assert.equal(await page.locator('footer').count(), 0)
      if (!competition) {
        await dragPreview(80)
        assert.equal(await page.getAttribute('#hero', 'data-course'), 'cloudbreak')
        assert.match(await page.innerText('#report'), /Flurries/i)
        await dragPreview(-90)
        assert.equal(await page.getAttribute('#hero', 'data-course'), 'pass')
        await page.goto(url + '?home=cinder&style=original')
        await category('weather')
        await page.waitForSelector('#mountain[data-live]')
        const scene = page.frames().find((frame) => frame.parentFrame())
        assert.ok(scene)
        const canvas = await scene.waitForSelector(
          '#game[data-weather=flurry][data-lighting=sunset]',
        )
        const fillsViewport = () =>
          canvas.evaluate((element) => {
            const { top, bottom, left, right } = element.getBoundingClientRect()
            return top <= 0 && bottom >= innerHeight && left <= 0 && right >= innerWidth
          })
        assert.ok(await fillsViewport(), 'The mountain picker exposed a canvas edge')
        await dragPreview(-84)
        await scene.waitForSelector('#game[data-weather=snow]')
        await page.click('[data-weather=blizzard]')
        await category('time')
        await dragPreview(80)
        await scene.waitForSelector('#game[data-weather=blizzard][data-lighting=day]')
        await press('sky-reset')
        await scene.waitForSelector('#game[data-weather=blizzard][data-lighting=sunset]')
        await category('weather')
        await press('sky-reset')
        await scene.waitForSelector('#game[data-weather=flurry][data-lighting=sunset]')
        await page.click('[data-weather=clear]')
        await category('time')
        await press('later')
        await scene.waitForSelector('#game[data-weather=clear][data-lighting=alpine]')
        await category('rider')
        await page.click('[data-rider=snowmobile]')
        await scene.waitForSelector('#game[data-rider=snowmobile]')
        await page.fill('#rider-angle', '70')
        assert.equal(await page.inputValue('#rider-angle'), '70')
        await page.click('[data-rider=skier]')
        await dragPreview(-78)
        await scene.waitForSelector(
          '#game[data-rider=snowboarder][data-weather=clear][data-lighting=alpine]',
        )
        await category('mountain')
        assert.match(await page.innerText('#report'), /18:48/)
        assert.match(await page.innerText('#report'), /Clear/i)
        assert.equal(await page.textContent('#machine span'), 'Snowboarder')
        await category('time')
        // Verify an actual decoded recording reaches the mixer. A successful
        // request can still lead to silent fallback on a mobile decoder.
        await page.evaluate(() => {
          const start = AudioBufferSourceNode.prototype.start
          AudioBufferSourceNode.prototype.start = function (...args) {
            start.apply(this, args)
            if (this.loop && this.buffer && this.buffer.duration > 12 && this.loopStart > 0) {
              document.documentElement.dataset.foley = 'ready'
              AudioBufferSourceNode.prototype.start = start
            }
          }
        })
        await dragPreview(0, -110)
        assert.ok((await drop()) === scene, 'Launch must reuse the live mountain')
        assert.ok(await fillsViewport(), 'Drop-in exposed a canvas edge')
        await page.waitForSelector('html[data-foley=ready]')
        assert.ok(await canvas.evaluate((c) => c === document.querySelector('#game')))
        assert.equal(await scene.inputValue('#rider'), 'snowboarder')
        assert.equal(await scene.inputValue('#weather'), 'clear')
        assert.equal(await scene.inputValue('#lighting'), 'alpine')
        await scene.waitForFunction(
          () => Number(document.querySelector('#meters')!.textContent) > 5,
        )
        await scene.click('#hold')
        assert.equal(await scene.inputValue('#art-style'), 'original')
        assert.equal(await scene.locator('#art-style option').count(), 5)
        await switchStyle(scene, 'poly')
        await switchStyle(scene, 'painterly')
        await switchStyle(scene, 'miniature')
        assert.equal(await scene.inputValue('#rider'), 'snowboarder')
        assert.equal(await scene.inputValue('#weather'), 'clear')
        assert.equal(await scene.inputValue('#lighting'), 'alpine')
        const distance = Number(await scene.textContent('#meters'))
        await scene.click('#resume')
        await scene.waitForFunction(
          (d) => Number(document.querySelector('#meters')!.textContent) > d + 1,
          distance,
        )
        await scene.click('#hold')
        await scene.click('[data-settings=sky]')
        await scene.selectOption('#weather', 'snow')
        await scene.selectOption('#lighting', 'sunset')
        await scene.click('[data-settings=run]')
        await scene.click('#wl-links a')
        await page.waitForSelector('body[data-state=home]')
        assert.match(await page.innerText('#report'), /17:36/)
        assert.equal(
          await page.getAttribute('#style-list [aria-pressed=true]', 'data-style'),
          'miniature',
        )
        assert.equal(new URL(page.url()).searchParams.has('style'), false)
        await scene.waitForSelector('#game[data-style=miniature][data-weather=snow]')
        await press('play')
        assert.ok((await drop()) === scene)
        await scene.click('#hold')
        await switchStyle(scene, 'original')
        await scene.click('#resume')
        await scene.click('#again')
        await scene.waitForFunction(
          () => Number(document.querySelector('#meters')?.textContent) > 1,
        )
        await page.goBack()
        await page.waitForSelector('body[data-state=home]')
        await page.reload()
        await page.waitForSelector('#machine span')
        assert.equal(await page.textContent('#machine span'), 'Snowboarder')
        await page.goto(url)
        await page.waitForSelector('#scene img')
      }
      await category('style')
      const selectedStyle = () => page.getAttribute('#style-list [aria-pressed=true]', 'data-style')
      assert.equal(await page.locator('#style-list button:visible').count(), 5)
      const selectedCamera = () =>
        page.getAttribute('#camera-options [aria-pressed=true]', 'data-camera')
      assert.equal(await selectedStyle(), 'original')
      assert.equal(await selectedCamera(), 'chase')
      if (!mobile) {
        await page.hover('[data-style=miniature]')
        await waitForPoster('miniature/pass')
        assert.equal(await selectedStyle(), 'original')
        await page.hover(competition ? '#art-title' : '#caption')
        await waitForPoster('scenes/pass')
        await page.focus('[data-style=original]')
        await page.keyboard.press('ArrowLeft')
        assert.equal(await selectedStyle(), 'poly')
        await page.keyboard.press('ArrowLeft')
        assert.equal(await selectedStyle(), 'miniature')
        await page.click('[data-style=original]')
        assert.equal(await selectedStyle(), 'original')
        assert.equal(await page.getAttribute('#hero', 'data-course'), 'pass')
      }
      await press('style-open')
      await page.waitForFunction(() => {
        const images = document.querySelectorAll<HTMLImageElement>('.comparison img')
        return images.length === 2 && Array.from(images).every((image) => image.naturalWidth > 0)
      })
      assert.equal(await page.textContent('#current-look'), 'Original')
      assert.equal(await page.textContent('#next-look'), 'Miniature')
      const { width, height } = page.viewportSize()!
      await page.mouse.move(width / 2, height / 2)
      await page.mouse.down()
      await page.mouse.move(width / 4, height / 2, { steps: 4 })
      await page.mouse.up()
      assert.ok(Math.abs(Number(await page.inputValue('#split')) - 25) <= 1)
      await press('following-look')
      assert.equal(await page.textContent('#next-look'), 'Poly')
      await press('style-close')
      assert.equal(await selectedStyle(), 'original')
      await press('style-open')
      await press('style-apply')
      assert.equal(await selectedStyle(), 'poly')
      assert.equal(await page.evaluate(() => localStorage.getItem('wildline.artStyle')), 'poly')
      assert.equal(await selectedCamera(), 'chase')
      if (competition) await page.click('[data-camera=isometric]')
      else await press('change-camera')
      assert.equal(await selectedCamera(), 'isometric')
      assert.equal(await selectedStyle(), 'poly')
      await waitForPoster('isometric/poly/pass')
      await category('style')
      await press('style-open')
      assert.equal(await page.locator('.comparison img[src*="/isometric/"]').count(), 2)
      await press('style-close')
      assert.equal(await page.textContent('#play strong'), competition ? 'Slalom' : 'Drop in')
      assert.equal(await page.textContent('#machine span'), competition ? 'Skier' : 'Snowboarder')
      assert.equal(await page.isVisible('#daily'), competition)
      if (!competition) {
        assert.deepEqual(await page.locator('#categories button').allTextContents(), [
          'Rider',
          'Weather',
          'Time',
          'Style',
        ])
        assert.equal(await page.locator('#account, #daily, #modes').count(), 0)
      }
      await category('mountain')
      const cycle = async (ids: string[]) => {
        for (const id of ids) {
          await press('next-course')
          assert.equal(await page.getAttribute('#hero', 'data-course'), id)
          assert.equal(await selectedStyle(), 'poly')
          if (!competition) {
            assert.equal(
              await page.textContent('#machine span'),
              id === 'glacier' ? 'Snowmobile' : 'Snowboarder',
            )
            assert.match(await page.innerText('#report'), /Snowfall/i)
          }
          await waitForPoster('isometric/poly/' + id)
          assert.equal(await page.locator(`#style-list img[src$="/${id}-tile.webp"]`).count(), 5)
        }
      }
      await cycle(['park', 'glacier', 'aurora', 'cinder', 'cloudbreak', 'pass'])
      await press('course-list')
      assert.equal(await page.locator('#grid button').count(), 6)
      await press('dismiss')
      if (competition) {
        await page.click('[data-page=Events]')
        assert.equal(await page.locator('[data-activity]').count(), 40)
        assert.equal(await page.locator('[data-event]:not([data-event=survival])').count(), 28)
        await page.selectOption('#picker', 'tricks')
        await page.reload()
        await page.waitForSelector('[data-activity=tricks]')
        assert.equal(await page.inputValue('#picker'), 'tricks')
        await press('close')
        await page.click('[data-mode=escape]')
        await page.waitForSelector('#scene img[src*="/avalanche"]')
        assert.equal(await page.textContent('h1'), 'Avalanche')
        assert.equal(await page.isVisible('#next-course'), false)
        await page.click('[data-mode=all]')
      } else {
        await press('course-list')
        await page.click('#grid [data-course=aurora]')
        await page.waitForSelector('#hero[data-course=aurora]')
        await page.waitForSelector('#mountain[data-live]:not([data-browsing])')
        await page
          .frameLocator('#mountain')
          .locator(
            '#game[data-style=poly][data-rider=snowboarder][data-weather=snow][data-lighting=night]',
          )
          .waitFor()
        await press('play')
        const scene = await drop()
        assert.equal(await scene.inputValue('#rider'), 'snowboarder')
        assert.equal(await scene.inputValue('#weather'), 'snow')
        await page.goBack()
        await page.waitForSelector('body[data-state=home]')
        await category('rider')
        await page.click('[data-rider=skier]')
        await category('weather')
        await page.click('[data-weather=flurry]')
        await category('mountain')
        await page.goto(url + '?home=pass&mode=escape&tab=cup&cup=snow')
        await page.waitForSelector('#hero[data-course=pass]')
        assert.equal(new URL(page.url()).search, '?home=pass')
      }
      await category('style')
      if (competition) await page.click('[data-style=original]')
      else {
        await dragPreview(-95)
        assert.equal(await selectedStyle(), 'original')
      }
      await waitForPoster('isometric/original/pass')
      await page.reload()
      await page.waitForSelector('[data-camera=isometric][aria-pressed=true]', {
        state: 'attached',
      })
      if (competition) await page.click('[data-camera=chase]')
      else await press('change-camera')
      await category('mountain')
      await waitForPoster('scenes/pass')
      const chooseMode = async (mode: string, course: string, title: string) => {
        const button = '[data-mode=' + mode + ']'
        if (mobile) await page.tap(button)
        else await page.click(button)
        assert.equal(await page.getAttribute(button, 'aria-pressed'), 'true')
        assert.equal(await page.getAttribute('#hero', 'data-course'), course)
        assert.equal(await page.textContent('#play strong'), title)
      }
      await category('rider')
      await page.click('[data-page=Garage]')
      assert.equal(await page.locator('#picker option').count(), 3)
      await page.waitForSelector('#turntable[data-model=skier]')
      assert.equal(await page.isVisible('#preview-label'), false)
      if (!competition) {
        const before = await page.evaluate(() => localStorage.getItem('wildline.snow.profile.v1'))
        await page.click('[data-paint="1"]')
        assert.equal(await page.textContent('#equip'), 'Done')
        await press('equip')
        await page.reload()
        await category('rider')
        await page.click('[data-page=Garage]')
        assert.equal(await page.getAttribute('[data-paint="1"]', 'aria-pressed'), 'true')
        assert.equal(
          await page.evaluate(() => localStorage.getItem('wildline.snow.profile.v1')),
          before,
        )
        await page.click('[data-paint="0"]')
      }
      await page.selectOption('#picker', 'skier')
      await page.selectOption('#picker', 'snowboarder')
      await page.waitForSelector('#turntable[data-model=snowboarder]')
      await press('close')
      assert.equal(await page.textContent('#machine span'), 'Snowboarder')
      assert.equal(await page.textContent('#play strong'), competition ? 'First tracks' : 'Drop in')
      await category('rider')
      await page.click('[data-page=Garage]')
      assert.equal(await page.inputValue('#picker'), 'snowboarder')
      await page.selectOption('#picker', 'snowmobile')
      await page.waitForSelector('#turntable[data-model=snowmobile]')
      await press('close')
      assert.equal(await page.textContent('#machine span'), 'Snowmobile')
      if (competition) await chooseMode('free', 'pass', 'Free Roam')
      await press('play')
      if (!competition) {
        const scene = await drop()
        assert.equal(await scene.inputValue('#rider'), 'snowmobile')
        await page.waitForURL('**/wildline/?level=pass')
        // Reload the URL directly to check standalone entry and its controls.
        await page.reload()
      } else await page.waitForURL('**/wildline/?level=pass&mode=free')
      await page.waitForSelector('body[data-state=ready]', { state: 'attached' })
      const cameraMode = () => page.getAttribute('#camera', 'data-view')
      assert.equal(await cameraMode(), 'Chase')
      await press('camera')
      assert.equal(await cameraMode(), 'Isometric')
      await page.keyboard.press('c')
      assert.equal(await cameraMode(), 'Chase')
      const chosen = () => page.getAttribute('#rides [aria-pressed="true"]', 'data-ride')
      assert.equal(await chosen(), 'snowmobile')
      const skier = page.locator('[data-ride="skier"]')
      if (mobile) await skier.tap()
      else await skier.click()
      assert.equal(await chosen(), 'skier')
      await press('options')
      await checkPause()
      await page.click('[data-settings=controls]')
      if (mobile) {
        await page.tap('dialog [data-control=joystick]')
        assert.equal(await page.getAttribute('body', 'data-controls'), 'joystick')
      }
      assert.equal(await page.inputValue('#rider'), 'skier')
      assert.equal(await page.inputValue('#weather'), 'flurry')
      await page.click('[data-settings=sky]')
      await page.selectOption('#weather', 'blizzard')
      assert.equal(await page.inputValue('#wind'), 'variable')
      assert.equal(await page.inputValue('#lighting'), 'golden')
      assert.equal(await page.inputValue('#cloudSpeed'), '100')
      assert.equal(await page.textContent('#timeRate'), '1 day in 10 min')
      await page.click('[data-settings=controls]')
      await page.fill('#sensitivity', '105')
      assert.equal(await page.textContent('#percent'), '105%')
      await page.click('[data-settings=sky]')
      await page.fill('#timeSpeed', '0')
      assert.equal(await page.textContent('#timeRate'), 'Frozen')
      await page.selectOption('#lighting', 'day')
      await page.fill('#cloudSpeed', '0')
      assert.equal(await page.textContent('#cloudRate'), '0×')
      await page.selectOption('#wind', 'gusty')
      await page.click('[data-settings=controls]')
      assert.equal(await page.inputValue('#unit'), 'mi')
      await press('resume')
      await press('audio')
      await press('start')
      await page.waitForFunction(() => Number(document.querySelector('#speed')!.textContent) > 5)
      assert.equal(await page.textContent('#units'), 'MPH')
      assert.equal(await page.textContent('#length'), 'FT')
      if (mobile) {
        // Playwright WebKit supports touch taps but not continuous touch drags.
        await page.mouse.move(130, 430)
        await page.mouse.down()
        await page.mouse.move(200, 355, { steps: 4 })
        await page.waitForFunction(() => document.querySelector('#status')!.textContent === 'Tuck')
        await page.mouse.move(216, 521, { steps: 6 })
        await page.waitForSelector('#stick', { state: 'visible' })
      } else {
        await page.keyboard.down('ArrowRight')
        await page.keyboard.down('KeyW')
        await page.waitForFunction(() => document.querySelector('#status')!.textContent === 'Tuck')
        await page.keyboard.down('Space')
      }
      await page.waitForSelector('#status', { state: 'visible' })
      await page.waitForFunction(() => document.querySelector('#status')!.textContent === 'Braking')
      await page.mouse.up()
      await page.keyboard.up('KeyW')
      await page.keyboard.up('ArrowRight')
      await page.keyboard.up('Space')
      await page.waitForSelector('#status', { state: 'hidden' })
      await press('hold')
      await page.waitForSelector('body[data-state=paused]', { state: 'attached' })
      await checkPause()
      assert.equal(await page.inputValue('#weather'), 'blizzard')
      await page.click('[data-settings=controls]')
      await page.selectOption('#unit', 'km')
      await page.click('[data-settings=sky]')
      await page.selectOption('#weather', 'thunder')
      assert.equal(await page.inputValue('#wind'), 'gusty')
      assert.equal(await page.inputValue('#lighting'), 'day')
      assert.equal(await page.textContent('#localTime'), '12:00')
      await page.fill('#timeSpeed', '8')
      await page.selectOption('#lighting', 'alpine')
      assert.equal(await page.textContent('#timeRate'), '1 day in 30 sec')
      await page.fill('#cloudSpeed', '160')
      await page.selectOption('#wind', 'left')
      await page.click('[data-settings=run]')
      await page.selectOption('#rider', 'snowboarder')
      await switchStyle(page.mainFrame(), 'pixel')
      assert.equal(await page.inputValue('#weather'), 'thunder')
      assert.equal(await page.inputValue('#rider'), 'snowboarder')
      await switchStyle(page.mainFrame(), 'original')
      const value = await page.textContent('#meters')
      await page.waitForTimeout(220)
      assert.equal(await page.textContent('#meters'), value)
      await press('resume')
      await page.waitForFunction(() => document.querySelector('#length')!.textContent === 'M')
      assert.equal(await page.textContent('#units'), 'KM/H')
      const converted = await page.textContent('#meters')
      await page.waitForFunction(
        (previous) => Number(document.querySelector('#meters')!.textContent) > Number(previous),
        converted,
      )
      await press('again')
      await page.waitForFunction(() => document.querySelector('#meters')!.textContent === '0')
      assert.equal(await chosen(), 'snowboarder')
      await page.setViewportSize({ width: 844, height: 390 })
      await page.keyboard.down('ArrowUp')
      await page.waitForSelector('body[data-state=running]', { state: 'attached' })
      await page.waitForFunction(() => document.querySelector('#status')!.textContent === 'Tuck')
      await page.keyboard.up('ArrowUp')
      await page.waitForSelector('#status', { state: 'hidden' })
      await page.reload()
      await page.waitForSelector('body[data-state=ready]', { state: 'attached' })
      assert.equal(await chosen(), 'snowboarder')
      await press('options')
      await checkPause()
      assert.equal(await page.inputValue('#rider'), 'snowboarder')
      assert.equal(await page.inputValue('#weather'), 'thunder')
      assert.equal(await page.inputValue('#sensitivity'), '105')
      assert.equal(await page.inputValue('#unit'), 'km')
      assert.equal(await page.textContent('#units'), 'KM/H')
      assert.equal(await page.textContent('#length'), 'M')
      await page.click('[data-settings=controls]')
      await page.selectOption('#unit', 'mi')
      await page.click('[data-settings=run]')
      assert.equal(await page.inputValue('#wind'), 'left')
      await page.selectOption('#rider', 'snowmobile')
      assert.equal(await page.inputValue('#lighting'), 'alpine')
      assert.equal(await page.inputValue('#cloudSpeed'), '160')
      assert.equal(await page.textContent('#cloudRate'), '1.6×')
      assert.equal(await page.inputValue('#timeSpeed'), '8')
      const time = await page.textContent('#localTime')
      await page.click('[data-settings=sky]')
      await page.selectOption('#wind', 'calm')
      await press('resume')
      await press('start')
      await press('audio')
      if (mobile) {
        await page.mouse.move(308, 231)
        await page.mouse.down()
        await page.mouse.move(360, 149, { steps: 4 })
      } else await page.keyboard.down('ArrowUp')
      await page.waitForFunction(
        () => document.querySelector('#status')!.textContent === 'Throttle',
      )
      await page.waitForFunction(
        (before) => document.querySelector('#localTime')!.textContent !== before,
        time,
      )
      if (mobile) await page.mouse.up()
      else await page.keyboard.up('ArrowUp')
      await page.waitForSelector('#status', { state: 'hidden' })
      await press('again')
      await page.click('[data-level="park"]')
      assert.equal(await page.textContent('#levelName'), 'Summit Park')
      assert.equal(await page.inputValue('#unit'), 'mi')
      assert.equal(await chosen(), 'snowmobile')
      assert.equal(await page.inputValue('#weather'), 'thunder')
      assert.equal(new URL(page.url()).searchParams.get('level'), 'park')
      await page.click('[data-ride="snowboarder"]')
      assert.equal(new URL(page.url()).searchParams.get('level'), 'park')
      assert.equal(await page.getAttribute('body', 'data-vehicle'), 'snowboarder')
      await press('start')
      // A short hop on the flat permits a shifty. A full rotation
      // needs an actual takeoff and room to extend before touchdown.
      assert.equal(await page.locator('#jump').count(), 0)
      if (mobile) {
        await page.mouse.move(320, 240)
        await page.mouse.down()
        await page.waitForFunction(
          () => document.querySelector('#status')!.textContent === 'Charging',
        )
        await page.mouse.move(320, 180)
        await page.mouse.up()
        await page.mouse.move(290, 200)
        await page.mouse.down()
        await page.mouse.move(220, 200)
        await page.mouse.up()
      } else {
        await page.keyboard.press('j')
        await page.keyboard.press('q')
      }
      await page.waitForFunction(
        () =>
          document.querySelector('#airLabel')!.textContent === 'Shifty' &&
          document.querySelector<HTMLElement>('#airLabel')!.dataset.airborne === 'false',
      )
      if (mobile) {
        await page.mouse.move(210, 180)
        await page.mouse.down()
      }
      await page.keyboard.down('ArrowUp')
      await page.waitForFunction(
        () => document.querySelector<HTMLElement>('#airLabel')!.dataset.airborne === 'true',
      )
      // Leave forward held and trigger the trick from the normal controls.
      if (mobile) {
        await page.mouse.move(210, 250)
        await page.mouse.up()
      } else await page.keyboard.press('ArrowLeft')
      await page.waitForFunction(
        (expected) => document.querySelector('#airLabel')!.textContent === 'Landed · ' + expected,
        mobile ? 'Backflip' : 'Left 360',
      )

      await page.keyboard.up('ArrowUp')
      await press('again')
      await page.click('[data-level="pass"]')
      assert.equal(await page.textContent('#levelName'), 'Frostline Pass')
      assert.equal(await chosen(), 'snowboarder')
      assert.equal(await page.locator('#levels button').count(), 6)
      await page.click('[data-level=glacier]')
      await page.waitForSelector('body[data-vehicle=snowmobile][data-state=ready]')
      assert.equal(await page.textContent('#levelName'), 'Glacier Run')
      await page.click('[data-level=park]')
      await page.waitForSelector('body[data-vehicle=snowboarder][data-state=ready]')
      await page.click('header a')
      await page.waitForSelector('#scene img[data-course="park"]')
      if (competition) {
        await page.goto(url + '?home=pass')
        await page.click('[data-page=Cup]')
        assert.equal(await page.locator('[data-round]').count(), 6)
        assert.equal(await page.textContent('#panel-name'), 'Snow Cup')
        if (!mobile) {
          // A race preview must not commit a new destination or change the next launch.
          const background = (course: string) =>
            page.waitForSelector(`#scene img[src$="/${course}.webp"]`)
          await page.hover('[data-round="5"] strong')
          await background('glacier')
          assert.equal(await page.getAttribute('#hero', 'data-course'), 'pass')
          await page.hover('[data-round="3"] small')
          await background('park')
          await page.hover('#panel-name')
          await background('pass')
          await page.keyboard.press('ArrowDown')
          await page.keyboard.press('ArrowDown')
          await background('pass')
        }
        await page.click('[data-round="1"]')
        await page.waitForSelector('#wl-go')
        assert.equal(await page.inputValue('#rider'), 'skier')
        assert.equal(await page.isDisabled('#rider'), true)
        await press('wl-go')
        await page.waitForFunction(() =>
          document.querySelector('#wl-hud b')?.textContent?.includes('/20'),
        )
        const header = await page.locator('header').boundingBox()
        const timer = await page.locator('#wl-hud').boundingBox()
        assert.ok(
          header && timer && timer.y > header.y + header.height,
          'Timer overlaps course name',
        )
        await press('again')
        await page.waitForSelector('#wl-hud')
      }
      for (const [level, event, ride] of [
        ['park', 'slopestyle', 'snowboarder'],
        ['glacier', 'race', 'snowmobile'],
      ]) {
        if (!competition) {
          await page.goto(url + '?home=' + level + '&tab=events&mode=races')
          if (level === 'glacier') {
            await category('rider')
            assert.equal(await page.isDisabled('[data-rider=skier]'), true)
            assert.equal(await page.isDisabled('[data-rider=snowboarder]'), true)
            assert.equal(await page.getAttribute('[data-rider=snowmobile]', 'aria-pressed'), 'true')
            await category('mountain')
          }
          await press('play')
        } else if (level === 'glacier') {
          await page.goto(url + '?home=pass&tab=events')
          await page.click('[data-event=race][data-preview=glacier]')
          await page.waitForURL('**/wildline/?level=glacier&event=race&mode=races')
        } else if (level === 'park') {
          await page.goto(url + '?home=park')
          await press('play')
          await page.waitForURL('**/wildline/?level=park&event=slopestyle')
        } else await page.goto(url + '?level=' + level + '&event=' + event)
        if (competition && mobile && level === 'park')
          await page.tap('#wl-card [data-control=swipes]')
        const run = await drop()
        assert.equal(new URL(page.url()).searchParams.get('level'), level)
        if (!competition && mobile && level === 'park') {
          await run.click('#hold')
          await run.click('[data-settings=controls]')
          await run.tap('dialog [data-control=swipes]')
          await run.click('#resume')
        }
        if (ride) assert.equal(await run.inputValue('#rider'), ride)
        if (mobile && level !== 'glacier') {
          const { width, height } = page.viewportSize()!
          assert.equal(await run.getAttribute('body', 'data-controls'), 'swipes')
          await page.mouse.move(width * 0.4, height * 0.62)
          await page.mouse.down()
          await page.mouse.move(width * 0.41, height * 0.35, { steps: 4 })
          await page.mouse.up()
          assert.equal(await run.getAttribute('#swipe-cue', 'data-gesture'), 'up')
          if (level === 'park') {
            await run.waitForFunction(
              () => document.querySelector('#status')!.textContent === 'Tuck',
            )
            assert.ok(!(await run.isVisible('#stick')))
            // A held upstroke jumps without losing the speed set by the quick one.
            await page.mouse.move(width * 0.7, height * 0.64)
            await page.mouse.down()
            await run.waitForFunction(
              () => document.querySelector('#status')!.textContent === 'Jump ready',
            )
            await page.mouse.move(width * 0.7, height * 0.4)
            await page.mouse.up()
            await run.waitForSelector('#airLabel[data-airborne=true]', { state: 'attached' })
            await run.waitForSelector('#airLabel[data-airborne=false]', { state: 'attached' })
            assert.equal(await run.textContent('#status'), 'Tuck')
          }
        }
        if (level === 'glacier') {
          if (!mobile) await page.keyboard.down('w')
          await run.waitForFunction(
            () => Number(document.querySelector('#speed')?.textContent) > 10,
          )
          if (!mobile) await page.keyboard.up('w')
          if (competition) assert.match(await run.innerText('#wl-hud b'), /P[1-4]\/4/)
        }
      }
      if (mobile) {
        // Reopen a tab that stopped before first paint, then simulate a
        // second interrupted start. Never keep booting a failing renderer.
        const mark = (recovery: boolean) =>
          page.evaluate((recovery) => {
            sessionStorage.setItem(
              'wildline.loading',
              JSON.stringify({ level: 'pass', time: Date.now(), recovery }),
            )
          }, recovery)
        await page.waitForFunction(() => !sessionStorage.getItem('wildline.loading'))
        const canvas = page.locator('canvas[data-renderer]')
        const lastCanvas = competition ? canvas : page.frameLocator('#mountain').locator('#game')
        assert.ok(
          await lastCanvas.evaluate((c) => (c as HTMLCanvasElement).width <= innerWidth * 1.25),
        )
        await page.setViewportSize({ width: 402, height: 780 })
        await page.evaluate(() => localStorage.setItem('wildline.artStyle', 'painterly'))
        await mark(false)
        await page.goto(url + '?level=pass&event=slalom')
        await waitForRide()
        assert.equal(await canvas.getAttribute('data-renderer'), 'WebGL2')
        assert.ok(await canvas.evaluate((c) => (c as HTMLCanvasElement).width <= innerWidth))
        await page.waitForFunction(() => !sessionStorage.getItem('wildline.loading'))
        await mark(true)
        await page.reload()
        await page.waitForSelector('#wl-retry')
        assert.equal(await canvas.count(), 0)
        await page.getByRole('link', { name: 'Retry' }).tap()
        await waitForRide()
        assert.equal(await canvas.getAttribute('data-renderer'), 'WebGL2')
        assert.equal(await canvas.getAttribute('data-style'), 'original')
        await page.goto(url + '?home=pass')
        await waitForPoster('painterly/pass')
        assert.equal(await selectedStyle(), 'painterly')
        await category('style')
        await page.tap('#style-list [data-style=pixel]')
        await waitForPoster('pixel/pass')
        await page.reload()
        assert.equal(await selectedStyle(), 'pixel')
        await press('play')
        const pixel = await drop()
        assert.equal(await pixel.getAttribute('#game', 'data-style'), 'pixel')
        await page.goto(url + '?home=pass&style=miniature')
        await waitForPoster('miniature/pass')
        await press('play')
        const mini = await drop()
        assert.equal(await mini.getAttribute('#game', 'data-style'), 'miniature')
        assert.equal(await page.evaluate(() => localStorage.getItem('wildline.artStyle')), 'pixel')
        await mini.waitForFunction(() => Number(document.querySelector('#meters')?.textContent) > 5)
      }
      for (const [level, lighting] of [
        ['aurora', 'night'],
        ['cinder', 'sunset'],
        ['cloudbreak', 'day'],
      ]) {
        await page.goto(url + '?home=' + level + '&mode=downhill&style=original')
        await page.waitForSelector('#scene img[data-course=' + level + ']')
        await press('play')
        const run = await drop()
        assert.equal(await run.inputValue('#lighting'), lighting)
        await run.waitForFunction(() => Number(document.querySelector('#meters')?.textContent) > 4)
        await run.click('#trail-guide')
        await run.waitForSelector('body[data-state=paused] #trail-sheet[open]')
        assert.equal(await run.locator('#trail-sheet li').count(), 5)
        const stopped = Number(await run.textContent('#meters'))
        await run.click('#trail-sheet .primary')
        await run.waitForFunction(
          (d) => Number(document.querySelector('#meters')?.textContent) > d + 2,
          stopped,
        )
      }
      await page.goto(url + '?home=aurora&style=original')
      await press('plan-trail')
      assert.equal(await page.locator('#route-list button').count(), 5)
      await page.click('#route-list button:first-child')
      if (competition) await press('start')
      const guided = competition ? page.mainFrame() : await drop()
      await guided.waitForSelector('body[data-state=running] #trail-guide')
      assert.match((await guided.textContent('#trail-guide span')) ?? '', /Hearthside/)
      await guided.click('#trail-guide')
      await guided.click('#trail-sheet li:nth-child(3) button')
      await guided.click('#trail-sheet .primary')
      await guided.waitForSelector('body[data-state=running] #trail-guide')
      assert.match((await guided.textContent('#trail-guide span')) ?? '', /North Star/)
      if (!competition) {
        await page.goto(url + '?level=pass&event=avalanche&mode=escape&cup=snow')
        await waitForRide()
        assert.equal(new URL(page.url()).search, '?level=pass')
        assert.equal(await page.locator('#rear-view').count(), 0)
      } else
        for (const [course, event] of [['pass', 'avalanche']]) {
          await page.goto(url + '?home=' + course + '&mode=escape')
          await press('play')
          await page.waitForURL('**/wildline/?level=' + course + '&event=' + event + '&mode=escape')
          await press('wl-go')
          await page.waitForSelector('#rear-view')
          await page.keyboard.down('ArrowDown')
          await page.waitForSelector('#wl-hud[data-danger=high]')
          await page.waitForSelector('#wl-go')
          await page.keyboard.up('ArrowDown')
          assert.equal(await page.textContent('#wl-card strong'), 'Caught')
          await press('wl-go')
          await page.waitForSelector('#rear-view')
          await press('hold')
          const lead = await page.innerText('#wl-hud strong')
          await page.waitForTimeout(180)
          assert.equal(await page.innerText('#wl-hud strong'), lead)
          await press('resume')
        }
      assert.deepEqual(errors, [])
      console.log(mobile ? 'Mobile WebKit passed' : 'Desktop Chromium passed')
    } finally {
      await browser.close()
    }
  }
} finally {
  await server?.close()
}
