import { styleOrder } from '../src/shared/art.ts'
import type { MountainFrame } from '../src/game/rideHost.ts'
// Run the same checks against the local build or the published Pages site.
import { browserTarget } from './browserTarget.ts'
import { webkit, chromium, devices, type Frame } from 'playwright'
import assert from 'node:assert/strict'

const { url, published, server } = await browserTarget(4388)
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
        userAgent: mobile ? devices['iPhone 16 Pro Max'].userAgent : undefined,
        isMobile: mobile,
        hasTouch: mobile,
      })
      page.setDefaultTimeout(published ? 45000 : 15000)
      page.on('pageerror', (e) => errors.push(page.url() + ' · ' + e.message))
      page.on('console', (m) => {
        if (m.type() === 'error')
          errors.push(page.url() + ' · ' + m.text() + ' ' + m.location().url)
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
      const waitForPoster = async (path: string) => {
        const { width, height } = page.viewportSize()!
        const folder = height >= width ? 'tall' : 'wide'
        const suffix = path.replace(/^scenes\//, '')
        const image = await page.waitForSelector(
          `#scene img:first-child[src$="/${folder}/${suffix}-vista.webp"]`,
        )
        const box = await image.boundingBox()
        assert.ok(box && box.x <= 0.5 && box.y <= 0.5, 'Preview must cover the top left corner')
        assert.ok(box.x + box.width >= width - 0.5 && box.y + box.height >= height - 0.5)
      }
      const category = async (id: string) => {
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
        if (Math.abs(dx) > 40 && Math.abs(dy) < 10) {
          const covered = await page.evaluate(() => {
            const layer = document.querySelector('#mountain[data-live]:not([data-browsing])')
              ?? document.querySelector('#scene img')
            if (!layer) return false
            const box = layer.getBoundingClientRect()
            return box.left <= 0.5 && box.right >= innerWidth - 0.5
          })
          assert.ok(covered, 'Dragging the carousel exposed an edge')
        }
        await page.mouse.up()
      }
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
        await page.waitForSelector('#start')
        assert.equal(await page.locator('#wl-overlay, #wl-hud, [data-event]').count(), 0)
        assert.equal(new URL(page.url()).searchParams.has('event'), false)
      }
      const drop = async () => {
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
      assert.match(await page.title(), /^Snowshift · /)
      await page.locator('.word img').evaluate((icon: HTMLImageElement) => icon.decode())
      assert.equal(await page.locator('footer').count(), 0)
      {
        // Hold the new world offscreen so even fast machines exercise
        // cancelling, retrying and handing off a pending race.
        const delayed = /[?]level=crown(&|$)/
        let release!: () => void
        const gate = new Promise<void>((resolve) => { release = resolve })
        await page.route(delayed, async (route) => {
          await gate
          await route.continue()
        })
        await dragPreview(80)
        assert.equal(await page.getAttribute('#hero', 'data-course'), 'crown')
        await waitForPoster('crown')
        await press('play')
        await page.waitForSelector('#launch-wait[open]')
        assert.equal(await page.textContent('#launch-status'), 'Hollow Crown')
        await press('cancel-launch')
        assert.equal(await page.getAttribute('#play', 'aria-busy'), 'false')
        assert.equal(await page.isVisible('#launch-wait'), false)
        await press('play')
        await page.waitForSelector('#launch-wait[open]')
        release()
        const firstRide = await drop()
        assert.equal(new URL(firstRide.url()).searchParams.get('level'), 'crown')
        assert.equal(await page.isVisible('#launch-wait'), false)
        await page.unroute(delayed)
        await page.goBack()
        await page.waitForSelector('body[data-state=home] #play')
        assert.match(await page.innerText('#report'), /Variable/i)
        assert.match(await page.innerText('#report'), /05:30/)
        await dragPreview(-90)
        assert.equal(await page.getAttribute('#hero', 'data-course'), 'pass')
        await page.goto(url + '?home=cinder&style=original')
        await category('weather')
        await page.waitForSelector('#mountain[data-live]')
        const scene = page.frames().find((frame) => frame.parentFrame())
        assert.ok(scene)
        const canvas = await scene.waitForSelector(
          '#game[data-weather=variable][data-lighting=dawn]',
        )
        const fillsViewport = () =>
          canvas.evaluate((element) => {
            const { top, bottom, left, right } = element.getBoundingClientRect()
            return top <= 0 && bottom >= innerHeight && left <= 0 && right >= innerWidth
          })
        assert.ok(await fillsViewport(), 'The mountain picker exposed a canvas edge')
        const menuTime = () => page.getAttribute('#categories [data-category=time] path', 'd')
        const dawn = await menuTime()
        const variable = await page.getAttribute('[data-weather=variable] path', 'd')
        assert.ok(dawn && variable)
        assert.equal(await page.getAttribute('#categories [data-category=weather] path', 'd'), variable)
        await dragPreview(-84)
        await scene.waitForSelector('#game[data-weather=clear]')
        await page.click('[data-weather=blizzard]')
        await category('time')
        await dragPreview(80)
        await scene.waitForSelector('#game[data-weather=blizzard][data-lighting=midnight]')
        assert.notEqual(await menuTime(), dawn)
        await press('sky-reset')
        await scene.waitForSelector('#game[data-weather=blizzard][data-lighting=dawn]')
        assert.equal(await menuTime(), dawn)
        await category('weather')
        await press('sky-reset')
        await scene.waitForSelector('#game[data-weather=variable][data-lighting=dawn]')
        await page.click('[data-weather=clear]')
        await category('time')
        await page.fill('#forecast-time', '4')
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
        // Change the forecast without pausing the embedded ride or replacing its canvas.
        const ridingCanvas = await scene.waitForSelector('#game')
        for (const weather of ['flurry', 'snow']) {
          if (mobile) await scene.tap('#live-weather')
          else await page.keyboard.press('Digit1')
          assert.equal(await scene.inputValue('#weather'), weather)
        }
        assert.equal(await scene.getAttribute('body', 'data-state'), 'running')
        assert.ok(await ridingCanvas.evaluate((c) => c === document.querySelector('#game')))
        await scene.click('#hold')
        await scene.click('[data-settings=sky]')
        assert.equal(await scene.inputValue('#weather'), 'snow')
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
      assert.deepEqual(
        await page.locator('#style-list button:visible').evaluateAll((buttons) =>
          buttons.map((button) => button.getAttribute('data-style')),
        ),
        styleOrder,
      )
      const isometricPressed = () => page.getAttribute('#change-camera', 'aria-pressed')
      assert.equal(await selectedStyle(), 'original')
      assert.equal(await isometricPressed(), 'false')
      if (!mobile) {
        await page.hover('[data-style=miniature]')
        await waitForPoster('miniature/pass')
        assert.equal(await selectedStyle(), 'original')
        await page.hover('#caption')
        await waitForPoster('scenes/pass')
        await page.focus('[data-style=original]')
        await page.keyboard.press('ArrowLeft')
        assert.equal(await selectedStyle(), 'pixel')
        await page.keyboard.press('ArrowLeft')
        assert.equal(await selectedStyle(), 'poly')
        // Compare remembers the previous selection. Use the same opening
        // pair as the touch test after checking reverse navigation.
        await page.click('[data-style=miniature]')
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
      const split = await page.inputValue('#split')
      await press('following-left')
      assert.equal(await page.textContent('#current-look'), 'Painterly')
      assert.equal(await page.textContent('#next-look'), 'Miniature')
      await press('following-look')
      assert.equal(await page.textContent('#next-look'), 'Poly')
      assert.equal(await page.inputValue('#split'), split)
      assert.match((await page.getAttribute('#split', 'aria-valuetext'))!, /Painterly, .*Poly/)
      await press('previous-left')
      assert.equal(await page.textContent('#current-look'), 'Miniature')
      await press('style-close')
      assert.equal(await selectedStyle(), 'original')
      await press('style-open')
      assert.equal(await page.textContent('#current-look'), 'Original')
      await press('following-left')
      assert.equal(await page.textContent('#current-look'), 'Miniature')
      await press('following-left')
      await press('style-apply-left')
      assert.equal(await selectedStyle(), 'painterly')
      await press('style-open')
      assert.equal(await page.textContent('#current-look'), 'Painterly')
      await press('style-apply')
      assert.equal(await selectedStyle(), 'poly')
      assert.equal(await page.evaluate(() => localStorage.getItem('wildline.artStyle')), 'poly')
      assert.equal(await isometricPressed(), 'false')
      await press('change-camera')
      assert.equal(await isometricPressed(), 'true')
      assert.equal(await selectedStyle(), 'poly')
      await waitForPoster('isometric/poly/pass')
      await category('style')
      await press('style-open')
      assert.equal(await page.locator('.comparison img[src*="/isometric/"]').count(), 2)
      await press('style-close')
      assert.equal(await page.textContent('#play strong'), 'Drop in')
      assert.equal(await page.textContent('#machine span'), 'Snowboarder')
      assert.deepEqual(await page.locator('#categories button').allTextContents(), [
        'Mountain',
        'Rider',
        'Weather',
        'Time',
        'Style',
      ])
      assert.equal(await page.locator('#account, #daily, #modes').count(), 0)
      await category('mountain')
      const cycle = async (ids: string[]) => {
        for (const id of ids) {
          await press('next-course')
          assert.equal(await page.getAttribute('#hero', 'data-course'), id)
          assert.equal(
            await page.textContent('#play strong'),
            id === 'prism' || id === 'crown' ? 'Race' : 'Drop in',
          )
          assert.equal(await selectedStyle(), 'poly')
          assert.equal(await page.textContent('#machine span'), 'Snowboarder')
          assert.match(await page.innerText('#report'), /Snowfall/i)
          await waitForPoster('isometric/poly/' + id)
          assert.equal(await page.locator(`#style-list img[src$="/${id}-tile.webp"]`).count(), 5)
        }
      }
      const mountains = ['pass', 'aurora', 'cinder', 'cloudbreak', 'park', 'prism', 'crown']
      await cycle([...mountains.slice(1), mountains[0]])
      await press('course-list')
      assert.deepEqual(
        await page.locator('#grid button').evaluateAll((items) =>
          items.map((item) => item.getAttribute('data-course')),
        ),
        mountains,
      )
      await press('dismiss')
      {
        await press('course-list')
        await page.click('#grid [data-course=aurora]')
        await page.waitForSelector('#hero[data-course=aurora]')
        await page.waitForSelector('#mountain[data-live]:not([data-browsing])')
        await page
          .frameLocator('#mountain')
          .locator(
            '#game[data-style=poly][data-rider=snowboarder][data-weather=snow][data-lighting=dawn]',
          )
          .waitFor()
        // Browse a different look on the same mountain, then launch
        // immediately after another selection. Drop in must wait for it.
        await category('style')
        await page.click('#style-list [data-style=painterly]')
        await page.frameLocator('#mountain').locator('#game[data-style=painterly]').waitFor()
        await page.click('#style-list [data-style=poly]')
        await press('play')
        const scene = await drop()
        assert.equal(await scene.getAttribute('#game', 'data-style'), 'poly')
        assert.equal(await scene.inputValue('#art-style'), 'poly')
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
      await dragPreview(-95)
      assert.equal(await selectedStyle(), 'pixel')
      await waitForPoster('isometric/pixel/pass')
      await dragPreview(-95)
      assert.equal(await selectedStyle(), 'original')
      await waitForPoster('isometric/original/pass')
      await page.reload()
      await page.waitForSelector('#change-camera[aria-pressed=true]')
      await press('change-camera')
      await category('mountain')
      await waitForPoster('scenes/pass')
      await category('rider')
      await page.click('[data-page=Garage]')
      assert.equal(await page.locator('#picker option').count(), 3)
      await page.waitForSelector('#turntable[data-model=skier]')
      assert.equal(await page.locator('#paints button:enabled').count(), 5)
      await page.click('[data-paint="1"]')
      assert.equal(await page.textContent('#equip'), 'Done')
      await press('equip')
      await page.reload()
      await category('rider')
      await page.click('[data-page=Garage]')
      assert.equal(await page.getAttribute('[data-paint="1"]', 'aria-pressed'), 'true')
      assert.equal(await page.evaluate(() => localStorage.getItem('wildline.snow.freePaint')), '1')
      await page.click('[data-paint="0"]')
      await page.selectOption('#picker', 'skier')
      await page.selectOption('#picker', 'snowboarder')
      await page.waitForSelector('#turntable[data-model=snowboarder]')
      await press('close')
      assert.equal(await page.textContent('#machine span'), 'Snowboarder')
      assert.equal(await page.textContent('#play strong'), 'Drop in')
      await category('rider')
      await page.click('[data-page=Garage]')
      assert.equal(await page.inputValue('#picker'), 'snowboarder')
      await page.selectOption('#picker', 'snowmobile')
      await page.waitForSelector('#turntable[data-model=snowmobile]')
      await press('close')
      assert.equal(await page.textContent('#machine span'), 'Snowmobile')
      await press('play')
      {
        const scene = await drop()
        assert.equal(await scene.inputValue('#rider'), 'snowmobile')
        await page.waitForURL(url + '?level=pass')
        // A refreshed ride uses the title carousel, including on Safari.
        await page.reload()
        await page.waitForSelector('#hero[data-course=pass]')
        assert.equal(new URL(page.url()).searchParams.get('home'), 'pass')
        assert.equal(await page.locator('#start, #levels, #wl-retry').count(), 0)
      }
      // Exercise the isolated rendering harness used by the asset baker.
      await page.goto(url + '?level=pass&standalone')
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
      const guide = page.locator('#ride-guide summary')
      const moves = page.locator('#guide-moves')
      assert.ok(await page.locator('#pause-content').evaluate((e) => e.scrollHeight <= e.clientHeight))
      await guide.click()
      await moves.waitFor()
      assert.match(await moves.innerText(), mobile ? /Swipe left or right/ : /Hold and release J/)
      await checkPause()
      await guide.click()
      if (mobile) {
        await page.tap('dialog [data-control=joystick]')
        await guide.tap()
        await page.waitForSelector('#guide-moves:has-text("Drag left or right")')
        assert.equal(await page.getAttribute('body', 'data-controls'), 'joystick')
      }
      assert.equal(await page.inputValue('#rider'), 'skier')
      assert.equal(await page.inputValue('#weather'), 'flurry')
      await page.click('[data-settings=sky]')
      await page.selectOption('#weather', 'blizzard')
      assert.equal(await page.inputValue('#wind'), 'variable')
      assert.equal(await page.inputValue('#lighting'), 'dawn')
      assert.equal(await page.inputValue('#cloudSpeed'), '100')
      assert.equal(await page.textContent('#timeRate'), '1 day in 3 min')
      await page.click('[data-settings=controls]')
      await page.fill('#sensitivity', '105')
      assert.equal(await page.textContent('#percent'), '105%')
      await page.click('[data-settings=sky]')
      await page.fill('#timeSpeed', '7')
      assert.equal(await page.textContent('#timeRate'), '1 day in 2 min')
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
        await page.waitForSelector('#slope[data-drive=tuck]', { state: 'attached' })
        await page.mouse.move(216, 521, { steps: 6 })
        await page.waitForSelector('#stick', { state: 'visible' })
      } else {
        await page.keyboard.down('ArrowRight')
        await page.keyboard.down('KeyW')
        await page.waitForSelector('#slope[data-drive=tuck]', { state: 'attached' })
        await page.keyboard.down('Space')
      }
      assert.equal(
        await page
          .locator('#status, #airLabel, #trickHint, #swipe-cue, header button[title]')
          .count(),
        0,
      )
      await page.waitForSelector('#slope[data-drive=brake]', { state: 'attached' })
      await page.mouse.up()
      await page.keyboard.up('KeyW')
      await page.keyboard.up('ArrowRight')
      await page.keyboard.up('Space')
      await page.waitForSelector('#slope[data-drive=glide]', { state: 'attached' })
      await press('hold')
      await page.waitForSelector('body[data-state=paused]', { state: 'attached' })
      await checkPause()
      for (const view of ['wl-photo', 'wl-look']) {
        await press(view)
        await page.waitForSelector('body.wl-photo #pause')
        await press('pause')
        await page.waitForSelector('#pause:not(.wl-photo) #resume')
        assert.equal(await page.getAttribute('body', 'data-state'), 'paused')
      }
      assert.equal(await page.inputValue('#weather'), 'blizzard')
      await page.click('[data-settings=controls]')
      await page.selectOption('#unit', 'km')
      await page.click('[data-settings=sky]')
      await page.selectOption('#weather', 'thunder')
      assert.equal(await page.inputValue('#wind'), 'gusty')
      assert.equal(await page.inputValue('#lighting'), 'day')
      assert.equal(await page.textContent('#localTime'), '12:00')
      await page.fill('#timeSpeed', '9')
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
      await page.waitForSelector('#slope[data-drive=tuck]', { state: 'attached' })
      await page.keyboard.up('ArrowUp')
      await page.waitForSelector('#slope[data-drive=glide]', { state: 'attached' })
      await page.clock.install()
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
      await page.click('[data-settings=controls]')
      await guide.click()
      await page.waitForSelector('#guide-moves:has-text("Drift")')
      assert.doesNotMatch(await moves.innerText(), /stance|Grab|Rails/)
      assert.equal(await page.inputValue('#lighting'), 'alpine')
      assert.equal(await page.inputValue('#cloudSpeed'), '160')
      assert.equal(await page.textContent('#cloudRate'), '1.6×')
      assert.equal(await page.inputValue('#timeSpeed'), '9')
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
      await page.waitForSelector('#slope[data-drive=throttle]', { state: 'attached' })
      await page.waitForFunction(
        (before) => document.querySelector('#localTime')!.textContent !== before,
        time,
      )
      if (mobile) await page.mouse.up()
      else await page.keyboard.up('ArrowUp')
      await page.waitForSelector('#slope[data-drive=glide]', { state: 'attached' })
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
        await page.waitForSelector('#slope[data-drive=charging]', { state: 'attached' })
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
          document.querySelector<HTMLElement>('#slope')!.dataset.landing === 'Shifty' &&
          document.querySelector<HTMLElement>('#slope')!.dataset.airborne === 'false',
      )
      // Use simulated time for a real hold and release. A single key
      // press or an instantaneous flick should never buy a full trick.
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 180)))
      await page.keyboard.down('ArrowUp')
      const airborne = () => page.getAttribute('#slope', 'data-airborne')
      // WebGPU completion runs on the real device clock. Feeding a whole
      // second of synthetic rAFs in one task fills the iOS frame queue
      // before the GPU can acknowledge even the first draw.
      async function advance(ms: number) {
        if (!mobile) return page.clock.runFor(ms)
        for (let elapsed = 0; elapsed < ms; elapsed += 16) {
          await page.clock.runFor(16)
          await page.waitForTimeout(16)
        }
      }
      for (let i = 0; i < 90 && (await airborne()) !== 'true'; ++i) await advance(48)
      assert.equal(await airborne(), 'true')
      if (mobile) {
        await page.mouse.move(210, 180)
        await page.mouse.down()
        await page.mouse.move(210, 250)
        await advance(896)
        await page.mouse.up()
      } else {
        await page.keyboard.down('ArrowLeft')
        await advance(800)
        await page.keyboard.up('ArrowLeft')
      }
      await page.clock.resume()
      // Assert the actual first landing before another ramp changes it.
      await page.waitForFunction(
        () => document.querySelector<HTMLElement>('#slope')!.dataset.airborne === 'false',
      )
      assert.equal(
        await page.getAttribute('#slope', 'data-landing'),
        mobile ? 'Landed · Backflip' : 'Landed · Left 360',
      )

      await page.keyboard.up('ArrowUp')
      await press('again')
      await page.click('[data-level="pass"]')
      assert.equal(await page.textContent('#levelName'), 'Frostline Pass')
      assert.equal(await chosen(), 'snowboarder')
      assert.deepEqual(
        await page.locator('#levels button').evaluateAll((items) =>
          items.map((item) => item.getAttribute('data-level')),
        ),
        mountains,
      )
      assert.equal(await page.locator('[data-level=glacier]').count(), 0)
      assert.equal(await page.locator('#rides button:enabled').count(), 3)
      await page.click('[data-level=park]')
      await page.waitForSelector('body[data-vehicle=snowboarder][data-state=ready]')
      await page.click('header a')
      await page.waitForSelector('#scene img[data-course="park"]')
      for (const [level, ride] of [
        ['park', 'snowboarder'],
        ['prism', 'snowboarder'],
        ['crown', 'skier'],
        ['cinder', 'snowmobile'],
      ]) {
        await page.goto(url + '?home=' + level + '&rider=' + ride)
        await category('rider')
        assert.equal(await page.locator('#rider-options button:enabled').count(), 3)
        assert.equal(await page.getAttribute('[data-rider=' + ride + ']', 'aria-pressed'), 'true')
        await category('mountain')
        if (level === 'prism') {
          await press('plan-trail')
          assert.equal(await page.textContent('#trail-title'), 'Prism Plunge')
          assert.equal(await page.locator('#route-list button').count(), 3)
          await page.click('#route-list button:first-child')
        } else await press('play')
        const run = await drop()
        assert.equal(new URL(page.url()).searchParams.get('level'), level)
        if (mobile && level === 'park') {
          await run.click('#hold')
          await run.click('[data-settings=controls]')
          await run.tap('dialog [data-control=swipes]')
          await run.tap('#ride-guide summary')
          await run.waitForSelector('#guide-moves:has-text("Rails and boxes")')
          await run.click('#resume')
        }
        assert.equal(await run.inputValue('#rider'), ride)
        if (level === 'prism' || level === 'crown') {
          await run.waitForFunction(() => {
            const progress = document.querySelector('#race-line span')
            return progress && progress.getBoundingClientRect().width > 4
          })
          assert.notEqual(await run.textContent('#race-time'), '0:00.000')
          await run.waitForSelector('#trail-guide')
          if (level === 'prism') {
            assert.match(await run.innerText('#trail-guide span'), /West Ridge/)
            await run.click('#trail-guide')
            await run.waitForSelector('body[data-state=paused] #trail-sheet[open]')
            const pausedTime = await run.textContent('#race-time')
            const jump = run.locator('#trail-sheet li:nth-child(3) button')
            await jump.click()
            assert.equal(await jump.getAttribute('aria-pressed'), 'true')
            assert.equal(await run.textContent('#race-time'), pausedTime)
            await run.click('#trail-sheet .primary')
            await run.waitForSelector('#trail-guide:has-text("Jump Line")')
            await run.waitForFunction(
              (time) => document.querySelector('#race-time')?.textContent !== time,
              pausedTime,
            )
          }
          await run.click('#hold')
          const stopped = await run.textContent('#race-time')
          await page.waitForTimeout(150)
          assert.equal(await run.textContent('#race-time'), stopped)
          await run.click('#resume')
        }
        if (mobile) {
          const { width, height } = page.viewportSize()!
          assert.equal(await run.getAttribute('body', 'data-controls'), 'swipes')
          await page.mouse.move(width * 0.4, height * 0.62)
          await page.mouse.down()
          await page.mouse.move(width * 0.41, height * 0.35, { steps: 4 })
          await page.mouse.up()
          assert.equal(await run.locator('#swipe-cue, #airLabel, #status').count(), 0)
          await run.waitForSelector('#slope:is([data-drive=tuck], [data-drive=throttle])', {
            state: 'attached',
          })
          if (level === 'park') {
            assert.ok(!(await run.isVisible('#stick')))
            // A held upstroke jumps without losing the speed set by the quick one.
            await page.mouse.move(width * 0.7, height * 0.64)
            await page.mouse.down()
            await run.waitForSelector('#slope[data-drive=charged]', { state: 'attached' })
            await page.mouse.move(width * 0.7, height * 0.4)
            await page.mouse.up()
            await run.waitForSelector('#slope[data-airborne=true]', { state: 'attached' })
            await run.waitForSelector('#slope[data-airborne=false]', { state: 'attached' })
            assert.equal(await run.getAttribute('#slope', 'data-drive'), 'tuck')
          }
        }
        if (ride === 'snowmobile') {
          if (!mobile) await page.keyboard.down('w')
          await run.waitForFunction(
            () => Number(document.querySelector('#speed')?.textContent) > 10,
          )
          if (!mobile) await page.keyboard.up('w')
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
        const canvas = page.frameLocator('#mountain').locator('#game')
        assert.ok(await canvas.evaluate((c) => (c as HTMLCanvasElement).width <= innerWidth * 1.25))
        await page.setViewportSize({ width: 402, height: 780 })
        await page.evaluate(() => localStorage.setItem('wildline.artStyle', 'painterly'))
        await mark(false)
        // A retired link must use the replacement mountain for crash recovery, too.
        await page.goto(url + '?level=glacier&event=race&mode=races')
        await page.waitForSelector('#mountain[data-live]')
        assert.equal(new URL(page.url()).searchParams.get('home'), 'pass')
        assert.equal(await canvas.getAttribute('data-renderer'), 'WebGL2')
        assert.ok(await canvas.evaluate((c) => (c as HTMLCanvasElement).width <= innerWidth))
        await page.waitForFunction(() => !sessionStorage.getItem('wildline.loading'))
        await mark(true)
        await page.reload()
        await page.waitForSelector('#mountain[data-live]')
        assert.equal(await page.locator('#wl-retry, #levels, #start').count(), 0)
        assert.equal(await canvas.getAttribute('data-renderer'), 'WebGL2')
        assert.equal(await canvas.getAttribute('data-style'), 'painterly')
        // Even a second device failure leaves a usable title screen.
        await page.locator('#mountain').evaluate((el) => (el as MountainFrame).rideHost!.failed())
        assert.equal(await page.textContent('#play strong'), 'Retry')
        assert.equal(await page.locator('#mountain, #wl-retry, #levels, #start').count(), 0)
        await press('play')
        const recovered = await drop()
        for (const look of ['poly', 'pixel']) {
          await recovered.tap('#live-style')
          await recovered.waitForSelector('#game[data-style=' + look + ']')
        }
        await page.evaluate(() => localStorage.setItem('wildline.artStyle', 'painterly'))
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
        ['aurora', 'dawn'],
        ['cinder', 'sunset'],
        ['cloudbreak', 'dawn'],
      ]) {
        await page.goto(url + '?home=' + level + '&style=original')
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
      const guided = await drop()
      await guided.waitForSelector('body[data-state=running] #trail-guide')
      assert.match((await guided.textContent('#trail-guide span')) ?? '', /Hearthside/)
      await guided.click('#trail-guide')
      await guided.click('#trail-sheet li:nth-child(3) button')
      await guided.click('#trail-sheet .primary')
      await guided.waitForSelector('body[data-state=running] #trail-guide')
      assert.match((await guided.textContent('#trail-guide span')) ?? '', /North Star/)
      await page.goto(url + '?level=pass&standalone&event=avalanche&mode=escape&cup=snow')
      await waitForRide()
      assert.equal(new URL(page.url()).search, '?level=pass&standalone=')
      assert.equal(await page.locator('#rear-view').count(), 0)
      assert.equal(await page.isVisible('#live-weather'), false)
      assert.equal(await page.isVisible('#live-lighting'), false)
      assert.equal(await page.isVisible('#live-style'), false)
      assert.equal(await page.isVisible('#live-rider'), false)
      await press('start')
      assert.deepEqual(
        await page.locator('.quick button:visible').evaluateAll(buttons => buttons.map(b => b.id)),
        ['camera', 'live-weather', 'live-lighting', 'live-style', 'live-rider'],
      )
      await page.keyboard.down('w')
      for (const [i, id] of ['weather', 'lighting'].entries()) {
        const before = await page.inputValue('#' + id)
        if (mobile) await press('live-' + id)
        else await page.keyboard.press('Digit' + (i + 1))
        assert.notEqual(await page.inputValue('#' + id), before, id)
        assert.equal(await page.getAttribute('body', 'data-state'), 'running')
        assert.equal(await page.locator('dialog[open]').count(), 0)
      }
      const extra = page.locator('#wind, #rider, #zoom, #unit, #cloudSpeed, #timeSpeed, #sensitivity')
      const values = () => extra.evaluateAll(nodes => nodes.map(n => (n as HTMLInputElement).value))
      const saved = await values()
      const surface = await page.waitForSelector('#game')
      const riders = ['skier', 'snowboarder', 'snowmobile']
      const first = riders.indexOf(await page.inputValue('#rider'))
      for (let i = 1; i <= riders.length; i++) {
        const expected = riders[(first + i) % riders.length]
        if (mobile) await press('live-rider')
        else await page.keyboard.press('Digit4')
        assert.equal(await page.inputValue('#rider'), expected)
        assert.equal(await page.getAttribute('body', 'data-vehicle'), expected)
        assert.equal(await page.evaluate(() => localStorage.getItem('wildline.rider')), expected)
        assert.equal(await page.getAttribute('body', 'data-state'), 'running')
        assert.ok(await surface.evaluate(c => c === document.querySelector('#game')))
      }
      assert.deepEqual(await values(), saved)
      const styles = await page.locator('#art-style option').evaluateAll(options =>
        options.map(option => (option as HTMLOptionElement).value),
      )
      assert.deepEqual(styles, styleOrder)
      const current = styles.indexOf(await page.inputValue('#art-style'))
      const next = styles[(current + 1) % styles.length]
      const distance = await page.textContent('#meters')
      if (mobile) await press('live-style')
      else await page.keyboard.press('Digit3')
      await page.waitForSelector('#game[data-style=' + next + ']')
      await page.waitForSelector('#live-style[aria-busy=false]')
      assert.equal(await page.inputValue('#art-style'), next)
      assert.equal(await page.getAttribute('body', 'data-state'), 'running')
      assert.equal(await page.locator('dialog[open]').count(), 0)
      assert.equal(await page.locator('#slope canvas').count(), 1)
      assert.ok(await surface.evaluate(c => c === document.querySelector('#game')), 'Style switch replaced the visible canvas')
      await page.waitForFunction(before => document.querySelector('#meters')?.textContent !== before, distance)
      // A burst moves the dial through every stop. Phones coalesce a
      // complete lap to no work. Desktop still presents every look.
      const lap = await page.evaluate(async (count) => {
        const style = document.querySelector<HTMLButtonElement>('#live-style')!
        const seen: string[] = []
        const icons = new Set<string>()
        const stops = new Set<string>()
        const watch = new MutationObserver(() => {
          seen.push(document.querySelector<HTMLCanvasElement>('#game')!.dataset.style!)
        })
        watch.observe(document.querySelector('#slope')!, {
          childList: true,
          subtree: true,
          attributeFilter: ['data-style'],
        })
        const start = performance.now()
        for (let i = 0; i < count; i++) {
          style.click()
          stops.add(style.querySelector('circle:last-child')!.getAttribute('stroke-dashoffset')!)
        }
        while (style.ariaBusy === 'true' && performance.now() - start < 20000) {
          await new Promise(requestAnimationFrame)
          icons.add(style.querySelector('path')!.getAttribute('d')!)
        }
        watch.disconnect()
        return { seen, icons: icons.size, stops: stops.size }
      }, styles.length)
      assert.deepEqual(lap.seen, mobile ? [] : styles.map((_, i) => styles[(current + 2 + i) % styles.length]))
      assert.ok(await surface.evaluate(c => c === document.querySelector('#game')), 'Style cycle replaced the visible canvas')
      if (!mobile) assert.equal(lap.icons, styles.length)
      assert.equal(lap.stops, styles.length)
      assert.equal(await page.evaluate(() => localStorage.getItem('wildline.artStyle')), next)
      assert.equal(await page.inputValue('#art-style'), next)
      for (let n = 5; n <= 9; n++) await page.keyboard.press('Digit' + n)
      assert.deepEqual(await values(), saved)
      await page.keyboard.up('w')
      // Opening settings with work queued keeps the last visible choice.
      await page.evaluate(() => {
        const style = document.querySelector<HTMLButtonElement>('#live-style')!
        style.click()
        style.click()
        document.querySelector<HTMLButtonElement>('#hold')!.click()
      })
      assert.equal(await page.getAttribute('#live-style', 'aria-busy'), 'false')
      assert.equal(await page.inputValue('#art-style'), next)
      const paused = await page.inputValue('#weather')
      await page.keyboard.press('Digit1')
      await page.keyboard.press('Digit4')
      assert.equal(await page.inputValue('#rider'), riders[first])
      assert.equal(await page.inputValue('#weather'), paused)
      await page.click('[data-settings=sky]')
      await page.selectOption('#weather', 'blizzard')
      await page.fill('#timeSpeed', '0')
      await page.selectOption('#lighting', 'midnight')
      await press('resume')
      await page.waitForSelector('#live-weather')
      assert.match((await page.getAttribute('#live-weather', 'aria-label'))!, /Blizzard/)
      // With the clock frozen, each button should show seven distinct icons and wrap.
      for (const [id, key, cycle] of [
        ['weather', 'Digit1', ['thunder', 'fog', 'variable', 'clear', 'flurry', 'snow', 'blizzard']],
        ['lighting', 'Digit2', ['dawn', 'golden', 'day', 'sunset', 'alpine', 'night', 'midnight']],
      ] as const) {
        const icon = () => page.getAttribute('#live-' + id + ' path', 'd')
        const first = await icon()
        const seen = new Set<string>()
        for (const expected of cycle) {
          if (mobile) await press('live-' + id)
          else await page.keyboard.press(key)
          assert.equal(await page.inputValue('#' + id), expected)
          const path = await icon()
          assert.ok(path)
          seen.add(path)
          if (expected === 'variable') {
            assert.match((await page.getAttribute('#live-weather', 'aria-label'))!, /Variable/)
            assert.equal(await page.evaluate(() => localStorage.getItem('wildline.weather')), expected)
          }
        }
        assert.equal(seen.size, cycle.length)
        assert.equal(await icon(), first)
      }
      await press('hold')
      await page.click('[data-settings=sky]')
      await page.selectOption('#lighting', 'dawn')
      await page.fill('#timeSpeed', '9')
      await press('resume')
      await page.waitForSelector('#live-lighting[aria-label^="Golden hour"]')
      assert.equal(await page.inputValue('#lighting'), 'dawn')
      assert.deepEqual(errors, [])
      console.log(mobile ? 'Mobile WebKit passed' : 'Desktop Chromium passed')
    } finally {
      await browser.close()
    }
  }
} finally {
  await server?.close()
}
