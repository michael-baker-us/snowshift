import type { GameInput } from './types.ts'
import type { Stick } from './controls.ts'
import { session } from '../game/session.ts'
import { preview, link, query } from '../game/links.ts'
import markup from './menu.html?raw'
import { bindSettings } from './settings.ts'
import { createHud } from './hud.ts'
import { el } from '../shared/dom.ts'
import './style.css'
import { flick, trickKeys } from './aerial.ts'
import { RideControls } from './controls.ts'
import { advanceHour, startHours } from './atmosphere/day.ts'
import { createWorld } from './world.ts'
import { clamp } from '../shared/math.ts'
import { SnowAudio } from './audio.ts'

document.body.innerHTML = markup

const game = session(query.get('level') === 'park' ? 'park' : 'pass')
let lastAir = 0,
  carve = 0
type GameState = 'finished' | 'loading' | 'ready' | 'running' | 'paused'
const canvas = el<HTMLCanvasElement>('#game')
const dialog = el<HTMLDialogElement>('dialog')
const input: GameInput = {
  turn: 0,
  tuck: 0,
  throttle: 0,
  brake: 0,
  zoom: 1,
  jump: false,
  jumpHeld: false,
  trick: null,
  level: 'pass',
  rider: 'snowmobile',
  weather: 'flurry',
  wind: 'variable',
  lighting: 'golden',
  hour: startHours.golden,
  cloudSpeed: 1,
  timeSpeed: 0,
}
const preferences = bindSettings(input)
if (preview) input.timeSpeed = 0
const hud = createHud()
const sound = new SnowAudio()
const keys = new Set<string>()
const controls = new RideControls()
const stick = el('#stick')
const speedStick = el('#speedStick')
let world: Awaited<ReturnType<typeof createWorld>>,
  state: GameState = 'loading',
  last: number
let jumpTouch: { id: number; x: number; y: number; inAir: boolean; sent?: boolean } | null = null
const levels = document.querySelectorAll<HTMLButtonElement>('[data-level]')
const levelParam = query.get('level')
function chooseLevel(level: string | null) {
  input.level = level === 'park' ? 'park' : 'pass'
  for (const button of levels) {
    const active = button.dataset.level === input.level
    button.setAttribute('aria-pressed', String(active))
    if (active) el('#levelName').textContent = button.textContent
  }
  el<HTMLAnchorElement>('header a').href = el<HTMLAnchorElement>('#wl-links a').href = link({
    home: input.level,
  })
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
      const url = new URL(location.href)
      url.searchParams.set('level', level)
      history.replaceState(null, '', url)
      chooseLevel(level)
    }
    button.blur()
  }
function change(next: GameState) {
  state = document.body.dataset.state = next
  controls.reset()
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
  lastAir = carve = 0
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
window.addEventListener('blur', () => {
  if (state === 'running') settings()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'running') settings()
})
const jumpButton = el('#jump')
jumpButton.onpointerdown = (e) => {
  if (state !== 'running' || jumpTouch || e.button !== 0) return
  e.preventDefault()
  jumpButton.setPointerCapture(e.pointerId)
  const inAir = jumpButton.dataset.airborne === 'true'
  jumpTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, inAir }
  if (!inAir) input.jumpHeld = true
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
  if (!jumpTouch.sent && (move || jumpTouch.inAir)) input.trick = move ?? 'back'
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
  el.style.transform = `translate3d(${point.x}px, ${point.y}px, 0) translate(-50%, -50%)`
  const radius = 32 / Math.max(1, Math.hypot(point.turn, point.drive))
  const thumb = el.firstElementChild as HTMLElement
  thumb.style.transform = `translate(${point.turn * radius}px, ${-point.drive * radius}px)`
}
canvas.onpointerdown = (e) => {
  if (state !== 'running' || (controls.stick && controls.speed) || e.button !== 0) return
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
      controls.release(e.pointerId)
      drawStick(stick, controls.stick)
      drawStick(speedStick, controls.speed)
    }
canvas.oncontextmenu = (e) => e.preventDefault()

function animate(t: number) {
  const dt = clamp((t - last) / 1000, 0, 0.075)
  last = t
  if (state === 'finished' || state === 'paused' || (dialog.open && state === 'ready')) {
    sound.update(null, true)
    requestAnimationFrame(animate)
    return
  }
  controls.read(input, keys, preferences.sensitivity)
  if (state === 'running') controls.applyTricks(input, world.airtime, dt, keys.has('Space'))
  if (!dialog.open && !document.hidden) input.hour = advanceHour(input.hour, dt, input.timeSpeed)
  if (game.run?.event.kind === 'survival' && game.run.checkpoint >= 3) input.weather = 'blizzard'
  const s = world.frame(dt, state === 'running', input)
  hud(s, input, preferences.metric)
  if (state === 'running' && game.update) {
    carve = s.ground && Math.abs(s.steer) > 0.48 && s.v > 9 ? carve + dt : 0
    const landed = lastAir > 0.32 && s.ground && !['Heavy landing', 'Off balance'].includes(s.air.label)
    const action = landed ? s.air.label || 'Clean landing' : carve > 0.65 ? 'Carve' : undefined
    const bonus = landed ? (s.air.label ? 320 : 115) + Math.round(65 * lastAir) : 85
    if (carve > 0.65) carve = 0
    lastAir = s.air.airtime
    if (game.update(dt, { distance: s.d, speed: s.v, impact: s.hit > 0 || s.fallen, action, bonus }))
      change('finished')
  }
  sound.update(s, false, world.conditions)
  requestAnimationFrame(animate)
}
try {
  world = await createWorld(canvas)
  if (input.level === 'park') world.reset(input.level)
  animate((last = performance.now()))
  change('ready')
  game.ready(begin)
} catch (e) {
  console.error(e)
  el('#load').textContent = 'Unable to load the pass. Check WebGL and reload.'
}
