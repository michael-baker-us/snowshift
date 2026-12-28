import { Judge } from './judging.ts'
import { center, height } from './terrain.ts'
import { GateRun, setGates, gates } from './race.ts'
import { selectLevel } from './park.ts'
import type { Sled } from './physics.ts'
import type { GameInput } from './types.ts'
import type { Stick } from './controls.ts'
import { bindCamera } from '../game/camera.ts'
import { session } from '../game/session.ts'
import { preview, homeLink, query } from '../game/links.ts'
import markup from './menu.html?raw'
import { bindSettings } from './settings.ts'
import { createHud } from './hud.ts'
import { el, onInterrupt } from '../shared/dom.ts'
import './style.css'
import { flick, trickKeys } from './aerial.ts'
import { RideControls, swipeRide } from './controls.ts'
import { advanceHour, startHours } from './atmosphere/day.ts'
import { createWorld } from './world.ts'
import { clamp } from '../shared/math.ts'
import { SnowAudio } from './audio.ts'

document.body.innerHTML = markup

const levelParam = query.get('level')
const level = levelParam === 'park' || levelParam === 'glacier' ? levelParam : 'pass'
const game = session(level)
if (game.event) el('header').append(el('#wl-hud'))
const forced = level === 'glacier' ? 'snowmobile' : game.event?.ride
selectLevel(level, game.event?.id === 'pipe', !!game.escape)
setGates(game.event)
let race = new GateRun()
let judge = new Judge()
type GameState = 'finished' | 'loading' | 'ready' | 'running' | 'paused'
const canvas = el<HTMLCanvasElement>('#game')
const dialog = el<HTMLDialogElement>('dialog')
const cameras = bindCamera([])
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
const sound = new SnowAudio()
const keys = new Set<string>()
const controls = new RideControls()
const stick = el('#stick')
const speedStick = el('#speedStick')
let world: Awaited<ReturnType<typeof createWorld>>,
  state: GameState = 'loading',
  last: number
let jumpTouch: {
  start: number
  id: number
  x: number
  y: number
  inAir: boolean
  sent?: boolean
} | null = null
const levels = document.querySelectorAll<HTMLButtonElement>('[data-level]')
if (level === 'glacier') {
  el('#levelName').textContent = 'Glacier Run'
  for (const id of ['#rides', '#levels']) el(id).style.display = 'none'
  el('#start').firstChild!.textContent = 'Ride out '
}
function updateHomeLinks() {
  el<HTMLAnchorElement>('header a').href = el<HTMLAnchorElement>('#wl-links a').href = homeLink(
    input.level,
  )
}
el('#rider').addEventListener('change', updateHomeLinks)
function chooseLevel(level: string | null) {
  input.level = level === 'glacier' ? 'glacier' : level === 'park' ? 'park' : 'pass'
  for (const button of levels) {
    const active = button.dataset.level === input.level
    button.setAttribute('aria-pressed', String(active))
    if (active) el('#levelName').textContent = button.textContent
  }
  updateHomeLinks()
  document.title = 'WILDLINE · ' + el('#levelName').textContent
  if (world) restart()
}
chooseLevel(levelParam)
for (const course of ['sea', 'wave', 'rally'])
  el('#' + course).onclick = () => {
    const url = new URL(location.href)
    url.searchParams.set('level', course)
    location.assign(url)
  }
for (const button of levels)
  button.onclick = () => {
    if (state !== 'ready') return
    const level = button.dataset.level!
    if (level !== input.level) {
      query.set('level', level)
      history.replaceState(null, '', '?' + query + location.hash)
      chooseLevel(level)
    }
    button.blur()
  }
function change(next: GameState) {
  state = document.body.dataset.state = next
  controls.reset()
  game.touch.reset()
  jumpTouch = null
  input.jumpHeld = false
  input.jump = false
  input.trick = null
  stick.style.display = speedStick.style.display = 'none'
  keys.clear()
  input.turn = input.tuck = input.throttle = 0
  input.brake = 0
  el('#status').style.display = 'none'
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}
function start() {
  change('running')
  last = performance.now()
}
function settings() {
  if (state === 'running') change('paused')
  dialog.querySelector('h2')!.textContent = state === 'paused' ? 'Paused' : 'Ride settings'
  el('#resume').textContent = state === 'paused' ? 'Resume' : 'Done'
  dialog.showModal()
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
  change('ready')
  dialog.close()
}
dialog.onclose = () => {
  if (state === 'paused') start()
}
el('#resume').onclick = el('#close').onclick = () => dialog.close()
el('#again').onclick = el('#reset').onclick = restart
el('#start').onclick = start
el('#options').onclick = el('#hold').onclick = settings
el('#audio').onclick = () => {
  const on = sound.toggle()
  el('#audio')
    .querySelector('use')!
    .setAttribute('href', on ? '#sound' : '#mute')
  el('#audio').setAttribute('aria-label', on ? 'Mute sound' : 'Enable sound')
  el('#audio').blur()
}
window.addEventListener('keydown', (e) => {
  if (!world || dialog.open || e.metaKey || e.altKey || e.ctrlKey) return
  if (e.target instanceof HTMLButtonElement && ['Enter', 'Space'].includes(e.code)) return
  if (e.repeat) return
  keys.add(e.code)
  if (state === 'running') {
    controls.keyDown(e.code)
    if (e.code === 'KeyJ') input.jumpHeld = true
    const trick = trickKeys[e.code]
    if (trick) input.trick = trick
  }
  if (e.code === 'KeyC') el('#camera').click()
  if (e.code === 'KeyM') el('#audio').click()
  if (e.code === 'KeyR') restart()
  if (state === 'ready' && ['Space', 'Enter', 'ArrowUp', 'KeyW'].includes(e.code)) {
    e.preventDefault()
    start()
    // Starting clears the old controls. Keep a held forward key for the drop.
    if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.add(e.code)
  } else if (state === 'running' && ['Escape', 'KeyP'].includes(e.code)) {
    e.preventDefault()
    settings()
  }
})
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyJ' && keys.has(e.code) && state === 'running') {
    input.jumpHeld = false
    input.jump = true
  }
  keys.delete(e.code)
})
onInterrupt(() => {
  if (state === 'running') settings()
})
const jumpButton = el('#jump')
jumpButton.onpointerdown = (e) => {
  if (state !== 'running' || jumpTouch || e.button !== 0) return
  e.preventDefault()
  jumpButton.setPointerCapture(e.pointerId)
  const inAir = jumpButton.dataset.airborne === 'true'
  jumpTouch = { start: performance.now(), id: e.pointerId, x: e.clientX, y: e.clientY, inAir }
  input.jumpHeld = true
}
jumpButton.onpointermove = (e) => {
  if (jumpTouch?.id !== e.pointerId || jumpTouch.sent) return
  const move = flick(e.clientX - jumpTouch.x, e.clientY - jumpTouch.y)
  if (move) {
    input.trick = move
    if (!jumpTouch.inAir) {
      input.jumpHeld = false
      input.jump = true
    }
    jumpTouch.sent = true
  }
}
jumpButton.onpointerup = (e) => {
  if (jumpTouch?.id !== e.pointerId) return
  const move = flick(e.clientX - jumpTouch.x, e.clientY - jumpTouch.y)
  if (!jumpTouch.sent && (move || (jumpTouch.inAir && performance.now() - jumpTouch.start < 180)))
    input.trick = move ?? 'back'
  if (!jumpTouch.inAir && !jumpTouch.sent) input.jump = true
  input.jumpHeld = false
  jumpTouch = null
}
jumpButton.onlostpointercapture = jumpButton.onpointercancel = (e) => {
  if (jumpTouch?.id === e.pointerId) {
    input.jumpHeld = false
    jumpTouch = null
  }
}
jumpButton.oncontextmenu = (e) => e.preventDefault()
jumpButton.onclick = (e) => {
  if (e.detail !== 0 || state !== 'running' || ('pointerType' in e && e.pointerType)) return
  if (jumpButton.dataset.airborne === 'true') input.trick = 'back'
  else input.jump = true
}
function drawStick(el: HTMLElement, point: Stick | null) {
  el.style.display = point ? 'block' : 'none'
  if (!point) return
  const steeringOnly = point === controls.stick && !!controls.speed
  const verticalOnly = point === controls.speed
  const rx = verticalOnly ? 0 : Math.min(64, point.rangeX)
  const ry = steeringOnly ? 0 : Math.min(56, point.rangeY)
  el.style.transform = `translate3d(${point.x}px, ${point.y}px, 0) translate(-50%, -50%)`
  el.classList.toggle('split', steeringOnly || verticalOnly)
  el.style.width = 2 * rx + 38 + 'px'
  el.style.height = 2 * ry + 38 + 'px'
  const radius = Math.max(1, Math.hypot(point.turn, point.drive))
  const x = (point.turn * rx) / radius
  const y = (-point.drive * ry) / radius
  el.style.setProperty('--length', Math.hypot(x, y) + 'px')
  el.style.setProperty('--angle', Math.atan2(y, x) + 'rad')
  el.style.setProperty('--pressure', point.drive < 0 ? '#ff622c' : '#fff')
  const thumb = el.firstElementChild as HTMLElement
  thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`
}
game.touch.onGesture = (cue, tricks) => {
  if (tricks && cue !== 'center') input.trick = cue === 'up' ? 'front' : cue === 'down' ? 'back' : cue
}
canvas.onpointerdown = (e) => {
  if (state !== 'running' || (controls.stick && controls.speed) || e.button !== 0) return
  if (input.jump && level !== 'glacier') game.touch.tricks = true
  if (game.touch.press(e, preferences.sensitivity)) return
  canvas.setPointerCapture(e.pointerId)
  controls.press(e.pointerId, e.clientX, e.clientY, innerWidth, innerHeight, preferences.sensitivity)
  drawStick(stick, controls.stick)
  drawStick(speedStick, controls.speed)
}
canvas.onpointermove = (e) => {
  const point = controls.move(e.pointerId, e.clientX, e.clientY)
  if (point) drawStick(point === controls.stick ? stick : speedStick, point)
}
canvas.onlostpointercapture =
  canvas.onpointerup =
  canvas.onpointercancel =
    (e) => {
      controls.release(e.pointerId, e.type !== 'pointerup')
      drawStick(stick, controls.stick)
      drawStick(speedStick, controls.speed)
    }
canvas.oncontextmenu = (e) => e.preventDefault()

function sampleDrive(s: Sled, dt: number) {
  const speed = Math.hypot(s.v, s.vx)
  const flying = level !== 'glacier' && !s.ground && s.air.jumping
  controls.read(input, keys, preferences.sensitivity, dt, speed)
  if (level !== 'glacier')
    controls.applyTricks(input, flying ? s.air.airtime : 0, dt, keys.has('Space'))
  const swipes = game.touch.swipes
  if (swipes) swipeRide(swipes, input, keys, speed, flying, dt)
}

function animate(t: number) {
  if (state === 'ready' && t - last < 31) {
    requestAnimationFrame(animate)
    return
  }
  const dt = clamp((t - last) / 1000, 0, 0.075)
  last = t
  if (state === 'finished' || state === 'paused' || (dialog.open && state === 'ready')) {
    sound.update(null, true)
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
  sound.update(s, false, world.conditions, state === 'running' ? game.run?.escape?.pressure : 0)
  requestAnimationFrame(animate)
}
el('#load').textContent = 'Loading ' + el('#levelName').textContent + '…'
world = await createWorld(
  canvas,
  input.level,
  gates.length ? game.key : undefined,
  !!game.event,
  sampleDrive,
  game.escape,
)
await world.prepare(input)
animate((last = performance.now()))
change('ready')
game.ready(begin)
