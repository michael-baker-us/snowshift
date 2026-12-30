import { scoreboard } from './prism/score.ts'
import { guardPreparation, ios } from '../game/launch.ts'
import { rideHost } from '../game/rideHost.ts'
import { changeMountain } from '../game/rideSetup.ts'
import { guide } from './ui/trailMap.ts'
import { courses, snowCourse, snowLevels } from './terrain/levels.ts'
import { selectLevel } from './terrain/park.ts'
import type { GameInput } from './types.ts'
import { bindCamera } from './ui/camera.ts'
import { TouchControls } from './input/touch.ts'
import { bindPhotoMode } from './ui/photo.ts'
import { preview, homeLink, query } from '../game/links.ts'
import markup from './ui/menu.html?raw'
import { bindArtStyle, bindSettings, pauseMenu } from './ui/settings.ts'
import { createHud } from './ui/hud.ts'
import { bindLiveSettings } from './ui/liveSettings.ts'
import { el } from '../shared/dom.ts'
import { bindRide } from './input/rideInputs.ts'
import './ui/style.css'
import { advanceHour, startHours } from './atmosphere/day.ts'
import { defaultForecast } from './atmosphere/climate.ts'
import { createWorld } from './world.ts'
import { maxFrameTime } from './physics/physicsClock.ts'
import { clamp } from '../shared/math.ts'
import { SnowAudio } from './audio/audio.ts'

document.body.innerHTML = markup

const levelParam = query.get('level')
const level = snowCourse(levelParam) ? levelParam : 'pass'
const touch = new TouchControls()
selectLevel(level)
type GameState = 'loading' | 'ready' | 'running' | 'paused'
const canvas = el<HTMLCanvasElement>('#game')
const dialog = el<HTMLDialogElement>('dialog')
const cameras = bindCamera()
const openPause = pauseMenu(dialog)
const input: GameInput = {
  get isometric() {
    return cameras.current === 'Isometric'
  },
  turn: 0,
  tuck: 0,
  throttle: 0,
  brake: 0,
  zoom: 1,
  jump: false,
  jumpHeld: false,
  trick: null,
  level,
  rider: 'snowmobile',
  ...defaultForecast,
  wind: 'variable',
  hour: startHours[defaultForecast.lighting],
  cloudSpeed: 1,
  timeSpeed: 0,
}
const preferences = bindSettings(input)
if (preview) input.timeSpeed = 0
const syncLiveSettings = bindLiveSettings(input)
const hud = createHud(syncLiveSettings)
const map = guide(
  () => change('paused'),
  () => {
    if (state === 'paused') start()
  },
)
const race =
  (level === 'prism' || level === 'crown') && !preview
    ? scoreboard(restart, level === 'crown')
    : undefined
if (race) {
  race.reset()
  el('#start').firstChild!.textContent = 'Race '
}
const sound = rideHost?.sound ?? new SnowAudio()
let menuAngle: number | undefined
let dirty = false
let interactiveUntil = 0
let world: Awaited<ReturnType<typeof createWorld>>,
  state: GameState = 'loading',
  last: number
for (const id of snowLevels) {
  const button = document.createElement('button')
  button.dataset.level = id
  button.textContent = courses[id].name
  el('#levels').append(button)
}
const levels = document.querySelectorAll<HTMLButtonElement>('[data-level]')
el('#intro .swipe-only').textContent = 'Swipe to carve · Hook ↓ to slash · Tap for downhill'
for (const hint of document.querySelectorAll('.help.keys'))
  hint.insertAdjacentHTML('beforeend', '<i></i> <kbd>X</kbd> Downhill')
function updateHomeLinks() {
  el<HTMLAnchorElement>('header a').href = el<HTMLAnchorElement>('#wl-links a').href = homeLink(
    input.level,
  )
}
for (const id of ['#rider', '#weather', '#lighting'])
  el(id).addEventListener('change', updateHomeLinks)
function chooseLevel(level: string | null) {
  input.level = snowCourse(level) ? level : 'pass'
  for (const button of levels) {
    const active = button.dataset.level === input.level
    button.setAttribute('aria-pressed', String(active))
    if (active) el('#levelName').textContent = button.textContent
  }
  updateHomeLinks()
  document.title = 'Snowshift · ' + el('#levelName').textContent
  if (world) {
    preferences.updateMountain()
    restart()
  }
}
chooseLevel(levelParam)
for (const button of levels)
  button.onclick = () => {
    const level = button.dataset.level!
    if (state !== 'ready' || !snowCourse(level)) return
    if (level !== input.level) {
      query.set('level', level)
      const guided = query.has('trail')
      query.delete('trail')
      changeMountain(query, input.level)
      // Only Pass and Park share their sky and asset set.
      const shared = (id: string) => id === 'pass' || id === 'park'
      if (guided || !shared(level) || !shared(input.level)) {
        location.assign('?' + query + location.hash)
        return
      }
      history.replaceState(null, '', '?' + query + location.hash)
      chooseLevel(level)
    }
    button.blur()
  }
function change(next: GameState) {
  if (state === 'running' && next !== 'running') liveStyle.cancel()
  state = document.body.dataset.state = next
  if (next !== 'running') sound.pause()
  ride.reset()
  if (document.activeElement instanceof HTMLElement && !document.activeElement.closest('dialog'))
    document.activeElement.blur()
}
function start() {
  change('running')
  syncLiveSettings()
  if (!preview) {
    sound.start()
    showSound()
  }
  last = performance.now()
}
function settings() {
  if (state === 'running') change('paused')
  openPause(state === 'paused', courses[input.level].name)
}
function restart() {
  liveStyle.cancel()
  input.hour = startHours[input.lighting]
  world.reset(input.level)
  dialog.close()
  race?.reset()
  if (rideHost || race) start()
  else change('ready')
}
dialog.onclose = () => {
  if (state === 'paused') start()
}
el('#resume').onclick = el('#close').onclick = () => dialog.close()
el('#again').onclick = el('#reset').onclick = restart
el('#start').onclick = start
el('#options').onclick = el('#hold').onclick = settings
function showSound() {
  const on = sound.enabled
  el('#audio')
    .querySelector('use')!
    .setAttribute('href', on ? '#sound' : '#mute')
  el('#audio').setAttribute('aria-label', on ? 'Mute sound' : 'Enable sound')
}
showSound()
el('#audio').onclick = () => {
  sound.toggle(state === 'running')
  showSound()
  el('#audio').blur()
}
const ride = bindRide(input, touch, preferences, () => state, start, restart, settings)
document.addEventListener('visibilitychange', () => {
  last = performance.now()
  if (state !== 'running' || preview) return
  if (document.hidden) {
    ride.reset()
    sound.pause()
  } else sound.start()
})
let lastHeartbeat = 0
function animate(t: number) {
  // On ProMotion displays leave the spare refresh interval for input and
  // asset preparation. The simulation still uses its fixed 120 Hz steps.
  if ((ios && state === 'running' && t - last < 13) || (state !== 'paused' && !world.canDraw())) {
    requestAnimationFrame(animate)
    return
  }
  if (rideHost && t - lastHeartbeat > 500) {
    lastHeartbeat = t
    rideHost.heartbeat()
  }
  // Keep the summit alive at low cost. An edit or drop bypasses the idle cap.
  const summit = state === 'ready' ? rideHost : undefined
  if (state === 'ready' && !dirty && t >= interactiveUntil && t - last < (summit ? 80 : 31)) {
    requestAnimationFrame(animate)
    return
  }
  const elapsed = clamp((t - last) / 1000, 0, 0.25)
  const dt = Math.min(elapsed, maxFrameTime)
  last = t
  if (document.hidden || state === 'paused' || (dialog.open && state === 'ready')) {
    requestAnimationFrame(animate)
    return
  }
  if (summit) {
    if (summit.visible) {
      world.menuFrame(dt, menuAngle)
      if (dirty) {
        const { dataset } = world.canvas
        dataset.rider = input.rider
        dataset.weather = input.weather
        dataset.lighting = input.lighting
        dirty = false
      }
    }
    requestAnimationFrame(animate)
    return
  }
  if (state === 'running') input.hour = advanceHour(input.hour, dt, input.timeSpeed)
  const s = world.frame(elapsed, state === 'running')
  // A jump released just before the lip is already committed. Let the
  // player queue a trick during that short wait, without applying brakes.
  touch.grinding = !!s.grind
  touch.tricks = s.air.pop > 0 || (!s.ground && s.air.jumping)
  hud(s, input, preferences.metric)
  if (state === 'running' && race?.update(s)) change('paused')
  if (state === 'running') map(s.x, s.d, !!s.roof)
  if (state === 'running' && !preview) sound.update(s, world.conditions)
  requestAnimationFrame(animate)
}
el('#load').textContent = 'Loading ' + el('#levelName').textContent + '…'
world = await createWorld(canvas, input, ride.sampleDrive, sound.hit)
// Resizing clears the canvas even when the normal render loop is paused.
let lookingBack = false
function redrawPaused() {
  if (state === 'paused' || (state === 'ready' && dialog.open)) {
    world.frame(0, state === 'paused', lookingBack ? 'uphill' : undefined)
  }
}
window.addEventListener('resize', redrawPaused)
bindPhotoMode(dialog, (active) => {
  lookingBack = active
  redrawPaused()
})
const liveStyle = bindArtStyle(
  dialog,
  () => world.style,
  (style) => world.changeStyle(style, state === 'running'),
  (style) => {
    updateHomeLinks()
    rideHost?.styleChanged(style, query.toString())
  },
)
await world.prepare()
change('ready')
dirty = true
if (rideHost) {
  document.body.dataset.mounted = document.body.dataset.summit = ''
  await world.firstFrame()
}
last = performance.now()
requestAnimationFrame(animate)

if (rideHost) {
  // Keep the simulation at the start until the menu passes control to it.
  // A return to the same mountain can reuse all the geometry and shaders.
  const home = rideHost
  for (const a of document.querySelectorAll<HTMLAnchorElement>('header a, #wl-links a'))
    a.onclick = (e) => {
      e.preventDefault()
      home.home()
    }
  function configure(search: string) {
    const next = new URLSearchParams(search)
    for (const key of [...query.keys()]) query.delete(key)
    for (const [key, value] of next) query.set(key, value)
    preferences.updateMountain()
    if (world.conditions.mode !== input.weather) world.conditions.reset()
    dirty = true
    interactiveUntil = performance.now() + 250
  }
  const prepareStyles = world.prepareStyles
  requestAnimationFrame(() =>
    home.ready({
      prepareStyles: prepareStyles && ((signal, progress) =>
        guardPreparation(() => prepareStyles(signal, progress))),
      preview(search, camera, angle) {
        configure(search)
        cameras.set(camera)
        menuAngle = angle === undefined ? undefined : (angle * Math.PI) / 180
      },
      async restyle(style) {
        // The picker owns the saved choice. Only update the controls of
        // this frame when its new view actually takes over.
        if (await world.changeStyle(style, false)) liveStyle.sync()
      },
      ride(search) {
        configure(search)
        race?.reset()
        map.reset()
        delete document.body.dataset.summit
        start()
      },
      stop() {
        // Back during a style rebuild retires this frame. A new preview can
        // start with the last successfully saved style.
        if (dialog.ariaBusy === 'true') return null
        change('ready')
        document.body.dataset.summit = ''
        dialog.close()
        race?.reset()
        map.reset()
        world.reset(input.level)
        return query.toString()
      },
    }),
  )
}
