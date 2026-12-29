import { el, setText } from '../shared/dom.ts'
import { advanceHour, startHours } from '../shared/day.ts'
import { PhysicsClock } from '../shared/physicsClock.ts'
import { clamp } from '../shared/math.ts'
import { preview } from '../game/links.ts'
import { session } from '../game/session.ts'
import { bindRide } from '../game/rideInputs.ts'
import { bindCamera } from '../game/camera.ts'
import { createRideHud } from '../snow/hud.ts'
import { rideSettings } from '../snow/settings.ts'
import type { RideInput } from '../snow/controls.ts'
import markup from '../snow/menu.html?raw'
import '../snow/style.css'
import { Surfer, tick } from './physics.ts'
import { renderSurf } from './render.ts'
import { surfAudio } from './audio.ts'

document.body.innerHTML = markup
document.body.dataset.vehicle = 'surfer'
document.title = 'WILDLINE · Reef Break'
const canvas = el<HTMLCanvasElement>('#game')
canvas.setAttribute('aria-label', 'Reef Break surfing')
el('#levelName').textContent = 'Reef Break'
el('#load').textContent = 'Loading Reef Break…'
for (const name of [
  '#rides',
  '#levels',
  'label[for=rider]',
  'label[for=wind]',
  'label[for=weather]',
])
  el(name).remove()
el('#sensitivity').id = 'surf-sensitivity'
for (const hint of document.querySelectorAll('.forward')) hint.textContent = 'Pump'
el('.swipe-only').textContent = 'Carve left or right · Swipe up to pump'
el('.split-hint').textContent = 'Ride high on the left and cut back right for speed.'
const lighting = el<HTMLSelectElement>('#lighting')
lighting.add(new Option('Afternoon', 'afternoon'))
lighting.value = 'afternoon'
const startHour = () =>
  lighting.value === 'afternoon' ? 13.4 : startHours[lighting.value as keyof typeof startHours]
let hour = startHour()
lighting.onchange = () => {
  hour = startHour()
}
const dialog = el<HTMLDialogElement>('dialog')
const cameras = bindCamera([])
const game = session('surf')
if (game.event) el('header').append(el('#wl-hud'))
const hud = createRideHud()
const input: RideInput = {
  level: 'surf',
  rider: 'surfer',
  turn: 0,
  tuck: 0,
  brake: 0,
  throttle: 0,
  jump: false,
  jumpHeld: false,
  trick: null,
}
const display = { cloudSpeed: 1, zoom: 1, timeSpeed: 0 }
const preferences = rideSettings(display, true)
const physics = new PhysicsClock(tick)
let s = new Surfer()
let state = 'loading',
  last = 0
let sound: ReturnType<typeof surfAudio> | undefined
let enabled = false
const ride = bindRide(input, game.touch, preferences, () => state, start, restart, settings)
function change(next: string) {
  state = document.body.dataset.state = next
  ride.reset()
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  if (enabled && sound) {
    if (next === 'ready' || next === 'running') void sound.ctx.resume()
    else void sound.ctx.suspend()
  }
  last = performance.now()
}
function start() {
  change('running')
}
function settings() {
  if (state === 'running') change('paused')
  setText(el('dialog h2'), state === 'paused' ? 'Paused' : 'Surf settings')
  setText(el('#resume'), state === 'paused' ? 'Resume' : 'Done')
  dialog.showModal()
}
function reset() {
  physics.reset()
  s = new Surfer()
  hour = startHour()
  if (dialog.open) dialog.close()
}
function restart() {
  if (game.restart) return game.restart()
  reset()
  change('ready')
}
dialog.onclose = () => {
  if (state === 'paused') start()
}
el('#again').onclick = el('#reset').onclick = restart
el('#start').onclick = start
el('#resume').onclick = el('#close').onclick = () => dialog.close()
el('#hold').onclick = el('#options').onclick = settings
el('#audio').onclick = () => {
  sound ??= surfAudio()
  enabled = !enabled
  if (enabled) void sound.ctx.resume()
  else void sound.ctx.suspend()
  el('#audio use').setAttribute('href', enabled ? '#sound' : '#mute')
  el('#audio').setAttribute('aria-label', enabled ? 'Mute sound' : 'Enable sound')
  el('#audio').blur()
}
const draw = await renderSurf(canvas)
function render(dt: number) {
  draw(
    s,
    dt,
    hour,
    display.cloudSpeed,
    display.zoom,
    cameras.current === 'Isometric',
    state === 'ready',
  )
  const label = s.fallen ? 'Down' : !s.ground ? 'Trick' : s.air.preload > 0.12 ? 'Pop' : 'Jump'
  const status =
    state !== 'running' || s.fallen
      ? ''
      : input.brake
        ? 'Stall'
        : s.inBarrel
          ? 'In the barrel'
          : input.tuck
            ? 'Pump'
            : ''
  const call = !s.ground ? s.air.activeTrick : s.notice > 0 ? s.label : ''
  hud(s, hour, preferences.metric, label, status, call)
  if (enabled) sound?.update(s)
}
function frame(now: number) {
  requestAnimationFrame(frame)
  if (state === 'paused' || state === 'finished' || document.hidden || dialog.open) return
  if (state === 'ready' && now - last < 31) return
  const dt = clamp((now - last) / 1000, 0, 0.08)
  last = now
  if (state === 'running') {
    physics.add(dt)
    while (physics.take()) {
      ride.sampleDrive(s, tick)
      s.step(input)
      input.jump = false
      input.trick = null
      game.touch.tricks = !s.ground && s.air.jumping
    }
    if (game.update && s.time > game.run.elapsed) {
      const result = game.update(s.time - game.run.elapsed, {
        distance: s.d,
        speed: s.v,
        impact: s.fallen,
        action: s.action,
        bonus: s.points,
      })
      if (result) change('finished')
    }
    s.action = ''
    hour = advanceHour(hour, dt, display.timeSpeed)
  }
  render(dt)
}
// Freeze a real rail turn for the course artwork. Menu captures use
// the same board, surface and wave lighting as play.
if (preview) {
  for (let i = 0; i < 84; i++) s.step({ tuck: 1, turn: i > 56 ? 0.55 : 0 })
}
change('ready')
render(0)
game.ready(() => {
  reset()
  start()
})
requestAnimationFrame(frame)
