import type { GameInput } from './types.ts'
import type { Stick } from './controls.ts'
import type { Sled } from './pass.ts'
import './style.css'
import { flick, trickKeys } from './aerial.ts'
import { RideControls } from './controls.ts'
import { advanceHour, clockLabel, rateLabel, startHours } from './day.ts'
import { createWorld } from './world.ts'
import { clamp } from './pass.ts'
import { SnowAudio } from './audio.ts'

type GameState = 'loading' | 'ready' | 'running' | 'paused'
const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E
const canvas = $<HTMLCanvasElement>('game')
const dialog = document.querySelector('dialog')!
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
const rides = document.querySelectorAll<HTMLButtonElement>('[data-ride]')
function bindSetting<K extends 'rider' | 'weather' | 'wind' | 'lighting'>(name: K) {
  const select = $<HTMLSelectElement>(name)
  const key = 'downhill.' + name
  function sync() {
    input[name] = select.value as GameInput[K]
    if (name === 'lighting') input.hour = startHours[input.lighting]
    if (name === 'rider') {
      for (const hint of document.querySelectorAll('.forward')) {
        const keys = hint.parentElement!.querySelector('kbd')
        hint.textContent =
          input.rider === 'snowmobile' ? (keys ? 'Throttle' : 'accelerate') : keys ? 'Tuck' : 'tuck'
      }
      for (const button of rides)
        button.setAttribute('aria-pressed', String(button.dataset.ride === input.rider))
    }
  }
  try {
    const saved = localStorage.getItem(key)
    if (saved && Array.from(select.options).some((option) => option.value === saved))
      select.value = saved
  } catch {
    // Storage can be unavailable in private browsing.
  }
  sync()
  select.onchange = () => {
    sync()
    try {
      localStorage.setItem(key, select.value)
    } catch {
      // The current session still uses the selection.
    }
  }
}
for (const name of ['rider', 'weather', 'wind', 'lighting'] as const) bindSetting(name)
for (const button of rides) {
  button.onclick = () => {
    const select = $<HTMLSelectElement>('rider')
    select.value = button.dataset.ride!
    select.dispatchEvent(new Event('change'))
    button.blur()
  }
}
const sound = new SnowAudio()
const keys = new Set<string>()
const controls = new RideControls()
const stick = $('stick')
const speedStick = $('speedStick')
let sensitivity = 1
let world: Awaited<ReturnType<typeof createWorld>>,
  state: GameState = 'loading',
  last: number,
  metric = true
let jumpTouch: { id: number; x: number; y: number; inAir: boolean; sent?: boolean } | null = null
const levels = document.querySelectorAll<HTMLButtonElement>('[data-level]')
const levelParam = new URLSearchParams(location.search).get('level')
function chooseLevel(level: string | null) {
  input.level = level === 'park' ? 'park' : 'pass'
  for (const button of levels) {
    const active = button.dataset.level === input.level
    button.setAttribute('aria-pressed', String(active))
    if (active) $('levelName').textContent = button.textContent
  }
  document.title = 'Downhill · ' + $('levelName').textContent
  if (world) restart()
}
chooseLevel(levelParam)
$('sea').onclick = () => {
  const url = new URL(location.href)
  url.searchParams.set('level', 'sea')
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
  $('status').style.display = 'none'
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}
function start() {
  change('running')
  last = performance.now()
}
function settings() {
  if (state === 'running') change('paused')
  dialog.querySelector('h2')!.textContent = state === 'paused' ? 'Paused' : 'Ride settings'
  $('resume').textContent = state === 'paused' ? 'Resume' : 'Done'
  dialog.showModal()
}
function restart() {
  input.hour = startHours[input.lighting]
  world.reset(input.level)
  change('ready')
  dialog.close()
}
dialog.onclose = () => {
  if (state === 'paused') start()
}
$('resume').onclick = $('close').onclick = () => dialog.close()
$('again').onclick = $('reset').onclick = restart
$('start').onclick = start
$('options').onclick = $('hold').onclick = settings
$('audio').onclick = () => {
  const on = sound.toggle()
  $('audio')
    .querySelector('use')!
    .setAttribute('href', on ? '#sound' : '#mute')
  $('audio').setAttribute('aria-label', on ? 'Mute sound' : 'Enable sound')
  $('audio').blur()
}
function savedSlider(id: string, update: (value: number) => void) {
  const slider = $<HTMLInputElement>(id)
  const key = 'downhill.' + id
  try {
    slider.value = localStorage.getItem(key) ?? slider.value
  } catch {
    // The default works without storage.
  }
  slider.oninput = () => update(slider.valueAsNumber)
  update(slider.valueAsNumber)
  slider.onchange = () => {
    try {
      localStorage.setItem(key, slider.value)
    } catch {
      // The current session still uses the selection.
    }
  }
}
savedSlider('cloudSpeed', (value) => {
  input.cloudSpeed = value / 100
  $('cloudRate').textContent = input.cloudSpeed + '×'
})
savedSlider('timeSpeed', (value) => {
  input.timeSpeed = value
  $('timeRate').textContent = rateLabel(value)
  $('timeSpeed').setAttribute('aria-valuetext', rateLabel(value))
})
savedSlider('sensitivity', (value) => {
  sensitivity = value / 100
  $('percent').textContent = value + '%'
})
$('zoom').oninput = () => {
  input.zoom = $<HTMLInputElement>('zoom').valueAsNumber / 100
  $('ratio').textContent = Number(input.zoom.toFixed(2)) + '×'
}
$('unit').onchange = () => {
  metric = $<HTMLSelectElement>('unit').value === 'km'
  $('units').textContent = metric ? 'KM/H' : 'MPH'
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
  if (e.code === 'KeyM') $('audio').click()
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
const jumpButton = $('jump')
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
  controls.press(e.pointerId, e.clientX, e.clientY, innerWidth, innerHeight, sensitivity)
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

const ticks = document.querySelector<HTMLElement>('.ticks')!
let shownPower: number, shownCharge: number
function show(id: string, value: string | number) {
  const el = $(id)
  if (el.textContent !== String(value)) el.textContent = String(value)
}
function hud(s: Sled) {
  const flying = !s.ground && !s.fallen
  if (jumpButton.dataset.airborne !== String(flying)) {
    jumpButton.dataset.airborne = String(flying)
  }
  const loading = s.air.preload
  const action = s.fallen
    ? s.canRise
      ? 'Get up'
      : s.fallTime <= 0.52
        ? 'Rising'
        : 'Down'
    : flying
      ? 'Trick'
      : loading > 0.12
        ? 'Pop'
        : 'Jump'
  if ($('jumpText').textContent !== action) {
    show('jumpText', action)
    jumpButton.setAttribute('aria-label', action)
  }
  const charge = Math.round(loading * 360)
  if (charge !== shownCharge) {
    jumpButton.style.setProperty('--charge', charge + 'deg')
    shownCharge = charge
  }
  show('airLabel', s.fallen ? 'Wipeout · ' + s.crashReason : flying ? s.air.activeTrick : s.air.label)
  const v = Math.hypot(s.v, s.vx, s.vy) * 3.6
  show('speed', Math.round(v * (metric ? 1 : 0.621371)))
  const value = s.travel * (metric ? 1 : 3.28084)
  const divisor = metric ? 1000 : 5280
  show('meters', value >= divisor ? (value / divisor).toFixed(2) : Math.floor(value))
  show('length', value >= divisor ? (metric ? 'KM' : 'MI') : metric ? 'M' : 'FT')
  const power = Math.max(4, Math.round(v / 1.35))
  if (shownPower !== power) {
    ticks.style.setProperty('--power', power + '%')
    shownPower = power
  }
  const status = $('status')
  const label = s.fallen
    ? ''
    : s.air.switchStance
      ? 'Switch'
      : input.brake
        ? 'Braking'
        : input.throttle
          ? 'Throttle'
          : input.tuck
            ? 'Tuck'
            : ''
  if (status.textContent !== label) status.textContent = label
  status.style.display = label ? 'block' : 'none'
}
const face = $('localTime')
let shownMinute: number
function animate(t: number) {
  const dt = clamp((t - last) / 1000, 0, 0.075)
  last = t
  if (state === 'paused' || (dialog.open && state === 'ready')) {
    sound.update(null, true)
    requestAnimationFrame(animate)
    return
  }
  controls.read(input, keys, sensitivity)
  if (state === 'running') controls.applyTricks(input, world.airtime, dt, keys.has('Space'))
  if (!dialog.open && !document.hidden) input.hour = advanceHour(input.hour, dt, input.timeSpeed)
  const minute = Math.floor(input.hour * 60)
  if (shownMinute !== minute) {
    face.textContent = clockLabel(input.hour)
    shownMinute = minute
  }
  const s = world.frame(dt, state === 'running', input)
  hud(s)
  sound.update(s, false, world.conditions)
  requestAnimationFrame(animate)
}
try {
  world = await createWorld(canvas)
  if (input.level === 'park') world.reset(input.level)
  animate((last = performance.now()))
  change('ready')
} catch (e) {
  console.error(e)
  $('load').textContent = 'Unable to load the pass. Check WebGL and reload.'
}
