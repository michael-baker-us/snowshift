import './style.css'
import { createWorld } from './world.js'
import { clamp } from './pass.js'
import { SnowAudio } from './audio.js'

const $ = (id) => document.getElementById(id)
const canvas = $('game')
const dialog = document.querySelector('dialog')
const input = { turn: 0, tuck: 0, throttle: 0, brake: false, zoom: 1 }
const rides = document.querySelectorAll('[data-ride]')
for (const name of ['rider', 'wind']) {
  const select = $(name)
  const key = 'downhill.' + name
  function sync() {
    input[name] = select.value
    if (name === 'rider') {
      for (const hint of document.querySelectorAll('.forward')) {
        const keys = hint.parentElement.querySelector('kbd')
        hint.textContent =
          input.rider === 'snowmobile' ? (keys ? 'Throttle' : 'accelerate') : keys ? 'Tuck' : 'tuck'
      }
      for (const button of rides)
        button.setAttribute('aria-pressed', button.dataset.ride === input.rider)
    }
  }
  try {
    const saved = localStorage.getItem(key)
    if (Array.from(select.options).some((option) => option.value === saved)) select.value = saved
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
for (const button of rides) {
  button.onclick = () => {
    $('rider').value = button.dataset.ride
    $('rider').onchange()
    button.blur()
  }
}
const sound = new SnowAudio()
const keys = new Set()
let world,
  state = 'loading',
  drag,
  last,
  metric = true
function change(next) {
  state = document.body.dataset.state = next
  drag = null
  $('stick').style.display = 'none'
  keys.clear()
  input.turn = input.tuck = input.throttle = 0
  input.brake = false
  $('status').style.display = 'none'
  document.activeElement?.blur()
}
function start() {
  change('running')
  last = performance.now()
}
function settings() {
  if (state === 'running') change('paused')
  dialog.querySelector('h2').textContent = state === 'paused' ? 'Paused' : 'Ride settings'
  $('resume').textContent = state === 'paused' ? 'Resume' : 'Done'
  dialog.showModal()
}
function restart() {
  world.reset()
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
    .querySelector('use')
    .setAttribute('href', on ? '#sound' : '#mute')
  $('audio').setAttribute('aria-label', on ? 'Mute sound' : 'Enable sound')
  $('audio').blur()
}
$('sensitivity').oninput = (e) => ($('percent').textContent = e.target.value + '%')
$('zoom').oninput = (e) => {
  input.zoom = Number(e.target.value) / 100
  $('ratio').textContent = Number(input.zoom.toFixed(2)) + '×'
}
$('unit').onchange = (e) => {
  metric = e.target.value === 'km'
  $('units').textContent = metric ? 'KM/H' : 'MPH'
}
window.addEventListener('keydown', (e) => {
  if (!world || dialog.open || e.metaKey || e.altKey || e.ctrlKey) return
  if (e.target instanceof HTMLButtonElement && ['Enter', 'Space'].includes(e.code)) return
  if (e.repeat) return
  keys.add(e.code)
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
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  if (state === 'running') settings()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'running') settings()
})
canvas.onpointerdown = (e) => {
  if (state !== 'running' || drag) return
  canvas.setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY, turn: 0, tuck: 0, brake: false, id: e.pointerId }
  Object.assign($('stick').style, { display: 'block', left: drag.x + 'px', top: drag.y + 'px' })
  $('stick').firstElementChild.style.transform = ''
}
canvas.onpointermove = (e) => {
  if (drag?.id !== e.pointerId) return
  const x = e.clientX - drag.x,
    y = e.clientY - drag.y
  drag.turn = clamp(x / Math.min(93, innerWidth * 0.19), -1, 1)
  const range = Math.min(65, innerHeight * 0.108)
  drag.brake = y > range
  drag.tuck = clamp((-y / range - 0.2) / 0.8, 0, 1)
  $('stick').firstElementChild.style.transform =
    'translate(' + drag.turn * 33 + 'px,' + clamp(y, -34, 34) + 'px)'
}
canvas.onlostpointercapture =
  canvas.onpointerup =
  canvas.onpointercancel =
    (e) => {
      if (e.pointerId !== drag?.id) return
      drag = null
      $('stick').style.display = 'none'
    }
canvas.oncontextmenu = (e) => e.preventDefault()

function hud(s) {
  const v = Math.hypot(s.v, s.vx, s.vy) * 3.6
  $('speed').textContent = Math.round(v * (metric ? 1 : 0.621371))
  const value = s.travel * (metric ? 1 : 3.28084)
  const divisor = metric ? 1000 : 5280
  $('meters').textContent = value >= divisor ? (value / divisor).toFixed(2) : Math.floor(value)
  $('length').textContent = value >= divisor ? (metric ? 'KM' : 'MI') : metric ? 'M' : 'FT'
  document.querySelector('.ticks').style.setProperty('--power', Math.max(4, v / 1.35) + '%')
  const status = $('status')
  const label = input.brake ? 'Braking' : input.throttle ? 'Throttle' : input.tuck ? 'Tuck' : ''
  if (status.textContent !== label) status.textContent = label
  status.style.display = label ? 'block' : 'none'
}
function animate(t) {
  const dt = clamp((t - last) / 1000, 0, 0.075)
  last = t
  if (state === 'paused') {
    sound.update(null, false, true)
    requestAnimationFrame(animate)
    return
  }
  const right = keys.has('ArrowRight') || keys.has('KeyD')
  const left = keys.has('ArrowLeft') || keys.has('KeyA')
  input.turn = clamp(((drag?.turn ?? right - left) * Number($('sensitivity').value)) / 100, -1, 1)
  input.brake = drag?.brake || keys.has('Space') || keys.has('ArrowDown') || keys.has('KeyS')
  const forward = keys.has('ArrowUp') || keys.has('KeyW')
  const power = input.brake ? 0 : forward ? 1 : (drag?.tuck ?? 0)
  input.throttle = input.rider === 'snowmobile' ? power : 0
  input.tuck = input.rider === 'snowmobile' ? 0 : power
  const s = world.frame(dt, state === 'running', input)
  hud(s)
  sound.update(s, input.brake, false)
  requestAnimationFrame(animate)
}
try {
  world = await createWorld(canvas)
  animate((last = performance.now()))
  change('ready')
} catch (e) {
  console.error(e)
  $('load').textContent = 'Unable to load the pass. Check WebGL and reload.'
}
