import './style.css'
import markup from './cockpit.html?raw'
import { el, setText } from '../shared/dom.ts'
import { clamp } from '../shared/math.ts'
import { rallyView } from './render.ts'
import { RallyCar, clock, step } from './drive.ts'
import { nextNote, finish } from './stage.ts'
import { engine } from './audio.ts'

document.title = 'Copper Ridge · Downhill Rally'
document.body.innerHTML = markup
for (const svg of document.querySelectorAll('svg')) svg.setAttribute('viewBox', '0 0 24 24')
const canvas = el<HTMLCanvasElement>('#race')
const dialog = el<HTMLDialogElement>('dialog')
const touch = matchMedia('(pointer:coarse)').matches
const keys = new Set<string>()
let car = new RallyCar()
let state: 'loading' | 'ready' | 'running' | 'paused' | 'finished' = 'loading'
let hood = false,
  sound = false,
  audio: ReturnType<typeof engine> | undefined
let previous = 0,
  accumulator = 0,
  notice = '',
  until = 0
let pointer: number | undefined,
  anchor = 0,
  steer = 0
const key = 'downhill.copper-ridge.v1'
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
  pointer = undefined
  steer = 0
  keys.clear()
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
  car = new RallyCar()
  accumulator = until = 0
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
  announce('Back on road  +4 s')
}
el('#start').onclick = el('#restart').onclick = start
el('#pause').onclick = () => pause()
el('#resume').onclick = resume
el('#recover').onclick = recover
el('#camera').onclick = () => {
  hood = !hood
  el('#camera').setAttribute('aria-pressed', String(hood))
}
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
addEventListener('blur', () => pause())
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
addEventListener('keydown', (e) => {
  if (e.repeat || state === 'loading') return
  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault()
    if (state === 'paused') resume()
    else pause()
    return
  }
  if (e.code === 'KeyR') {
    start()
    return
  }
  if (dialog.open) return
  if (e.code === 'KeyM') el('#sound').click()
  if (e.code === 'KeyC') el('#camera').click()
  if (e.code === 'KeyF') recover()
  if (state === 'ready' && ['ArrowUp', 'KeyW', 'Enter', 'Space'].includes(e.code)) {
    e.preventDefault()
    start()
  }
  if (e.code === 'Space') e.preventDefault()
  keys.add(e.code)
})
addEventListener('keyup', (e) => keys.delete(e.code))
canvas.onpointerdown = (e) => {
  if (pointer !== undefined || state !== 'running') return
  canvas.setPointerCapture(e.pointerId)
  pointer = e.pointerId
  anchor = e.clientX
}
canvas.onpointermove = (e) => {
  if (pointer !== e.pointerId) return
  const range = Math.min(96, innerWidth * 0.19)
  steer = clamp((e.clientX - anchor) / range, -1, 1)
  anchor = e.clientX - steer * range
}
canvas.onlostpointercapture = (e) => {
  if (pointer === e.pointerId) {
    steer = 0
    pointer = undefined
  }
}
for (const id of ['brake', 'slide']) {
  const button = el('#' + id)
  button.onpointerdown = (e) => {
    button.setPointerCapture(e.pointerId)
    button.classList.add('held')
  }
  button.onlostpointercapture = () => button.classList.remove('held')
}
const held = (a: string, b: string) => Number(keys.has(a) || keys.has(b))
const input = { gas: 0, brake: 0, hand: false, steer: 0 }
function controls() {
  input.brake = el('#brake').classList.contains('held') ? 1 : held('KeyS', 'ArrowDown')
  input.gas = input.brake ? 0 : touch || pointer !== undefined ? 1 : held('KeyW', 'ArrowUp')
  input.hand = keys.has('Space') || el('#slide').classList.contains('held')
  input.steer = clamp(steer + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'), -1, 1)
}
function hud() {
  const note = nextNote(car.s)
  setText(el('#speed'), Math.round(car.speed * 3.6))
  setText(el('#gear'), car.gear)
  el('#revs i').style.width = car.rpm / 81 + '%'
  el('#revs i').style.background = car.rpm > 7060 ? '#ff561c' : 'white'
  el('#steer i').style.transform = 'translateX(' + steer * 29 + 'px)'
  setText(el('#time'), clock(car.total))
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
  setText(
    el('#message'),
    car.time < until
      ? notice
      : car.offroad
        ? 'Off road'
        : car.time < 3 && !touch
          ? 'W / ↑  Accelerate  ·  A / D  Steer'
          : '',
  )
}
async function load() {
  const draw = await rallyView(canvas)
  if (Number.isFinite(best)) setText(el('#record'), 'Best  ' + clock(best))
  draw(car, 0, true, false)
  change('ready')
  function frame(now: number) {
    const dt = clamp((now - previous) / 1000, 0, 0.08)
    previous = now
    if (state === 'running') {
      controls()
      const penalty = car.penalty,
        split = car.splits.length
      accumulator += dt
      while (accumulator >= step && !car.finished) {
        car.advance(input)
        accumulator -= step
      }
      if (split !== car.splits.length)
        announce('Split ' + (split + 1) + '  ·  ' + clock(car.total), 2.25)
      if (penalty !== car.penalty)
        announce(
          (car.penalty - penalty === 2 ? 'Impact' : 'Recovery') +
            '  +' +
            (car.penalty - penalty) +
            ' s',
        )
      if (sound) audio?.update(car, input.gas)
      draw(car, dt, false, hood)
      hud()
      if (car.finished) pause(true)
    } else if (state === 'ready') draw(car, dt, !hood, hood)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
load().catch((error) => {
  console.error(error)
  const tip = el('#loading')
  tip.textContent = 'Tap to retry with WebGL'
  tip.onclick = () => location.replace('?level=rally&webgl')
})
