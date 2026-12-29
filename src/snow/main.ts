import { rideHost } from '../shared/rideHost.ts'
import { forecastPreview } from '../shared/launch.ts'
import { changeMountain } from '../game/rideSetup.ts'
import { bindForecastPreview } from './forecastPreview.ts'
import { guide } from './trailMap.ts'
import { courses, snowCourse, snowLevels } from './levels.ts'
import { Judge } from './judging.ts'
import { center, height } from './terrain.ts'
import { GateRun, setGates, gates } from './race.ts'
import { selectLevel } from './park.ts'
import type { GameInput } from './types.ts'
import { bindCamera } from '../game/camera.ts'
import { session } from '../game/session.ts'
import { preview, homeLink, query } from '../game/links.ts'
import markup from './menu.html?raw'
import { bindArtStyle, bindSettings, pauseMenu } from './settings.ts'
import { createHud } from './hud.ts'
import { el } from '../shared/dom.ts'
import { bindRide } from '../game/rideInputs.ts'
import './style.css'
import { advanceHour, startHours } from './atmosphere/day.ts'
import { createWorld } from './world.ts'
import { clamp } from '../shared/math.ts'
import { SnowAudio } from './audio.ts'

document.body.innerHTML = markup

const levelParam = query.get('level')
const level = snowCourse(levelParam) ? levelParam : 'pass'
const game = session(level, (active) => {
  if (state === 'paused') world.frame(0, true, input, active ? 'uphill' : undefined)
})
if (game.event) el('header').append(el('#wl-hud'))
const forced = level === 'glacier' ? 'snowmobile' : game.event?.ride
selectLevel(level, game.event?.id === 'pipe', !!game.escape)
setGates(game.event)
let race = new GateRun()
let judge = new Judge()
type GameState = 'finished' | 'loading' | 'ready' | 'running' | 'paused'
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
  weather: 'flurry',
  wind: 'variable',
  lighting: 'golden',
  hour: startHours.golden,
  cloudSpeed: 1,
  timeSpeed: 0,
}
const preferences = bindSettings(input, forced)
const forecast = forecastPreview ? bindForecastPreview(input, canvas) : null
if (preview) {
  input.timeSpeed = 0
  if (!forced)
    addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.source !== parent || e.data?.type !== 'wildline-orbit')
        return
      const ride = e.data.rider
      if (ride === 'skier' || ride === 'snowboarder' || ride === 'snowmobile') input.rider = ride
    })
}
const hud = createHud()
const map = guide(
  () => change('paused'),
  () => {
    if (state === 'paused') start()
  },
)
const sound = rideHost?.sound ?? new SnowAudio()
let menuAngle: number | undefined
let dirty = false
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
if (level === 'glacier') {
  el('#rides').style.display = 'none'
  el('#start').firstChild!.textContent = 'Ride out '
  el('#trickHint .touch').textContent = 'Hold then swipe ↑ to jump'
  el('#trickHint .keys').textContent = 'Hold and release J to jump'
} else {
  el('#intro .swipe-only').textContent = 'Swipe to carve · Hook ↓ to slash · Tap for downhill'
  for (const hint of document.querySelectorAll('.help.keys'))
    hint.insertAdjacentHTML('beforeend', '<i></i> <kbd>X</kbd> Downhill')
}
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
  document.title = 'WILDLINE · ' + el('#levelName').textContent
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
  state = document.body.dataset.state = next
  if (next !== 'running') sound.pause()
  ride.reset()
  el('#status').style.display = 'none'
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}
function start() {
  change('running')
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
function begin() {
  race = new GateRun()
  judge = new Judge()
  input.weather = el<HTMLSelectElement>('#weather').value as GameInput['weather']
  input.hour = startHours[input.lighting]
  world.reset(input.level)
  dialog.close()
  start()
}
function restart() {
  if (game.restart) return game.restart()
  input.hour = startHours[input.lighting]
  world.reset(input.level)
  dialog.close()
  if (rideHost) start()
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
const ride = bindRide(input, game.touch, preferences, () => state, start, restart, settings)
function animate(t: number) {
  // Keep the summit alive at low cost. An edit or drop bypasses the idle cap.
  const summit = state === 'ready' ? rideHost : undefined
  if (
    state === 'ready' &&
    !dirty &&
    !forecast?.changed &&
    t - last < (summit ? 80 : forecast ? 48 : 31)
  ) {
    requestAnimationFrame(animate)
    return
  }
  const dt = clamp((t - last) / 1000, 0, 0.075)
  last = t
  if (state === 'finished' || state === 'paused' || (dialog.open && state === 'ready')) {
    requestAnimationFrame(animate)
    return
  }
  if (summit) {
    if (summit.visible && !document.hidden) {
      world.frame(dt, false, input, menuAngle)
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
  if (forecast) {
    if (!document.hidden) {
      if (world.conditions.mode !== input.weather) world.conditions.reset()
      world.frame(dt, false, input, forecast.angle)
      forecast.afterDraw()
    }
    requestAnimationFrame(animate)
    return
  }
  if (!dialog.open && !document.hidden) input.hour = advanceHour(input.hour, dt, input.timeSpeed)
  if (game.run?.event.kind === 'survival' && game.run.checkpoint >= 3) input.weather = 'blizzard'
  const s = world.frame(dt, state === 'running', input)
  // A jump released just before the lip is already committed. Let the
  // player queue a trick during that short wait, without applying brakes.
  game.touch.tricks = level !== 'glacier' && (s.air.pop > 0 || (!s.ground && s.air.jumping))
  hud(s, input, preferences.metric)
  if (state === 'running') map(s.x, s.d)
  if (state === 'running' && game.update) {
    const points = judge.sample(s, dt, !!game.event?.ride && game.event.kind === 'score')
    const event = gates.length ? race.update(s.x, s.d, game.run.elapsed + dt) : undefined
    if (event && level === 'glacier')
      event.detail = 'P' + world.competition.place + '/4 · ' + event.detail
    const result = game.update(dt, {
      distance: s.d,
      offset: game.escape ? s.x - center(s.d) : undefined,
      clearance: game.escape ? s.y - height(s.x, s.d) : undefined,
      speed: s.v,
      impact: s.hit > 0 || s.fallen,
      ...points,
      ...event,
    })
    const strike = game.run.escape?.strike
    if (strike && !result) s.hitIce(strike)
    if (result) {
      if (result.best) world.competition.save()
      change('finished')
    }
  }
  if (state === 'running' && !preview) sound.update(s, world.conditions, game.run?.escape?.pressure)
  requestAnimationFrame(animate)
}
el('#load').textContent = 'Loading ' + el('#levelName').textContent + '…'
world = await createWorld(
  canvas,
  input.level,
  gates.length ? game.key : undefined,
  !!game.event,
  ride.sampleDrive,
  game.escape,
  sound.hit,
)
bindArtStyle(
  dialog,
  () => world.style,
  (style) => world.changeStyle(style, input),
  (style) => {
    updateHomeLinks()
    rideHost?.styleChanged(style, query.toString())
  },
)
await world.prepare(input)
change('ready')
dirty = true
animate((last = performance.now()))
dirty = false
game.ready(begin)

if (rideHost) {
  // Keep the simulation at the start until the menu passes control to it.
  // A return to the same mountain can reuse all the geometry and shaders.
  document.body.dataset.mounted = document.body.dataset.summit = ''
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
  }
  requestAnimationFrame(() =>
    home.ready({
      preview(search, camera, angle) {
        configure(search)
        cameras.set(camera)
        menuAngle = angle === undefined ? undefined : (angle * Math.PI) / 180
      },
      ride(search) {
        configure(search)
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
        map.reset()
        world.reset(input.level)
        return query.toString()
      },
    }),
  )
}
