import { raceIslands, regatta } from './strait.ts'
import { PhysicsClock } from '../shared/physicsClock.ts'
import { soundPlot } from './gear.ts'
import { Fishing } from './fishing.ts'
import { boats, selected } from '../game/vehicles.ts'
import { savedSlider } from '../shared/preferences.ts'
import { turnKeys, forwardKey, backKey } from '../shared/steering.ts'
import { Helm, throttleStep, swipePower } from './helm.ts'
import { el, onInterrupt } from '../shared/dom.ts'
import { bindSettings, weather } from './settings.ts'
import { createHud } from './hud.ts'
import './helm.css'
import { bindCamera } from '../game/camera.ts'
import { session } from '../game/session.ts'
import { preview, orbit, query } from '../game/links.ts'
import { islands, selectChart } from './chart.ts'
import markup from './helm.html?raw'
import { renderSea, type View } from './render.ts'
import { DebrisField } from './hazards.ts'
import { Cutter, step } from './navigation.ts'
import { clamp, approach } from '../shared/math.ts'
import { seaAudio } from './audio.ts'

const riding = query.get('level') === 'wave'
const racing = query.get('level') === 'strait'
if (racing) selectChart(raceIslands())
const course = racing ? 'Breaker Strait' : riding ? 'Tsunami' : 'North Sound'
document.title = course + ' · WILDLINE'
document.body.innerHTML = markup.replaceAll('{{course}}', course)
const game = session(racing ? 'strait' : riding ? 'wave' : 'sea')
const trip = game.event?.kind === 'haul' ? new Fishing() : undefined
const model = trip ? 'kestrel' : selected('boat', query, racing ? 'marlin' : 'kestrel')
const fleet = racing && (game.event?.id === 'race' || preview) ? regatta(model) : undefined
document.body.dataset.vehicle = model
el('header small').textContent = boats[model].name
const plot = trip && soundPlot(trip)
const winch = document.createElement('button')
winch.id = 'winch'
winch.hidden = true
if (trip) {
  document.body.append(winch)
  winch.onclick = () => {
    if (game.playing && trip.winch(b)) setPower(0)
    winch.blur()
  }
}
let clears = 0
const grazed = new Set<number>()
const other = el<HTMLAnchorElement>('#other')
const next = new URL(location.href)
next.searchParams.set('level', riding ? 'sea' : 'wave')
other.href = next.href
other.textContent = riding ? 'North Sound' : 'Tsunami'
for (const svg of document.querySelectorAll('button svg')) svg.setAttribute('viewBox', '0 0 24 24')
const field = riding ? new DebrisField() : null
const hud = createHud(field, racing)
const canvas = el<HTMLCanvasElement>('#water')
const dialog = el<HTMLDialogElement>('dialog')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const power = el<HTMLInputElement>('#power input')
const storm = riding ? { ...weather.storm, swell: 1.42, hour: 14.8, rain: 0.64 } : weather.storm
const conditions = racing ? { ...weather.clear, storm: 0.17, hour: 15.8, swell: 0.48 } : storm
const cameras = bindCamera(['Deck', 'Orbit'] as const, camera)
const view: View = {
  mode: cameras.current,
  angle: racing || riding || cameras.current === 'Isometric' ? 0 : -0.32,
  elevation: 0.19,
  zoom: 1,
  ...conditions,
  rate: 0,
  flash: 0,
  strike: -0.53,
}
const helm = new Helm()
savedSlider('helm-sensitivity', (pct) => {
  helm.sensitivity = pct / 100
  el('#helm-rate').textContent = pct + '%'
})
let b = new Cutter(riding, view.swell, model)
let paused = false,
  ready = false,
  helmTouch: number | undefined,
  touched = false
const physics = new PhysicsClock(step)
let nextFlash = 6.5,
  flashStart = -5
let audio: ReturnType<typeof seaAudio> | undefined
const keys = new Set<string>()
let pointer:
  | {
      id: number
      x: number
      y: number
      orbit: boolean
      steerOnly: boolean
      angle: number
      elevation: number
    }
  | undefined
function setPower(n: number) {
  b.throttle = clamp(n, -0.5, 1)
  if (Math.abs(b.throttle) < 0.017) b.throttle = 0
  drawPower()
}
function drawPower() {
  const pct = Math.round(b.throttle * 100)
  power.value = String(pct)
  el('#power output').textContent = pct + '%'
  el('#track b').style.top = (100 - pct) / 1.5 + '%'
  el('#track i').style.top = (100 - Math.max(0, pct)) / 1.5 + '%'
  el('#track i').style.height = Math.abs(pct) / 1.5 + '%'
}
power.oninput = () => {
  if (pointer) pointer.steerOnly = true
  setPower(power.valueAsNumber / 100)
  touched = true
}
power.onchange = () => power.blur()
function camera(mode: View['mode']) {
  pointer = undefined
  helmTouch = undefined
  game.touch.reset()
  helm.reset()
  view.mode = mode
  view.angle = mode === 'Orbit' ? -0.9 : 0
  view.elevation = mode === 'Orbit' ? 0.35 : 0.24
  touched = true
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
  helmTouch = undefined
  game.touch.reset()
  helm.reset()
}
function menu(freeze: boolean) {
  if (!ready || preview || (game.event && !game.playing)) return
  if (game.event) freeze = true
  stop()
  advanceClock(0, true)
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
  if (game.restart) return game.restart()
  resetBoat()
}
function resetBoat() {
  if (game.event?.kind === 'survival') Object.assign(view, conditions)
  trip?.reset()
  fleet?.reset()
  if (trip) Object.assign(view, weather.haze, { fog: 0.12 })
  clears = 0
  grazed.clear()
  stop()
  cameras.reset()
  view.angle = racing || riding || view.mode === 'Isometric' ? 0 : -0.32
  view.elevation = 0.19
  b = new Cutter(riding, view.swell, model)
  if (fleet) b.throttle = 1
  field?.reset()
  physics.reset()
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
el('#strike').onclick = strike
el('#sound').onclick = sound
const advanceClock = bindSettings(view, storm, racing)
setPower(b.throttle)
game.touch.onGesture = (cue) => {
  if ((cue === 'up' || cue === 'down') && !power.matches(':active'))
    setPower(swipePower(b.throttle, cue === 'up' ? 1 : -1))
}
canvas.onpointerdown = (e) => {
  if (!ready || dialog.open || pointer) return
  const orbit = view.mode === 'Orbit' || e.button === 2 || e.shiftKey
  if (!orbit && game.touch.press(e, helm.sensitivity)) {
    touched = true
    return
  }
  pointer = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    orbit,
    steerOnly: power.matches(':active'),
    angle: view.angle,
    elevation: view.elevation,
  }
  if (!orbit) helm.press(e.clientX, e.clientY, b.throttle)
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
  const setting = helm.move(e.clientX, e.clientY, innerWidth, innerHeight)
  if (setting !== undefined && !pointer.steerOnly) setPower(setting)
}
canvas.onlostpointercapture =
  canvas.onpointerup =
  canvas.onpointercancel =
    (e) => {
      if (pointer?.id === e.pointerId) {
        if (!pointer.orbit) helm.release('drag', e.type !== 'pointerup')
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
  helm.tapKey(e.code)
  switch (e.code) {
    case 'KeyE':
      winch.click()
      break
    case 'KeyC':
      el('#camera').click()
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
onInterrupt(() => {
  if (ready && !dialog.open) menu(true)
})
const rudder = el('#rudder')
function steerAt(e: PointerEvent) {
  const rect = rudder.getBoundingClientRect()
  helm.setPad((2 * (e.clientX - rect.left)) / rect.width - 1)
}
rudder.onpointerdown = (e) => {
  if (helmTouch !== undefined) return
  helmTouch = e.pointerId
  rudder.setPointerCapture(e.pointerId)
  touched = true
  steerAt(e)
}
rudder.onpointermove = (e) => {
  if (helmTouch === e.pointerId) steerAt(e)
}
rudder.onpointercancel =
  rudder.onpointerup =
  rudder.onlostpointercapture =
    (e) => {
      if (e.pointerId !== helmTouch) return
      helmTouch = undefined
      helm.release('pad', e.type !== 'pointerup')
    }
let last = 0
async function start() {
  const draw = await renderSea(canvas, field, model, trip, racing, fleet)
  field?.update(b)
  draw(b, view, 0)
  hud(b, view.mode, touched, !!game.touch.swipes)
  el('#loading').remove()
  document.body.dataset.state = 'ready'
  ready = true
  last = performance.now()
  paused = !!game.event
  game.ready(() => {
    resetBoat()
    paused = false
    if (el('#sound').getAttribute('aria-pressed') === 'true') void audio?.ctx.resume()
    last = performance.now()
  })
  function frame(now: number) {
    if ((preview || dialog.open) && now - last < 31) {
      requestAnimationFrame(frame)
      return
    }
    const dt = clamp((now - last) / 1000, 0, 0.12)
    last = now
    if (!paused && !dialog.classList.contains('wl-photo') && dt > 0) {
      const throttle = Number(forwardKey(keys)) - Number(backKey(keys))
      const steer = turnKeys(keys)
      if (steer || throttle) touched = true
      if (!pointer?.orbit && view.mode !== 'Orbit' && touched)
        view.angle = approach(view.angle, 0, 2.25, dt)
      const previousPower = b.throttle
      physics.add(dt)
      while (physics.take()) {
        if (throttle) b.throttle = throttleStep(b.throttle, throttle)
        b.advance(helm.steer(steer, b.speed, riding, game.touch.swipes), view.swell)
        trip?.advance(b)
        if (!preview) fleet?.advance(b.x, -b.z, step)
        if (preview) {
          // Hold station while the hull continues responding to the water.
          b.x = b.z = b.vx = b.vz = b.speed = b.yawRate = b.heading = 0
        } else field?.update(b)
      }
      if (previousPower !== b.throttle) drawPower()
      if (preview) {
        view.angle = orbit ?? 0.47 * Math.sin(b.time * 0.22) - 0.24
        view.zoom = orbit === undefined ? 1 : innerWidth < innerHeight ? 1.12 : 0.83
      }
      if (game.run?.event.kind === 'survival') {
        view.swell = Math.min(1.8, conditions.swell + 0.09 * (game.run.checkpoint - 1))
        view.rain = Math.min(1, conditions.rain + 0.08 * (game.run.checkpoint - 1))
      }
      if (trip) {
        view.storm = 0.4 + 0.6 * trip.storm
        view.swell = 0.58 + trip.storm * 0.97
        view.rain = 0.05 + 0.85 * trip.storm
        const t = trip.target(b)
        plot?.(b, t.id)
        winch.hidden = trip.full
        winch.disabled = !t.ready || trip.lifting >= 0
        winch.textContent = trip.lifting >= 0 ? 'Hauling…' : t.near && !t.slow ? 'Slow down' : 'Winch'
      }
      if (b.time > nextFlash && view.storm > 0.75) strike()
      const age = b.time - flashStart
      view.flash = reduced.matches ? 0 : Math.exp(-age * 6.9) * (0.92 + 0.32 * Math.cos(age * 34))
      if (audio?.ctx.state === 'running') audio.update(b, view.rain, age < dt && age >= 0)
      advanceClock(dt, dialog.open)
      draw(b, view, dt)
      hud(b, view.mode, touched, !!game.touch.swipes)
      if (game.update) {
        let action: string | undefined
        if (field) {
          if (field.cleared > clears) action = 'Clean pass'
          clears = field.cleared
        } else if (b.speed > 5) {
          for (const rock of islands) {
            if (!grazed.has(rock.seed) && Math.hypot(b.x - rock.x, b.z - rock.z) < rock.radius + 19) {
              action = 'Close call'
              grazed.add(rock.seed)
            }
          }
        }
        if (
          game.update(b.time - game.run.elapsed, {
            distance: -b.z,
            speed: b.speed,
            impact: b.hit > 0,
            action,
            bonus: 115,
            ...trip?.sample(b),
            ...fleet?.sample(b.x, -b.z, b.time),
          })
        ) {
          stop()
          winch.hidden = true
          paused = true
          void audio?.ctx.suspend()
        }
      }
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
await start()
