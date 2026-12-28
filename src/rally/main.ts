import { rallycross } from './timber.ts'
import { PhysicsClock } from '../shared/physicsClock.ts'
import './style.css'
import { bindCamera } from '../game/camera.ts'
import { session } from '../game/session.ts'
import { cars, selected } from '../game/vehicles.ts'
import { preview, query } from '../game/links.ts'
import { capture, playback, saveGhost, readGhost, type Tape } from './recording.ts'
import { timed, courses } from '../game/career.ts'
import markup from './cockpit.html?raw'
import { el, setText, onInterrupt } from '../shared/dom.ts'
import { RallyControls } from './controls.ts'
import { savedSlider } from '../shared/preferences.ts'
import { clamp } from '../shared/math.ts'
import { rallyView } from './render.ts'
import { RallyCar, clock, step } from './drive.ts'
import { crest, dropSpacing, fallLine } from './plunge.ts'
import { nextNote, finish, selectStage, downhill, ground, center, racing } from './stage.ts'
import { engine } from './audio.ts'

const level = query.get('level')
const course = level === 'plunge' || level === 'timber' ? level : 'rally'
selectStage(course, query.get('event') === 'rockslide')
const stage = racing ? 'GP 01' : downhill ? 'SS 02' : 'SS 01'
document.title = courses[course].name + ' · WILDLINE'
document.body.innerHTML = markup
  .replaceAll('{{course}}', courses[course].name)
  .replaceAll('{{stage}}', stage)
  .replace('{{detail}}', courses[course].detail.replaceAll(' · ', ' <i></i> '))
  .replace('{{action}}', downhill ? 'Drop in' : 'Start stage')
  .replace(
    '{{tip}}',
    downhill
      ? 'Follow the orange posts or cut across the slope. Tall flags mark a jump. Straighten the car before takeoff.'
      : 'Watch the turn calls. A 2 is tight and a 6 is fast.',
  )
if (downhill) el('#arrow svg path').setAttribute('d', 'M3 4l9 8 9-8M3 12l9 8 9-8')
for (const svg of document.querySelectorAll('svg')) svg.setAttribute('viewBox', '0 0 24 24')
const game = session(course)
const pack =
  racing && (game.event?.id === 'race' || preview) ? rallycross((s) => center(s).curve) : undefined
const model = selected('car', query)
document.body.dataset.vehicle = model
setText(el('#intro .eyebrow'), stage + '　/　' + cars[model].name)
let lapsTime = 0,
  drift = 0,
  laps = 0,
  previousPenalty = 0
const canvas = el<HTMLCanvasElement>('#race')
const dialog = el<HTMLDialogElement>('dialog')
const touch = game.touch.mobile
const controls = new RallyControls()
const steerPad = el('#steer')
savedSlider('rally-sensitivity', (percent) => {
  controls.sensitivity = percent / 100
  setText(el('#response'), percent + '%')
})
let car = new RallyCar(model)
if (game.escape) setText(el('#recover'), 'Return to road')
const ghostKey = !game.escape && !pack && game.key && timed(game.event) ? game.key : undefined
let bestLine = ghostKey ? readGhost(ghostKey) : []
const tape: Tape = []
const rival = new RallyCar(model)
const replayCar = new RallyCar(model)
let replayAt = -1
function showReplay() {
  const overlay = el('#wl-overlay')
  const stop = document.createElement('button')
  stop.id = 'wl-stop'
  stop.textContent = 'Replay　 /　 Back to results'
  stop.onclick = () => {
    replayAt = -1
    stop.remove()
    overlay.hidden = false
  }
  document.body.append(stop)
  overlay.hidden = true
  replayAt = Math.max(tape[0][0], car.time - 5)
}
function finishEvent(best: boolean) {
  if (!game.escape) capture(tape, car, true)
  if (best && ghostKey) {
    saveGhost(ghostKey, tape)
    bestLine = tape[0]?.[0] === 0 ? tape.slice() : []
  }
  if (!game.escape && car.time > 0.25) {
    const button = document.createElement('button')
    button.textContent = 'Replay'
    button.onclick = showReplay
    el('.wl-options').append(button)
  }
  clear()
  change('finished')
  soundState()
}
let state: 'loading' | 'ready' | 'running' | 'paused' | 'finished' = 'loading'
const cameras = bindCamera(['Hood'] as const)
let sound = false,
  audio: ReturnType<typeof engine> | undefined
const physics = new PhysicsClock(step)
let previous = 0,
  notice = '',
  until = 0
const key = racing
  ? 'downhill.timberline.v1'
  : downhill
    ? 'downhill.granite-plunge.v1'
    : 'downhill.copper-ridge.v1'
let best = Infinity
try {
  best = Number(localStorage.getItem(key)) || Infinity
} catch {
  /* private storage may be disabled */
}
const change = (next: typeof state) => {
  state = next
  document.body.dataset.state = next
}
function clear() {
  controls.reset()
  game.touch.reset()
  for (const button of document.querySelectorAll('.held')) button.classList.remove('held')
}
function soundState() {
  if (!audio) return
  if (sound && state === 'running') void audio.ctx.resume()
  else void audio.ctx.suspend()
}
function announce(text: string, length = 1.7) {
  notice = text
  until = car.time + length
}
function start() {
  if (state === 'loading') return
  dialog.close()
  clear()
  car = new RallyCar(model)
  if (downhill) {
    car.speed = 10
    car.vy = car.speed * Math.sin(car.pitch)
  }
  tape.length = 0
  pack?.reset()
  if (game.event && !game.escape) capture(tape, car)
  lapsTime = drift = laps = previousPenalty = 0
  physics.reset()
  until = 0
  change('running')
  soundState()
  previous = performance.now()
}
function resume() {
  if (state !== 'paused') return
  dialog.close()
  change('running')
  previous = performance.now()
  soundState()
}
function pause(finished = false) {
  if (state !== 'running') return
  clear()
  change(finished ? 'finished' : 'paused')
  soundState()
  el('#resume').hidden = el('#recover').hidden = el('#help').hidden = finished
  el('#restart').classList.toggle('cta', finished)
  const record = finished && car.total < best
  if (record) {
    best = car.total
    try {
      localStorage.setItem(key, String(best))
    } catch {
      /* retain this session's best */
    }
  }
  setText(el('h2'), finished ? (record ? 'New best' : 'Stage complete') : 'Paused')
  const results = el('#results')
  results.replaceChildren()
  if (finished) {
    for (const [label, value] of [
      ...car.splits.map((v, i) => ['Sector ' + (i + 1), clock(v - (car.splits[i - 1] ?? 0))]),
      ['Penalties included', '+' + car.penalty + ' s'],
      ['Stage time', clock(car.total)],
      ['Personal best', clock(best)],
    ]) {
      const p = document.createElement('p'),
        b = document.createElement('b')
      p.textContent = label
      b.textContent = value
      p.append(b)
      results.append(p)
    }
  }
  dialog.showModal()
}
function recover() {
  if (state === 'paused') resume()
  if (state !== 'running') return
  clear()
  car.recover()
  announce(game.escape ? 'Back on road' : 'Back on road  +4 s')
}
el('#start').onclick = el('#restart').onclick = game.restart ?? start
el('#pause').onclick = () => pause()
el('#resume').onclick = resume
el('#recover').onclick = recover
el('#sound').onclick = () => {
  audio ??= engine()
  sound = !sound
  el('#sound').setAttribute('aria-pressed', String(sound))
  soundState()
}
dialog.oncancel = (e) => {
  e.preventDefault()
  resume()
}
onInterrupt(() => pause())
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || state === 'loading') return
  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault()
    if (state === 'paused') resume()
    else pause()
    return
  }
  if (e.code === 'KeyR') {
    if (game.restart) game.restart()
    else start()
    return
  }
  if (dialog.open) return
  if (e.code === 'KeyM') el('#sound').click()
  if (e.code === 'KeyC') el('#camera').click()
  if (e.code === 'KeyF') recover()
  if (state === 'ready' && ['ArrowUp', 'KeyW', 'Enter', 'Space'].includes(e.code)) {
    e.preventDefault()
    start()
    if (e.code === 'Space' || e.code === 'Enter') return
  }
  if (e.code === 'Space') e.preventDefault()
  if (state === 'running') controls.keyDown(e.code)
})
addEventListener('keyup', (e) => controls.keyUp(e.code))
for (const surface of [canvas, steerPad]) {
  surface.onpointerdown = (e) => {
    if (state !== 'running') return
    if (surface === canvas && game.touch.press(e, controls.sensitivity)) return
    const pad = surface === steerPad ? steerPad.getBoundingClientRect() : undefined
    if (controls.press(e.pointerId, e.clientX, e.clientY, innerWidth, innerHeight, pad))
      surface.setPointerCapture(e.pointerId)
  }
  surface.onpointermove = (e) => controls.move(e.pointerId, e.clientX, e.clientY)
  surface.onlostpointercapture =
    surface.onpointercancel =
    surface.onpointerup =
      (e) => controls.release(e.pointerId, e.type !== 'pointerup')
}
for (const [id, pedal] of [
  ['brake', 'brake'],
  ['slide', 'hand'],
] as const) {
  const button = el('#' + id)
  let owner: number | undefined
  button.onpointerdown = (e) => {
    if (state !== 'running' || controls[pedal]) return
    owner = e.pointerId
    button.setPointerCapture(owner)
    button.classList.add('held')
    controls[pedal] = true
  }
  button.onlostpointercapture =
    button.onpointercancel =
    button.onpointerup =
      (e) => {
        if (e.pointerId !== owner) return
        owner = undefined
        controls[pedal] = false
        button.classList.remove('held')
      }
}
function hud() {
  setText(el('#speed'), Math.round(car.speed * 3.6))
  setText(el('#gear'), car.gear)
  el('#revs i').style.width = car.rpm / 81 + '%'
  el('#revs i').style.background = car.rpm > 7060 ? '#ff561c' : 'white'
  if (touch) {
    el('#steer i').style.transform = 'translateX(' + Math.round(car.steering * 29) + 'px)'
    el('#brake').style.setProperty('--pressure', Math.round(car.brake * 100) + '%')
  }
  setText(el('#time'), clock(car.total))
  let hint = ''
  if (downhill) {
    let lip = crest(car.s)
    if (lip < car.s) lip = crest(car.s + dropSpacing)
    setText(el('#left'), (car.s / 1000).toFixed(2) + ' km')
    el('#progress i').style.width = Math.max(0, 100 * (1 - (lip - car.s) / dropSpacing)) + '%'
    setText(el('#pace b'), Math.max(0, Math.round(ground(0, 0) - car.y)) + ' m')
    setText(el('#pace small'), 'Vertical drop')
    if (car.airTime > 0.18) hint = 'Air ' + car.airTime.toFixed(1) + ' s'
    else if (lip - car.s < 60) hint = 'Jump  ·  ' + Math.ceil(lip - car.s) + ' m'
  } else {
    const note = nextNote(car.s)
    if (car.offroad) hint = 'Off road'
    setText(el('#left'), ((finish - car.s) / 1000).toFixed(2) + ' km')
    el('#progress i').style.width = (100 * car.s) / finish + '%'
    setText(el('#pace b'), note?.grade ?? 'END')
    el('#arrow').style.transform = note?.delta && note.delta < 0 ? 'scaleX(-1)' : ''
    el('#arrow').style.color =
      note && note.grade < 4 ? '#ff6228' : note && note.grade < 5 ? '#ffca37' : '#66e7ae'
    el('#arrow').hidden = !note
    setText(
      el('#pace small'),
      note && car.s >= note.start ? 'Now' : Math.ceil(((note?.start ?? finish) - car.s) / 5) * 5 + ' m',
    )
  }
  if (!pack && !hint && car.time < 3 && !touch) hint = 'W / ↑  Accelerate  ·  A / D  Steer'
  setText(el('#message'), car.time < until ? notice : hint)
}
async function load() {
  const draw = await rallyView(canvas, preview, model, pack, game.escape)
  if (Number.isFinite(best)) setText(el('#record'), 'Best  ' + clock(best))
  draw(car, 0, cameras.current !== 'Hood', cameras.current)
  change('ready')
  game.ready(start)
  function frame(now: number) {
    if (state === 'ready' && now - previous < 31) {
      requestAnimationFrame(frame)
      return
    }
    const dt = clamp((now - previous) / 1000, 0, 0.08)
    previous = now
    if (state === 'running') {
      const jumps = car.jumps
      const penalty = car.penalty,
        split = car.splits.length
      physics.add(dt)
      while (!car.finished && physics.take()) {
        car.advance(controls.drive(car, touch, game.touch.swipes))
        pack?.advance(car.r, car.s, step)
      }
      const landed = car.jumps > jumps
      if (landed) announce('Landed  ·  ' + car.lastJump.toFixed(1) + ' s', 1.2)
      if (split !== car.splits.length)
        announce('Split ' + (split + 1) + '  ·  ' + clock(car.total), 2.25)
      if (game.escape && penalty !== car.penalty)
        announce(car.penalty - penalty === 2 ? 'Impact' : 'Recovery')
      else if (penalty !== car.penalty)
        announce(
          (car.penalty - penalty === 2 ? 'Impact' : 'Recovery') +
            '  +' +
            (car.penalty - penalty) +
            ' s',
        )
      if (sound) audio?.update(car, car.throttle, game.run?.escape?.pressure)
      const show = playback(bestLine, car.total, rival, true) && Math.abs(rival.s - car.s) > 2.5
      draw(car, dt, false, cameras.current, show ? rival : undefined)
      hud()
      if (game.update) {
        const race = pack?.sample(car.r, car.s, car.time)
        const impact = car.penalty > previousPenalty
        if (!game.escape) capture(tape, car)
        const sliding = car.speed > 8 && car.air < 0.35 && !car.offroad && Math.abs(car.slide) > 1.35
        drift = sliding ? drift + dt : 0
        previousPenalty = car.penalty
        const result = game.update(car.time + lapsTime - game.run.elapsed, {
          detail: race?.detail,
          split: race?.split,
          speed: car.speed,
          distance: laps * finish + car.s,
          offset: game.escape ? car.r - fallLine(car.s) : undefined,
          clearance: game.escape ? car.y - ground(car.s, car.r) : undefined,
          impact,
          // A missed flag costs time without resetting the camera, suspension
          // or dust trail as a roadside recovery would.
          penalty: car.penalty + (pack?.gates.penalty ?? 0),
          action: landed ? 'Air time' : drift >= 0.38 ? 'Drift' : undefined,
          bonus: landed ? Math.round(190 * car.lastJump) : 120,
        })
        const strike = game.run.escape?.strike
        if (strike && !result) car.hitDebris(strike)
        if (drift >= 0.38) drift = 0
        if (result) {
          finishEvent(result.best)
        } else if (car.finished) {
          tape.length = 0
          laps++
          lapsTime += car.time
          previousPenalty = 0
          car = new RallyCar(model)
        }
      } else if (car.finished) pause(true)
    } else if (state === 'ready') draw(car, dt, cameras.current !== 'Hood', cameras.current)
    else if (replayAt >= 0) {
      const end = tape[tape.length - 1][0]
      if (playback(tape, replayAt, replayCar)) {
        const replayView = cameras.current === 'Isometric' ? 'Isometric' : 'Chase'
        draw(replayCar, dt * 0.55, false, replayView, undefined, true)
        replayAt += dt * (end - replayAt < 0.7 ? 0.28 : 0.65)
      } else el('#wl-stop').click()
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
await load()
