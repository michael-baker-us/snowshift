// Run the same checks against the local build or the published Pages site.
import { preview } from 'vite'
import { webkit, chromium } from 'playwright'
import assert from 'node:assert/strict'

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
      page.on('pageerror', (e) => errors.push(e.message))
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
      await page.goto(url)
      await page.waitForSelector('#scene img')
      assert.equal(await page.locator('footer, iframe').count(), 0)
      const selectedStyle = () => page.getAttribute('#style-list [aria-pressed=true]', 'data-style')
      assert.equal(await page.locator('#style-list button:visible').count(), 5)
      const selectedCamera = () =>
        page.getAttribute('#camera-options [aria-pressed=true]', 'data-camera')
      assert.equal(await selectedStyle(), 'original')
      assert.equal(await selectedCamera(), 'chase')
      if (!mobile) {
        await page.hover('[data-style=miniature]')
        await page.waitForSelector('#scene img[src$="/miniature/pass.webp"]')
        assert.equal(await selectedStyle(), 'original')
        await page.hover('#art-title')
        await page.waitForSelector('#scene img[src$="/scenes/pass.webp"]')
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
      await page.click('[data-camera=isometric]')
      assert.equal(await selectedCamera(), 'isometric')
      assert.equal(await selectedStyle(), 'poly')
      await page.waitForSelector('#scene img[src*="/isometric/poly/pass"]')
      await press('style-open')
      assert.equal(await page.locator('.comparison img[src*="/isometric/"]').count(), 2)
      await press('style-close')
      assert.equal(await page.textContent('#play strong'), 'Slalom')
      assert.equal(await page.textContent('#machine span'), 'Skier')
      assert.ok(await page.isVisible('#daily'))
      const cycle = async (ids: string[]) => {
        for (const id of ids) {
          await press('next-course')
          assert.equal(await page.getAttribute('#hero', 'data-course'), id)
          await page.waitForSelector(`#scene img[src*="/isometric/poly/${id}"]`)
          assert.equal(await page.locator(`#style-list img[src$="/${id}-tile.webp"]`).count(), 5)
        }
      }
      await cycle(['park', 'glacier', 'aurora', 'cinder', 'cloudbreak', 'pass'])
      await press('course-list')
      assert.equal(await page.locator('#grid button').count(), 6)
      await press('dismiss')
      await page.click('[data-page=Events]')
      assert.equal(await page.locator('[data-activity]').count(), 40)
      assert.equal(await page.locator('[data-event]:not([data-event=survival])').count(), 28)
      assert.equal(await page.locator('[data-activity=fishing]').count(), 0)
      await page.selectOption('#picker', 'tricks')
      await page.reload()
      await page.waitForSelector('[data-activity=tricks]')
      assert.equal(await page.inputValue('#picker'), 'tricks')
      await press('close')
      await page.click('[data-mode=escape]')
      await page.waitForSelector('#scene img[src*="/avalanche"]')
      assert.equal(await page.textContent('h1'), 'Avalanche')
      assert.equal(await page.isVisible('#next-course'), false)
      await press('collection')
      assert.equal(await page.locator('#grid button').count(), 7)
      await page.click('#grid [data-course=surf]')
      assert.equal(await page.textContent('#play strong'), 'Ride the reef')
      assert.equal(await page.isVisible('#daily'), false)
      await press('collection')
      assert.equal(await page.textContent('h1'), 'Avalanche')
      await page.click('[data-mode=all]')
      await press('collection')
      await page.click('#grid [data-course=rally]')
      await cycle(['sea', 'wave', 'timber', 'strait', 'plunge', 'surf', 'rally'])
      await page.click('[data-style=original]')
      await page.waitForSelector('#scene img[src*="/isometric/original/rally"]')
      await page.reload()
      await page.waitForSelector('[data-camera=isometric][aria-pressed=true]')
      await page.click('[data-camera=chase]')
      await page.waitForSelector('#scene img[src*="/scenes/rally"]')
      assert.equal(await page.textContent('#play strong'), 'Shakedown')
      // Course selection is scoped to the mode and follows the vehicle family.
      const chooseMode = async (mode: string, course: string, title: string) => {
        const button = '[data-mode=' + mode + ']'
        if (mobile) await page.tap(button)
        else await page.click(button)
        assert.equal(await page.getAttribute(button, 'aria-pressed'), 'true')
        assert.equal(await page.getAttribute('#hero', 'data-course'), course)
        assert.equal(await page.textContent('#play strong'), title)
      }
      await chooseMode('escape', 'plunge', 'Start escape')
      await page.waitForSelector('#scene img[src*="/rockslide"]')
      assert.equal(await page.textContent('h1'), 'Rockslide')
      await chooseMode('races', 'timber', 'Timberline Grand Prix')
      await press('next-course')
      assert.equal(await page.getAttribute('#hero', 'data-course'), 'strait')
      await press('next-course')
      assert.equal(await page.getAttribute('#hero', 'data-course'), 'timber')
      await press('course-list')
      assert.equal(await page.locator('#grid button').count(), 2)
      await page.click('#grid [data-course=strait]')
      await chooseMode('downhill', 'wave', 'Over the edge')
      await page.click('[data-page=Events]')
      assert.equal(await page.inputValue('#picker'), 'downhill')
      assert.equal(await page.locator('[data-activity=downhill]').count(), 2)
      await page.selectOption('#picker', 'fishing')
      await page.reload()
      await page.waitForSelector('[data-activity=fishing]')
      assert.equal(await page.inputValue('#picker'), 'fishing')
      await press('close')
      assert.equal(await page.getAttribute('[data-mode=downhill]', 'aria-pressed'), 'true')
      await chooseMode('survival', 'wave', 'Survival')
      await press('course-list')
      assert.equal(await page.locator('#grid button').count(), 7)
      await page.click('#grid [data-course=rally]')
      await chooseMode('all', 'rally', 'Shakedown')
      await page.click('[data-page=Events]')
      await page.waitForFunction(() => {
        const photos = Array.from(document.querySelectorAll<HTMLImageElement>('.schedule img'))
        return (
          new Set(photos.map((img) => img.src)).size === 8 &&
          photos.every((img) => img.naturalWidth > 0)
        )
      })
      assert.equal(await page.locator('[data-activity]').count(), 39)
      assert.equal(await page.locator('[data-event]:not([data-event=survival])').count(), 25)
      await page.selectOption('#picker', 'plunge')
      assert.equal(await page.locator('[data-activity][data-preview=plunge]').count(), 6)
      await press('next-option')
      assert.equal(await page.inputValue('#picker'), 'surf')
      await press('next-option')
      assert.equal(await page.inputValue('#picker'), 'all')
      await press('next-option')
      assert.equal(await page.inputValue('#picker'), 'races')
      assert.equal(await page.locator('[data-event=race]').count(), 2)
      if (!mobile) {
        await page.hover('[data-event=race][data-preview=strait] strong')
        await page.waitForSelector('#scene img[data-course=strait]')
        assert.equal(await page.getAttribute('#hero', 'data-course'), 'rally')
      }
      await page.selectOption('#picker', 'rally')
      assert.equal(await page.locator('[data-event]:disabled').count(), 2)
      await page.click('[data-event=sprint]')
      await page.waitForURL('**/wildline/?level=rally&event=sprint')
      await page.waitForSelector('#wl-go')
      if (mobile) {
        assert.equal(await page.getAttribute('body', 'data-controls'), 'swipes')
        await page.tap('#wl-card [data-control=joystick]')
        assert.equal(await page.getAttribute('body', 'data-controls'), 'joystick')
        await page.tap('#wl-card [data-control=swipes]')
        await page.setViewportSize({ width: 740, height: 350 })
        const start = await page.locator('#wl-go').boundingBox()
        assert.ok(start && start.y + start.height <= 350, 'Start run clipped in landscape')
        await page.setViewportSize({ width: 402, height: 780 })
      } else assert.equal(await page.locator('[data-control]').count(), 0)
      await press('wl-go')
      await page.waitForSelector('#wl-hud')
      if (mobile) {
        assert.ok(!(await page.isVisible('#steer')))
        await page.mouse.move(125, 410)
        await page.mouse.down()
        await page.mouse.move(204, 440)
        await page.mouse.up()
        assert.equal(await page.getAttribute('#swipe-cue', 'data-gesture'), 'right')
        await page.tap('#race', { position: { x: 120, y: 410 } })
        assert.equal(await page.getAttribute('#swipe-cue', 'data-gesture'), 'center')
      }
      await press('pause')
      if (mobile) await page.tap('dialog [data-control=joystick]')
      await press('wl-photo')
      await page.waitForSelector('body.wl-photo dialog')
      await page.mouse.click(100, 100)
      await page.click('#wl-links a')
      await page.click('[data-page=Garage]')
      await page.click('[data-paint="1"]')
      assert.equal(await page.locator('#equip').isDisabled(), true)
      assert.equal(await page.locator('iframe').count(), 0)
      assert.equal(await page.locator('#picker option').count(), 7)
      const garage = await page.waitForSelector('#turntable[data-model=apex]')
      const preview = page.locator('#turntable')
      const firstColor = await preview.screenshot()
      assert.equal(await page.locator('iframe').count(), 0)
      assert.equal(await page.getAttribute('[data-equipped]', 'data-paint'), '0')
      await page.click('[data-paint="2"]')
      assert.equal(await page.textContent('#color-name'), 'Volt')
      assert.equal(await page.isVisible('#preview-label'), true)
      // Check the rendered canvas, not just the name or pressed state.
      const secondColor = await preview.screenshot()
      await page.click('[data-paint="1"]')
      const repeat = await preview.screenshot()
      // Desktop MSAA can round a few edge samples up or down by one
      // channel value. A compressed byte comparison can turn that into
      // a huge diff. Check the visible paint change and restoration.
      const [change, restored] = await page.evaluate(
        async (photos) => {
          const pixels = async (data: string) => {
            const image = new Image()
            image.src = 'data:image/png;base64,' + data
            await image.decode()
            const canvas = document.createElement('canvas')
            canvas.width = image.naturalWidth
            canvas.height = image.naturalHeight
            const g = canvas.getContext('2d')!
            g.drawImage(image, 0, 0)
            return g.getImageData(0, 0, canvas.width, canvas.height)
          }
          const first = await pixels(photos[0])
          const diffs = []
          for (const photo of photos.slice(1)) {
            const frame = await pixels(photo)
            if (frame.width !== first.width || frame.height !== first.height)
              throw Error('The preview changed size during a paint change')
            let peak = 0,
              changed = 0
            for (let i = 0; i < first.data.length; i++) {
              const delta = Math.abs(first.data[i] - frame.data[i])
              if (delta) changed++
              peak = Math.max(peak, delta)
            }
            diffs.push({ peak, fraction: changed / first.data.length })
          }
          return diffs
        },
        [firstColor, secondColor, repeat].map((photo) => photo.toString('base64')),
      )
      assert.ok(
        change.fraction > 0.01 && change.peak > 20,
        'Changing paint should update the model',
      )
      assert.ok(
        restored.peak <= 1 && restored.fraction < 0.0001,
        'The first paint should be restored',
      )
      const angle = Number(await page.inputValue('#orbit'))
      await page.focus('#orbit')
      await page.keyboard.press('ArrowRight')
      assert.equal(Number(await page.inputValue('#orbit')), angle + 1)
      await press('reset-view')
      assert.equal(Number(await page.inputValue('#orbit')), angle)
      assert.equal(await page.getAttribute('#hero', 'data-course'), 'rally')
      assert.equal(
        await garage.evaluate((canvas) => canvas === document.querySelector('#turntable')),
        true,
      )
      // Switch disciplines via Garage. Both choices must reach the right
      // scene even after driving on snow, and fishing still needs its winch.
      const boat = mobile ? 'marlin' : 'orca'
      const car = mobile ? 'bison' : 'strada'
      await page.selectOption('#picker', boat)
      await page.waitForSelector('#turntable[data-model=' + boat + ']')
      await press('close')
      assert.equal(await page.getAttribute('#hero', 'data-course'), 'sea')
      assert.equal(await page.textContent('#play strong'), 'Channel dash')
      await press('machine')
      assert.equal(await page.inputValue('#picker'), boat)
      await page.selectOption('#picker', car)
      await page.waitForSelector('#turntable[data-model=' + car + ']')
      await page.click('[data-page=Home]')
      assert.equal(await page.getAttribute('#hero', 'data-course'), 'rally')
      assert.equal(await page.locator('iframe, #turntable').count(), 0)
      await press('collection')
      await page.click('[data-page=Garage]')
      assert.equal(await page.locator('#picker option').count(), 3)
      await page.waitForSelector('#turntable[data-model=skier]')
      assert.equal(await page.isVisible('#preview-label'), false)
      await page.selectOption('#picker', 'skier')
      await page.selectOption('#picker', 'snowboarder')
      await page.waitForSelector('#turntable[data-model=snowboarder]')
      await press('close')
      assert.equal(await page.textContent('#machine span'), 'Snowboarder')
      assert.equal(await page.textContent('#play strong'), 'First tracks')
      await press('machine')
      assert.equal(await page.inputValue('#picker'), 'snowboarder')
      await page.selectOption('#picker', 'snowmobile')
      await page.waitForSelector('#turntable[data-model=snowmobile]')
      await page.click('[data-page=Home]')
      assert.equal(await page.textContent('#machine span'), 'Snowmobile')
      await chooseMode('free', 'pass', 'Free Roam')
      await press('play')
      await page.waitForURL('**/wildline/?level=pass&mode=free')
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
      if (mobile) assert.equal(await page.getAttribute('body', 'data-controls'), 'joystick')
      assert.equal(await page.inputValue('#rider'), 'skier')
      assert.equal(await page.inputValue('#weather'), 'flurry')
      await page.selectOption('#weather', 'blizzard')
      assert.equal(await page.inputValue('#wind'), 'variable')
      assert.equal(await page.inputValue('#lighting'), 'golden')
      assert.equal(await page.inputValue('#cloudSpeed'), '100')
      assert.equal(await page.textContent('#timeRate'), '1 day in 10 min')
      await page.fill('#sensitivity', '105')
      assert.equal(await page.textContent('#percent'), '105%')
      await page.fill('#timeSpeed', '0')
      assert.equal(await page.textContent('#timeRate'), 'Frozen')
      await page.selectOption('#lighting', 'day')
      await page.fill('#cloudSpeed', '0')
      assert.equal(await page.textContent('#cloudRate'), '0×')
      await page.selectOption('#wind', 'gusty')
      await page.selectOption('#unit', 'mi')
      await press('resume')
      await press('audio')
      await press('start')
      await page.waitForFunction(() => Number(document.querySelector('#speed')!.textContent) > 5)
      assert.equal(await page.textContent('#units'), 'MPH')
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
      assert.equal(await page.inputValue('#weather'), 'blizzard')
      await page.selectOption('#weather', 'thunder')
      assert.equal(await page.inputValue('#wind'), 'gusty')
      assert.equal(await page.inputValue('#lighting'), 'day')
      assert.equal(await page.textContent('#localTime'), '12:00')
      await page.fill('#timeSpeed', '8')
      await page.selectOption('#lighting', 'alpine')
      assert.equal(await page.textContent('#timeRate'), '1 day in 30 sec')
      await page.fill('#cloudSpeed', '160')
      await page.selectOption('#wind', 'left')
      await page.selectOption('#rider', 'snowboarder')
      const value = await page.textContent('#meters')
      await page.waitForTimeout(220)
      assert.equal(await page.textContent('#meters'), value)
      await press('resume')
      await page.waitForFunction(
        (previous) => Number(document.querySelector('#meters')!.textContent) > Number(previous),
        value,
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
      assert.equal(await page.inputValue('#rider'), 'snowboarder')
      assert.equal(await page.inputValue('#weather'), 'thunder')
      assert.equal(await page.inputValue('#sensitivity'), '105')
      assert.equal(await page.inputValue('#wind'), 'left')
      await page.selectOption('#rider', 'snowmobile')
      assert.equal(await page.inputValue('#lighting'), 'alpine')
      assert.equal(await page.inputValue('#cloudSpeed'), '160')
      assert.equal(await page.textContent('#cloudRate'), '1.6×')
      assert.equal(await page.inputValue('#timeSpeed'), '8')
      const time = await page.textContent('#localTime')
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
      assert.equal(new URL(page.url()).searchParams.get('level'), 'park')
      await page.click('[data-ride="snowboarder"]')
      assert.equal(new URL(page.url()).searchParams.get('level'), 'park')
      assert.equal(await page.getAttribute('body', 'data-vehicle'), 'snowboarder')
      await press('start')
      // A short hop on the flat permits a shifty. A full rotation
      // needs an actual takeoff and room to extend before touchdown.
      if (mobile) {
        const button = await page.locator('#jump').boundingBox()
        assert.ok(button)
        const x = button.x + button.width / 2
        const y = button.y + button.height / 2
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x - 42, y)
        await page.mouse.up()
      } else {
        await page.keyboard.press('j')
        await page.keyboard.press('q')
      }
      await page.waitForFunction(
        () =>
          document.querySelector('#airLabel')!.textContent === 'Shifty' &&
          document.querySelector<HTMLElement>('#jump')!.dataset.airborne === 'false',
      )
      if (mobile) {
        await page.mouse.move(210, 180)
        await page.mouse.down()
      }
      await page.keyboard.down('ArrowUp')
      await page.waitForFunction(
        () => document.querySelector<HTMLElement>('#jump')!.dataset.airborne === 'true',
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
      assert.equal(await page.locator('#levels button').count(), 6)
      await page.click('[data-level=glacier]')
      await page.waitForSelector('body[data-vehicle=snowmobile][data-state=ready]')
      assert.equal(await page.textContent('#levelName'), 'Glacier Run')
      await page.click('[data-level=park]')
      await page.waitForSelector('body[data-vehicle=snowboarder][data-state=ready]')
      await page.click('header a')
      await press('collection')
      await page.click('#grid [data-course=sea]')
      await page.click('[data-mode=free]')
      await press('play')
      await page.waitForSelector('#water[data-renderer]')
      await page.waitForSelector('body[data-state=ready]', { state: 'attached' })
      assert.ok(page.url().includes('/wildline/?level=sea'))
      await press('camera')
      assert.equal(await page.textContent('#camera span'), 'Deck')
      await press('camera')
      assert.equal(await page.textContent('#camera span'), 'Orbit')
      await press('strike')
      await press('settings')
      assert.equal(await page.getAttribute('body', 'data-vehicle'), boat)
      await page.fill('#helm-sensitivity', '115')
      assert.equal(await page.textContent('#helm-rate'), '115%')
      await page.click('[data-weather=clear]')
      assert.equal(await page.inputValue('#rain'), '0')
      assert.equal(await page.inputValue('#cycle'), '0')
      await page.fill('#light', '1080')
      assert.equal(await page.textContent('label:has(#light) output'), '18:00')
      await page.fill('#cycle', '8')
      await page.waitForFunction(
        () => document.querySelector<HTMLInputElement>('#light')!.valueAsNumber > 1080,
      )
      await page.fill('#cycle', '0')
      await page.fill('#swell', '135')
      await press('resume')
      await press('camera')
      assert.equal(await cameraMode(), 'Isometric')
      await press('camera')
      assert.equal(await cameraMode(), 'Chase')
      await page.keyboard.press('Space')
      assert.equal(await page.inputValue('#power input'), '0')
      await page.keyboard.down('ArrowDown')
      await page.waitForFunction(
        () => document.querySelector<HTMLInputElement>('#power input')!.valueAsNumber < -10,
      )
      await page.keyboard.up('ArrowDown')
      await page.keyboard.down('ArrowRight')
      await page.waitForFunction(() =>
        document.querySelector('#hint')!.textContent!.startsWith('Starboard'),
      )
      await page.keyboard.up('ArrowRight')
      await press('pause')
      assert.equal(await page.textContent('dialog h2'), 'Paused')
      await press('reset')
      assert.equal(await page.inputValue('#power input'), '29')
      await press('settings')
      await press('other')
      await page.waitForURL('**/wildline/?level=wave&mode=free')
      await page.waitForSelector('body[data-state=ready]', { state: 'attached' })
      assert.equal(await page.getAttribute('body', 'data-vehicle'), boat)
      assert.equal(await page.inputValue('#helm-sensitivity'), '115')
      assert.equal(await page.textContent('#other'), 'North Sound')
      assert.equal(await page.inputValue('#swell'), '142')
      assert.equal(await page.inputValue('#rain'), '64')
      assert.equal(await page.getAttribute('[data-weather=storm]', 'aria-pressed'), 'true')
      await page.keyboard.down('ArrowLeft')
      await page.waitForFunction(() =>
        document.querySelector('#hint')!.textContent!.startsWith('Port'),
      )
      await page.keyboard.up('ArrowLeft')
      await page.waitForFunction(
        () => parseInt(document.querySelector('#distance')!.textContent!) >= 5,
      )
      await press('pause')
      await press('reset')
      await page.waitForFunction(() =>
        /^\d m drop$/.test(document.querySelector('#distance')!.textContent!),
      )
      assert.equal(await page.textContent('#camera span'), 'Chase')
      assert.equal(await page.textContent('header small'), '0 clear · 0 hits')
      await page.waitForFunction(
        () => document.querySelector('#heading')!.textContent === 'Buoy impact',
      )
      assert.equal(await page.textContent('header small'), '0 clear · 1 hit')
      await page.goto(url + '?home=extras')
      await page.click('#grid [data-course=rally]')
      await page.click('[data-mode=free]')
      await press('play')
      await page.waitForURL('**/wildline/?level=rally&mode=free')
      await page.waitForSelector('body[data-state=ready]', { state: 'attached' })
      assert.equal(await page.getAttribute('body', 'data-vehicle'), car)
      assert.ok(await page.getAttribute('#race', 'data-renderer'))
      await press('start')
      if (!mobile) await page.keyboard.down('ArrowUp')
      await page.waitForFunction(() => Number(document.querySelector('#speed')!.textContent) > 25)
      if (mobile) {
        const { height } = page.viewportSize()!
        await page.mouse.move(135, height * 0.42)
        await page.mouse.down()
        await page.mouse.move(164, height * 0.67, { steps: 4 })
        await page.waitForFunction(() => {
          const turn = document.querySelector<HTMLElement>('#steer i')!.style.transform
          const brake = document
            .querySelector<HTMLElement>('#brake')!
            .style.getPropertyValue('--pressure')
          return /^translateX\([1-9]/.test(turn) && parseFloat(brake) > 80
        })
        await page.mouse.up()
        await page.waitForFunction(
          () =>
            document.querySelector<HTMLElement>('#steer i')!.style.transform === 'translateX(0px)',
        )
      } else await page.keyboard.up('ArrowUp')
      await press('camera')
      assert.equal(await cameraMode(), 'Hood')
      await press('camera')
      assert.equal(await cameraMode(), 'Isometric')
      await press('camera')
      assert.equal(await cameraMode(), 'Chase')
      await press('pause')
      const frozen = await page.textContent('#time')
      if (mobile) await page.tap('dialog [data-control=swipes]')
      await page.locator('#rally-sensitivity').focus()
      await page.keyboard.press('ArrowRight')
      assert.equal(await page.textContent('#response'), '105%')
      assert.equal(await page.textContent('#time'), frozen)
      await press('recover')
      await page.waitForFunction(() =>
        document.querySelector('#message')!.textContent!.includes('+4 s'),
      )
      await press('pause')
      await press('restart')
      await page.waitForFunction(() =>
        document.querySelector('#time')!.textContent!.startsWith('0:00'),
      )
      await page.goto(url + '?home=plunge&mode=downhill')
      await page.waitForSelector('#scene img[src*="/plunge."]')
      assert.equal(await page.textContent('#play strong'), 'Fall line')
      await press('machine')
      assert.equal(await page.inputValue('#picker'), car)
      await press('close')
      assert.equal(await page.getAttribute('#hero', 'data-course'), 'plunge')
      await press('play')
      await page.waitForURL('**/wildline/?level=plunge&event=sprint&mode=downhill')
      await page.waitForSelector('#wl-go')
      assert.match((await page.getAttribute('.wl-options a', 'href'))!, /home=plunge&mode=downhill/)
      await press('wl-go')
      assert.equal(await page.getAttribute('body', 'data-vehicle'), car)
      await page.keyboard.down('w')
      await page.waitForFunction(
        () => parseInt(document.querySelector('#pace b')!.textContent!) > 15,
      )
      await page.keyboard.up('w')
      await press('pause')
      for (const [course, vehicle, gates] of [
        ['timber', car, 40],
        ['strait', boat, 25],
      ] as const) {
        await page.goto(url + '?home=' + course)
        await page.waitForSelector('#scene img[src*="/' + course + '."]')
        assert.match(await page.innerText('#play strong'), /Grand Prix/i)
        await press('machine')
        assert.equal(await page.inputValue('#picker'), vehicle)
        await press('close')
        assert.equal(await page.getAttribute('#hero', 'data-course'), course)
        await press('play')
        await page.waitForURL('**/wildline/?level=' + course + '&event=race')
        await press('wl-go')
        assert.equal(await page.getAttribute('body', 'data-vehicle'), vehicle)
        await page.keyboard.down('w')
        await page.waitForFunction(
          (n) => document.querySelector('#wl-hud b')?.textContent?.includes('1/' + n + ' gates'),
          gates,
        )
        await page.keyboard.up('w')
        assert.match(await page.innerText('#wl-hud b'), /P[1-4]\/4/)
        await press('pause')
        await press(course === 'timber' ? 'restart' : 'reset')
        await page.waitForFunction(
          (n) => document.querySelector('#wl-hud b')?.textContent?.includes('0/' + n + ' gates'),
          gates,
        )
      }
      await page.goto(url + '?home=rally&tab=cup')
      await page.waitForSelector('[data-round]')
      assert.equal(await page.textContent('#panel-name'), 'Wildline Cup')
      assert.equal(await page.locator('[data-round]').count(), 6)
      await page.click('[data-round="1"]')
      await page.waitForSelector('#wl-go')
      await page.click('.wl-options a[href*="tab=cup"]')
      await page.waitForSelector('[data-round]')
      assert.equal(await page.textContent('#panel-name'), 'Wildline Cup')
      await press('collection')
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
      assert.ok(header && timer && timer.y > header.y + header.height, 'Timer overlaps course name')
      await press('again')
      await page.waitForSelector('#wl-hud')
      for (const [level, event, ride] of [
        ['park', 'slopestyle', 'snowboarder'],
        ['glacier', 'race', 'snowmobile'],
        ['sea', 'pots', ''],
      ]) {
        if (level === 'glacier') {
          await page.goto(url + '?home=pass&tab=events')
          await page.click('[data-event=race][data-preview=glacier]')
          await page.waitForURL('**/wildline/?level=glacier&event=race&mode=races')
        } else if (level === 'park') {
          await page.goto(url + '?home=park')
          await press('play')
          await page.waitForURL('**/wildline/?level=park&event=slopestyle')
        } else await page.goto(url + '?level=' + level + '&event=' + event)
        await press('wl-go')
        if (ride) assert.equal(await page.inputValue('#rider'), ride)
        if (mobile && level !== 'glacier') {
          const { width, height } = page.viewportSize()!
          assert.equal(await page.getAttribute('body', 'data-controls'), 'swipes')
          await page.mouse.move(width * 0.4, height * 0.62)
          await page.mouse.down()
          await page.mouse.move(width * 0.41, height * 0.35, { steps: 4 })
          await page.mouse.up()
          assert.equal(await page.getAttribute('#swipe-cue', 'data-gesture'), 'up')
          if (level === 'park') {
            await page.waitForFunction(
              () => document.querySelector('#status')!.textContent === 'Tuck',
            )
            assert.ok(!(await page.isVisible('#stick')))
          } else assert.equal(await page.inputValue('#power input'), '65')
        }
        if (level === 'glacier') {
          if (!mobile) await page.keyboard.down('w')
          await page.waitForFunction(
            () => Number(document.querySelector('#speed')?.textContent) > 10,
          )
          if (!mobile) await page.keyboard.up('w')
          assert.match(await page.innerText('#wl-hud b'), /P[1-4]\/4/)
        }
        if (level === 'sea') {
          assert.equal(await page.getAttribute('body', 'data-vehicle'), 'kestrel')
          assert.equal(await page.evaluate(() => localStorage.getItem('wildline.boat')), boat)
          await page.waitForSelector('#winch')
          assert.ok(await page.isDisabled('#winch'))
          assert.match(await page.innerText('#wl-hud b'), /0\/8 pots/)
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
        assert.ok(await canvas.evaluate((c) => (c as HTMLCanvasElement).width <= innerWidth * 1.25))
        await page.setViewportSize({ width: 402, height: 780 })
        await page.evaluate(() => localStorage.setItem('wildline.artStyle', 'painterly'))
        await mark(false)
        await page.goto(url + '?level=pass&event=slalom')
        await page.waitForSelector('#wl-go')
        assert.equal(await canvas.getAttribute('data-renderer'), 'WebGL2')
        assert.ok(await canvas.evaluate((c) => (c as HTMLCanvasElement).width <= innerWidth))
        await page.waitForFunction(() => !sessionStorage.getItem('wildline.loading'))
        await mark(true)
        await page.reload()
        await page.waitForSelector('#wl-retry')
        assert.equal(await canvas.count(), 0)
        await page.getByRole('link', { name: 'Retry' }).tap()
        await page.waitForSelector('#wl-go')
        assert.equal(await canvas.getAttribute('data-renderer'), 'WebGL2')
        assert.equal(await canvas.getAttribute('data-style'), 'original')
        await page.goto(url + '?home=pass')
        await page.waitForSelector('#scene img[src$="/painterly/pass-tall.webp"]')
        assert.equal(await selectedStyle(), 'painterly')
        await page.tap('#style-list [data-style=pixel]')
        await page.waitForSelector('#scene img[src$="/pixel/pass-tall.webp"]')
        await page.reload()
        assert.equal(await selectedStyle(), 'pixel')
        await press('play')
        await page.waitForSelector('#wl-go')
        assert.equal(await canvas.getAttribute('data-style'), 'pixel')
        await page.goto(url + '?home=pass&style=miniature')
        await page.waitForSelector('#scene img[src$="/miniature/pass-tall.webp"]')
        await press('play')
        await page.waitForSelector('#wl-go')
        assert.equal(await canvas.getAttribute('data-style'), 'miniature')
        assert.equal(await page.evaluate(() => localStorage.getItem('wildline.artStyle')), 'pixel')
        await press('wl-go')
        await page.waitForFunction(() => Number(document.querySelector('#meters')?.textContent) > 5)
      }
      for (const [level, lighting] of [
        ['aurora', 'night'],
        ['cinder', 'sunset'],
        ['cloudbreak', 'day'],
      ]) {
        await page.goto(url + '?home=' + level + '&mode=downhill&style=original')
        await page.waitForSelector('#scene img[data-course=' + level + ']')
        await press('play')
        await page.waitForSelector('#wl-go')
        assert.equal(await page.inputValue('#lighting'), lighting)
        await press('wl-go')
        await page.waitForFunction(() => Number(document.querySelector('#meters')?.textContent) > 4)
        await press('trail-guide')
        await page.waitForSelector('body[data-state=paused] #trail-sheet[open]')
        assert.equal(await page.locator('#trail-sheet li').count(), 5)
        const stopped = Number(await page.textContent('#meters'))
        await page.click('#trail-sheet .primary')
        await page.waitForFunction(
          (d) => Number(document.querySelector('#meters')?.textContent) > d + 2,
          stopped,
        )
      }
      await page.goto(url + '?home=aurora&style=original')
      await press('plan-trail')
      assert.equal(await page.locator('#route-list button').count(), 5)
      await page.click('#route-list button:first-child')
      await page.waitForSelector('body[data-state=ready]')
      assert.match((await page.textContent('#start')) ?? '', /Hearthside/)
      await press('start')
      await page.waitForSelector('body[data-state=running] #trail-guide')
      assert.match((await page.textContent('#trail-guide span')) ?? '', /Hearthside/)
      await press('trail-guide')
      await page.click('#trail-sheet li:nth-child(3) button')
      await page.click('#trail-sheet .primary')
      await page.waitForSelector('body[data-state=running] #trail-guide')
      assert.match((await page.textContent('#trail-guide span')) ?? '', /North Star/)
      await page.goto(url + '?home=surf&style=original')
      await page.waitForSelector('#scene img[data-course=surf]')
      assert.equal(await page.textContent('#play strong'), 'Ride the reef')
      await press('machine')
      await page.waitForSelector('#turntable[data-model=surfer]')
      await press('close')
      await press('play')
      await page.waitForSelector('body[data-event=surf]')
      if (mobile) await page.tap('#wl-card [data-control=swipes]')
      await press('wl-go')
      if (mobile) {
        await page.mouse.move(181, 402)
        await page.mouse.down()
        await page.mouse.move(182, 316)
        await page.mouse.up()
        assert.equal(await page.getAttribute('#swipe-cue', 'data-gesture'), 'up')
      } else await page.keyboard.down('w')
      await page.waitForFunction(() => Number(document.querySelector('#meters')?.textContent) > 4)
      if (mobile) await press('jump')
      else await page.keyboard.press('j')
      await page.waitForSelector('#jump[data-airborne=true]')
      await page.waitForSelector('#jump[data-airborne=false]')
      if (!mobile) await page.keyboard.up('w')
      await press('camera')
      assert.equal(await page.getAttribute('#camera', 'data-view'), 'Isometric')
      await press('hold')
      await press('reset')
      await page.waitForFunction(() => Number(document.querySelector('#meters')?.textContent) < 4)
      await press('hold')
      await press('resume')
      for (const [course, event] of [
        ['pass', 'avalanche'],
        ['plunge', 'rockslide'],
      ]) {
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
        await press(course === 'pass' ? 'hold' : 'pause')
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
