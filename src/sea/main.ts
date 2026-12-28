import './helm.css'
import markup from './helm.html?raw'
import { renderSea, type View } from './render.ts'
import { Cutter, clamp, ease, step } from './navigation.ts'
import { seaAudio } from './audio.ts'

document.title = 'North Sound · Kestrel'
document.body.innerHTML = markup
for (const svg of document.querySelectorAll('button svg')) svg.setAttribute('viewBox', '0 0 24 24')
const el = <E extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<E>(selector)!
const canvas = el<HTMLCanvasElement>('#water')
const dialog = el<HTMLDialogElement>('dialog')
const touch = matchMedia('(pointer:coarse)').matches
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const power = el<HTMLInputElement>('#power input')
const weather = {
  clear: { storm: 0, fog: 0, light: 0.96, rain: 0, swell: 0.34 },
  haze: { storm: 0.46, fog: 0.88, light: 0.68, rain: 0.06, swell: 0.63 },
  storm: { storm: 0.86, fog: 0, light: 0.61, rain: 0.55, swell: 1.04 },
}
const view: View = {
  mode: 'Chase',
  angle: -0.32,
  elevation: 0.19,
  zoom: 1,
  ...weather.storm,
  flash: 0,
  strike: -0.53,
}
let b = new Cutter()
let paused = false,
  ready = false,
  steering = 0,
  command = b.throttle,
  touched = false
let nextFlash = 6.5,
  flashStart = -5,
  accumulator = 0
let audio: ReturnType<typeof seaAudio> | undefined
const keys = new Set<string>()
let pointer:
  | {
      id: number
      x: number
      y: number
      orbit: boolean
      angle: number
      elevation: number
      power: number
    }
  | undefined
function setPower(n: number, snap = true) {
  command = clamp(n, -0.5, 1)
  if (snap && Math.abs(command) < 0.017) command = 0
  b.throttle = command
  const pct = Math.round(command * 100)
  power.value = String(pct)
  el('#power output').textContent = pct + '%'
  el('#track b').style.top = (100 - pct) / 1.5 + '%'
  el('#track i').style.top = (100 - Math.max(0, pct)) / 1.5 + '%'
  el('#track i').style.height = Math.abs(pct) / 1.5 + '%'
}
power.oninput = () => {
  setPower(power.valueAsNumber / 100)
  touched = true
}
power.onchange = () => power.blur()
function camera(mode: View['mode']) {
  pointer = undefined
  steering = 0
  view.mode = mode
  view.angle = mode === 'Orbit' ? -0.9 : 0
  view.elevation = mode === 'Orbit' ? 0.35 : 0.24
  el('#camera span').textContent = mode
  touched = true
}
function cycle() {
  camera(view.mode === 'Chase' ? 'Deck' : view.mode === 'Deck' ? 'Orbit' : 'Chase')
}
function strike() {
  flashStart = b.time
  nextFlash = b.time + 9 + Math.random() * 13
  view.strike = b.heading + view.angle + (Math.random() - 0.5) * 0.56
}
function sound() {
  if (!audio) audio = seaAudio()
  const on = el('#sound').getAttribute('aria-pressed') !== 'true'
  el('#sound').setAttribute('aria-pressed', String(on))
  if (on) void audio.ctx.resume()
  else void audio.ctx.suspend()
}
function stop() {
  keys.clear()
  pointer = undefined
  steering = 0
}
function menu(freeze: boolean) {
  if (!ready) return
  stop()
  paused = freeze
  el('h2').textContent = freeze ? 'Paused' : 'Sea conditions'
  el('#resume').textContent = freeze ? 'Resume' : 'Done'
  if (freeze && audio) void audio.ctx.suspend()
  dialog.showModal()
}
dialog.onclose = () => {
  if (paused && audio && el('#sound').getAttribute('aria-pressed') === 'true') void audio.ctx.resume()
  paused = false
  last = performance.now()
}
function reset() {
  stop()
  camera('Chase')
  view.angle = -0.32
  view.elevation = 0.19
  b = new Cutter()
  b.swell = view.swell
  accumulator = 0
  setPower(b.throttle)
  nextFlash = 7
  flashStart = -5
  touched = false
  if (dialog.open) dialog.close()
}
el('#pause').onclick = () => menu(true)
el('#settings').onclick = () => menu(false)
el('#resume').onclick = el('#close').onclick = () => dialog.close()
el('#reset').onclick = reset
el('#camera').onclick = cycle
el('#strike').onclick = strike
el('#sound').onclick = sound
const presets = document.querySelectorAll<HTMLButtonElement>('[data-weather]')
function settings() {
  for (const k of ['swell', 'rain', 'light', 'zoom'] as const) {
    const slider = el<HTMLInputElement>('#' + k)
    const update = () => {
      slider.value = String(Math.round(view[k] * 100))
      slider.previousElementSibling!.textContent =
        k === 'swell' || k === 'zoom' ? view[k].toFixed(2) + '×' : slider.value + '%'
    }
    slider.oninput = () => {
      view[k] = slider.valueAsNumber / 100
      if (k !== 'zoom') for (const button of presets) button.setAttribute('aria-pressed', 'false')
      update()
    }
    update()
  }
}
for (const button of presets)
  button.onclick = () => {
    for (const p of presets) p.setAttribute('aria-pressed', String(p === button))
    Object.assign(view, weather[button.dataset.weather as keyof typeof weather])
    settings()
  }
settings()
setPower(command)
canvas.onpointerdown = (e) => {
  if (!ready || dialog.open || pointer) return
  const orbit = view.mode === 'Orbit' || e.button === 2 || e.shiftKey
  pointer = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    orbit,
    power: command,
    angle: view.angle,
    elevation: view.elevation,
  }
  canvas.setPointerCapture(e.pointerId)
  touched = true
}
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.onpointermove = (e) => {
  if (!pointer || pointer.id !== e.pointerId) return
  const dx = e.clientX - pointer.x,
    dy = pointer.y - e.clientY
  if (pointer.orbit) {
    view.angle = pointer.angle + (dx * 5) / innerWidth
    view.elevation = clamp(pointer.elevation + (dy * 1.4) / innerHeight, 0.06, 1.7)
    return
  }
  const range = Math.min(106, 0.23 * innerWidth)
  steering = clamp(dx / range, -1, 1)
  pointer.x = e.clientX - steering * range
  if (Math.abs(dy) > 12) setPower(pointer.power + (dy - Math.sign(dy) * 12) / 175)
}
canvas.onlostpointercapture =
  canvas.onpointerup =
  canvas.onpointercancel =
    (e) => {
      if (pointer?.id === e.pointerId) {
        steering = 0
        pointer = undefined
      }
    }
window.addEventListener('keydown', (e) => {
  if (!ready || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
  if (dialog.open) {
    if (e.code === 'KeyP') dialog.close()
    return
  }
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault()
  keys.add(e.code)
  switch (e.code) {
    case 'KeyC':
      cycle()
      break
    case 'KeyP':
    case 'Escape':
      menu(true)
      break
    case 'KeyR':
      reset()
      break
    case 'KeyM':
      sound()
      break
    case 'KeyT':
      strike()
      break
    case 'Space':
      setPower(0)
      break
  }
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  if (ready && !dialog.open) menu(true)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !dialog.open) menu(true)
})
const rudder = el('#rudder')
let helmTouch: number | undefined
function steerAt(e: PointerEvent) {
  const rect = rudder.getBoundingClientRect()
  steering = clamp((2 * (e.clientX - rect.left)) / rect.width - 1, -1, 1)
}
rudder.onpointerdown = (e) => {
  helmTouch = e.pointerId
  rudder.setPointerCapture(e.pointerId)
  touched = true
  steerAt(e)
}
rudder.onpointermove = (e) => {
  if (helmTouch === e.pointerId) steerAt(e)
}
rudder.onlostpointercapture = () => {
  helmTouch = undefined
  steering = 0
}
const ticks = Array.from({ length: 21 }, () => {
  const mark = document.createElement('span')
  el('#ticks').append(mark)
  return mark
})
function hud() {
  const deg = ((((b.heading * 180) / Math.PI) % 360) + 360) % 360
  el('#heading').textContent = String(Math.round(deg) % 360).padStart(3, '0') + '°'
  const start = Math.floor(deg / 15) * 15 - 45
  for (let j = 0; j < ticks.length; j++) {
    const a = start + j * 5,
      dir = (a + 360) % 360
    const text = dir % 90 === 0 ? 'NESW'[dir / 90] : dir % 15 === 0 ? String(dir) : ''
    if (ticks[j].textContent !== text) ticks[j].textContent = text
    ticks[j].style.left = (a - deg) * 3 - 18 + 'px'
  }
  el('#speed strong').textContent = (Math.abs(b.speed) * 1.94384).toFixed(1)
  el('#distance').textContent =
    (b.speed < -0.1 ? 'Astern · ' : '') + (b.distance / 1852).toFixed(2) + ' nm'
  el('#rudder i').style.left = 50 + b.rudder * 50 + '%'
  el('#hint').textContent = b.hit
    ? 'Hull impact'
    : view.mode === 'Orbit'
      ? 'Drag to orbit'
      : Math.abs(b.rudder) > 0.035
        ? (b.rudder < 0 ? 'Port ' : 'Starboard ') + Math.round(Math.abs(b.rudder) * 35) + '°'
        : touched
          ? 'Midships'
          : touch
            ? 'Drag to steer'
            : 'WASD  /  Drag to steer'
}
let last = 0
async function start() {
  const draw = await renderSea(canvas)
  draw(b, view, 0)
  el('#loading').remove()
  document.body.dataset.state = 'ready'
  ready = true
  last = performance.now()
  const held = (a: string, b: string) => Number(keys.has(a) || keys.has(b))
  function frame(now: number) {
    const dt = clamp((now - last) / 1000, 0, 0.12)
    last = now
    if (!paused && dt > 0) {
      const throttle = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown')
      const steer = steering + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft')
      if (steer || throttle) touched = true
      if (throttle) setPower(command + throttle * dt * 0.66, false)
      if (!pointer?.orbit && view.mode !== 'Orbit' && touched)
        view.angle = ease(view.angle, 0, 2.25, dt)
      accumulator += dt
      while (accumulator >= step) {
        b.advance(steer, view.swell)
        accumulator -= step
      }
      if (b.time > nextFlash && view.storm > 0.75) strike()
      const age = b.time - flashStart
      view.flash = reduced.matches ? 0 : Math.exp(-age * 6.9) * (0.92 + 0.32 * Math.cos(age * 34))
      if (audio?.ctx.state === 'running') audio.update(b, view.rain, age < dt && age >= 0)
      draw(b, view, dt)
      hud()
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
start().catch((error) => {
  console.error(error)
  el('#loading').textContent = 'Unable to start. Tap to retry with WebGL.'
  el('#loading').style.pointerEvents = 'auto'
  el('#loading').onclick = () => location.replace('?level=sea&webgl')
})
