import { liveMountain } from './liveMountain.ts'
import {
  mountainCourse,
  snowCourse,
  courses,
  snowLevels,
  type SnowLevel,
} from '../snow/terrain/levels.ts'
import './home.css'
import './chooser.css'
import { rideColor, saveRideColor, paints } from '../game/finishColor.ts'
import { changeMountain } from '../game/rideSetup.ts'
import { mountainPreview } from './mountainPreview.ts'
import { trailNames, trailColors } from '../snow/terrain/trails.ts'
import { difficulty, draw } from '../snow/ui/trailDrawing.ts'
import { readCamera, readStyle, posterURL } from '../shared/art.ts'
import { stylePicker } from './stylePicker.ts'
import './mountain.css'
import { carouselMarkup, homeCarousel } from './homeCarousel.ts'
import { riders, selectedRider, saveRider } from '../game/riders.ts'
import type { Rider } from '../snow/types.ts'
import { showroom } from './showroom.ts'
import { el, setText } from '../shared/dom.ts'
import { query } from '../game/links.ts'
import { equipment } from '../shared/rideIcons.ts'
import { wrapped } from './carousel.ts'

const paths = {
  next: 'm9 5 7 7-7 7',
  close: 'm5 5 14 14M19 5 5 19',
  camera: 'M2 7h5l2-3h6l2 3h5v13H2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  sound: 'M11 4 5 9H2v6h3l6 5zM16 9q3 3 0 6m3-9q6 6 0 12',
  mute: 'M11 4 5 9H2v6h3l6 5zM16 10l5 5m0-5-5 5',
  check: 'm4 12 5 5L20 6',
  reset: 'M3 4v6h6M3.5 10a9 9 0 1 1 1 7',
}
function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`
}
const initial = query.get('home')
let course: SnowLevel = snowCourse(initial) ? initial : 'pass'
let swatch = rideColor(query)
document.body.dataset.page = 'Home'
document.body.innerHTML = `
<div id="scene" aria-hidden="true"></div><div id="veil"></div>
<header>
 <div class="word">
  <img src="./snowshift.svg" alt="">
  <span><span class="snow-initial">S</span>nowshift<span class="tagline">One run. Five art styles.</span></span>
 </div>
 <div class="menu-tools">
  <button id="change-camera" aria-label="Switch camera" aria-keyshortcuts="C">${icon('camera')}<span></span></button>
  <button id="wind" aria-label="Ambient sound" aria-pressed="false">${icon('mute')}</button>
 </div>
</header>
<main>
 <div id="studio" hidden>
  <span id="studio-status" role="status"></span>
  <button id="retry-preview" hidden>Retry 3D preview</button>
 </div>
 <div id="hero">${carouselMarkup}</div>
 <section hidden id="panel" aria-labelledby="panel-name">
  <div class="panel-head"><div><div class="kicker" id="context"></div><h2 id="panel-name">Gear</h2></div><button id="close" aria-label="Back to play">${icon('close')}</button></div>
  <div id="filter">
    <button id="prev-option" aria-label="Previous vehicle">${icon('next')}</button>
    <label><select id="picker" aria-label="Vehicle">${Object.entries(riders)
      .map(([id, rider]) => `<option value="${id}">${rider.name}</option>`)
      .join('')}</select>${icon('next')}</label>
    <button id="next-option" aria-label="Next vehicle">${icon('next')}</button>
  </div>
  <div id="garage">
   <div class="pair"><span>Gear color</span><span aria-live="polite"><strong id="color-name"></strong></span></div>
   <div id="paints" role="group" aria-label="Gear color">${paints.map((x, i) => `<button aria-label="${x.name}" data-paint="${i}" style="--paint:${x.color}">${icon('check')}</button>`).join('')}</div>
   <div class="inspect">
     <label for="orbit">Rotate</label>
     <input type="range" min="-180" max="180" id="orbit" disabled>
     <button id="reset-view" aria-label="Reset camera angle" disabled>${icon('reset')}</button>
   </div>
   <button id="equip" class="launch">Done</button>
  </div>
 </section>
</main>
<dialog id="launch-wait" aria-labelledby="launch-status">
  <div role="status"><span class="kicker">Preparing run</span><h2 id="launch-status"></h2></div>
  <div class="progress" aria-hidden="true"></div>
  <button id="cancel-launch" autofocus>Cancel</button>
</dialog>
<dialog id="trail-picker" aria-labelledby="trail-title">
 <div class="panel-head"><div><div class="kicker">Trail map</div><h2 id="trail-title"></h2></div><button id="plan-close" aria-label="Close trail map">${icon('close')}</button></div>
 <div class="route-plan"><canvas width="440" height="570"></canvas><div id="route-list"></div></div>
 <p>Pick a run to highlight it on your map. You can change course anywhere.</p>
</dialog>
<dialog id="chooser"  aria-labelledby="chooser-title">
 <div class="panel-head"><div><h2 id="chooser-title">Mountains</h2></div>
 <button id="dismiss" aria-label="Back to play">${icon('close')}</button></div>
 <div id="grid"></div>
</dialog>`
const planner = el<HTMLDialogElement>('#trail-picker')
el('#plan-close').onclick = () => planner.close()
el('#plan-trail').onclick = () => {
  if (!mountainCourse(course)) return
  const id = course
  setText(el('#trail-title'), courses[id].name)
  const canvas = planner.querySelector('canvas')!
  const preview = (route = -1) => draw(canvas, id, 0, 0, true, route)
  el('#route-list').replaceChildren(
    ...trailNames[id].map((name, i) => {
      const button = document.createElement('button')
      button.innerHTML = `<b style="background:${trailColors[i]}">${i + 1}</b><span>${name}<small>${difficulty(i)}</small></span>${icon('next')}`
      button.onpointerenter = button.onfocus = () => preview(i)
      button.onclick = () => {
        planner.close()
        mount.launch(i + 1)
      }
      return button
    }),
  )
  preview()
  planner.showModal()
}
const chooser = el<HTMLDialogElement>('#chooser')
const panel = el('#panel')
const picker = el<HTMLSelectElement>('#picker')
const hero = el('#hero')
const stage = showroom(el('#scene'), panel)
const mount = liveMountain(
  () => course,
  () => {
    select(course)
    showSound()
    carousel.home()
  },
)
const setup = mountainPreview(showVehicle, () => carousel.refresh())
const styles = stylePicker(el('#art'), stage.showPoster, () => carousel.refresh())
const wind = el('#wind')
function showSound() {
  const on = mount.sound.enabled
  wind.setAttribute('aria-pressed', String(on))
  wind.setAttribute('aria-label', on ? 'Mute sound' : 'Enable sound')
  wind.innerHTML = icon(on ? 'sound' : 'mute')
}
showSound()
wind.onclick = () => {
  mount.sound.toggle(false)
  showSound()
}

function thumbnails() {
  const style = readStyle(query)
  const camera = readCamera(query)
  return (id: SnowLevel) =>
    `<img src="${posterURL(id, 'tile', style, camera)}" alt="" decoding="async">`
}
function configure() {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-paint]')) {
    const index = Number(button.dataset.paint)
    const active = index === swatch
    button.setAttribute('aria-pressed', String(active))
    button.toggleAttribute('data-equipped', active)
    button.setAttribute('aria-label', paints[index].name + (active ? ', equipped' : ''))
  }
  setText(el('#color-name'), paints[swatch].name)
  const model = picker.value as Rider
  setText(el('#context'), riders[model].role)
  stage.configure(model, swatch)
}
function changeRider() {
  saveRider(query, picker.value)
  configure()
}
picker.onchange = changeRider
function stepOption(delta: number) {
  const count = picker.options.length
  picker.selectedIndex = (picker.selectedIndex + delta + count) % count
  changeRider()
}
el('#prev-option').onclick = () => stepOption(-1)
el('#next-option').onclick = () => stepOption(1)
function gear(open: boolean) {
  document.body.dataset.page = open ? 'Garage' : 'Home'
  panel.hidden = !open
  hero.hidden = open
  if (open) {
    mount.release()
    picker.value = selectedRider(query, course)
    swatch = rideColor(query)
    configure()
    panel.scrollTop = 0
  } else {
    stage.stop()
    select(course)
    carousel.home()
  }
}
function showVehicle() {
  const rider = selectedRider(query, course)
  el('#machine path').setAttribute('d', equipment[rider])
  setText(el('#machine span'), riders[rider].name)
  stage.showPoster(course)
}
function select(id: SnowLevel) {
  if (id !== course) changeMountain(query, course)
  course = id
  if (document.body.dataset.state === 'home') {
    query.set('home', course)
    const search = '?' + query
    if (search !== location.search) history.replaceState(history.state, '', search + location.hash)
  }
  styles.update(course)
  hero.dataset.course = course
  showVehicle()
  setup.report(course)
  carousel.refresh()
}
const play = () => mount.launch()
el('#play').onclick = play
el('#course-list').onclick = () => {
  const tile = thumbnails()
  el('#grid').innerHTML = snowLevels
    .map(
      (id) =>
        `<button data-course="${id}" aria-pressed="${id === course}">
     ${tile(id)}<span><strong>${courses[id].name}</strong><small>${courses[id].sport}</small></span>${icon(id === course ? 'check' : 'next')}</button>`,
    )
    .join('')
  chooser.showModal()
  const active = chooser.querySelector<HTMLButtonElement>('[aria-pressed=true]')
  ;(active ?? el('#grid button')).focus()
}
el('#dismiss').onclick = () => chooser.close()
chooser.onclick = (e) => {
  if (e.target === chooser) chooser.close()
}
chooser.onclose = () => stage.showPoster(course)
chooser.onkeydown = (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || !e.key.startsWith('Arrow')) return
  const grid = el('#grid')
  const items = [...grid.querySelectorAll('button')]
  const columns = items.filter((item) => item.offsetTop === items[0].offsetTop).length
  const step =
    e.key === 'ArrowUp'
      ? -columns
      : e.key === 'ArrowDown'
        ? columns
        : e.key === 'ArrowRight'
          ? 1
          : -1
  e.preventDefault()
  const index = items.indexOf(document.activeElement as HTMLButtonElement)
  items[index < 0 ? 0 : (index + step + items.length) % items.length].focus()
}
el('[data-page=Garage]').onclick = () => gear(true)
el('#equip').onclick = el('#close').onclick = () => gear(false)
function previewFor(target: EventTarget | null) {
  if (!(target instanceof Element)) return
  const id = target.closest<HTMLButtonElement>('button[data-course]')?.dataset.course
  return id && snowCourse(id) ? id : undefined
}
document.addEventListener('pointerover', (e) => {
  if (e.pointerType === 'touch') return
  const id = previewFor(e.target)
  if (id) stage.showPoster(id)
})
document.addEventListener('pointerout', (e) => {
  if (e.pointerType === 'touch' || !previewFor(e.target) || previewFor(e.relatedTarget)) return
  const focus = document.querySelector(':focus-visible')
  stage.showPoster(previewFor(focus) ?? course)
})
document.addEventListener('focusin', (e) => {
  const id = previewFor(e.target)
  if (id && (e.target as Element).matches(':focus-visible')) stage.showPoster(id)
})
document.addEventListener('focusout', (e) => {
  if (previewFor(e.target) && !previewFor(e.relatedTarget)) stage.showPoster(course)
})
chooser.addEventListener('click', (e) => {
  const id = previewFor(e.target)
  if (!id) return
  chooser.close()
  select(id)
})
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-paint]'))
  button.onclick = () => {
    swatch = Number(button.dataset.paint)
    saveRideColor(query, swatch)
    configure()
  }
function available() {
  return !mount.busy() && panel.hidden && !planner.open && !styles.dialog.open && !chooser.open
}
const carousel = homeCarousel(
  setup,
  styles,
  () => course,
  (delta) => select(wrapped(snowLevels, course, delta)),
  play,
  stage.slide,
  available,
  mount.update,
)
addEventListener('keydown', (e) => {
  if (mount.busy() || e.metaKey || e.altKey || e.ctrlKey) return
  if (available()) return carousel.key(e)
  if (panel.hidden) return
  if (e.code === 'Escape') {
    gear(false)
    el('#play').focus()
    return
  }
  const from = e.target as HTMLElement
  if (from instanceof HTMLInputElement || from instanceof HTMLSelectElement) return
  const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
  if (dir) {
    if (from.matches('[data-paint]')) {
      const group = [...from.parentElement!.querySelectorAll('button')]
      const index = group.findIndex((b) => b === from)
      const button = group[(index + dir + group.length) % group.length]
      button.focus()
      button.click()
    } else stepOption(dir)
  }
})
addEventListener('pageshow', (e) => {
  if (!e.persisted) return
  showSound()
  if (panel.hidden) select(course)
  else gear(true)
})
select(course)
document.body.dataset.state = 'home'
