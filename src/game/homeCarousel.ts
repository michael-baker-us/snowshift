import './homeCarousel.css'
import { el, setText } from '../shared/dom.ts'
import { artStyles, cameraOptions, isStyle, readCamera, readStyle } from '../shared/art.ts'
import { courses, snowLevels, type SnowLevel } from '../snow/levels.ts'
import { query } from './links.ts'
import { bindCarousel, wrapped } from './carousel.ts'
import type { mountainPreview, Section } from './mountainPreview.ts'
import type { stylePicker } from './stylePicker.ts'

const groups = {
  mountain: ['Mountain', 'M1 20 10 4l4.4 7.8L17 8l6 12H1ZM6 11l3 2 2-2 4 3'],
  rider: [
    'Rider',
    'M3 14C2 6 7 3 12 3c7 0 10 5 10 11l-12 1v3q0 3-3 2l-3-2ZM22 10l-11 1-1 4M3 9l8 2',
  ],
  weather: [
    'Weather',
    'M7 19h10a4 4 0 1 0 0-8 5.5 5.5 0 0 0-10 1 3.5 3.5 0 0 0 0 7M4 10a4.5 4.5 0 0 1 7-5M7 1v1M1 7h1M2 2l1 1',
  ],
  time: ['Time', 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3.5 2'],
  style: ['Style', 'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5'],
  camera: ['Camera', 'M2 7h5l2-3h6l2 3h5v13H2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0'],
}
type Category = keyof typeof groups
const live = (id: Category): id is Section => id === 'rider' || id === 'weather' || id === 'time'
const arrow = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>'
const keys = Object.keys(groups) as Category[]
const looks = Object.keys(artStyles).filter(isStyle)

export const carouselMarkup = `
  <div id="wheel" data-category="mountain">
    <section id="readout" aria-label="Current selection" aria-roledescription="carousel">
      <button id="previous-course">${arrow}</button>
      <div id="caption" aria-live="polite" aria-atomic="true">
        <div id="discipline"></div>
        <h1></h1>
        <div id="marks" aria-hidden="true"></div>
      </div>
      <button id="next-course">${arrow}</button>
    </section>
    <div id="choices">
      <div id="overview">
        <button id="course-list" aria-haspopup="dialog"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12"/></svg><span id="position"></span></button>
        <button id="machine"><span></span></button>
        <button id="report"></button>
      </div>
      <section id="art" aria-label="Art style and camera" hidden></section>
    </div>
    <div id="categories" role="group" aria-label="Choose what to swipe">
      ${keys.map((id) => `<button data-category="${id}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${groups[id][1]}"/></svg>${groups[id][0]}</button>`).join('')}
    </div>
    <div id="wheel-actions">
      <button id="plan-trail" aria-haspopup="dialog" title="Trail map" aria-label="Trail map">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 5l6-2 8 3 6-2v15l-6 2-8-3-6 2zM8 3v15m8-12v15"/></svg><span>Trail map</span>
      </button>
      <button class="launch" id="play"><strong></strong><small hidden></small><span>Swipe up <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 17 7-7 7 7M5 11l7-7 7 7"/></svg></span></button>
    </div>
  </div>`

export function homeCarousel(
  setup: ReturnType<typeof mountainPreview>,
  styles: ReturnType<typeof stylePicker>,
  level: () => SnowLevel,
  cycle: (direction: number) => void,
  play: () => void,
  slide: (dir: number, offset: number) => void,
  active: () => boolean,
) {
  const wheel = el('#wheel')
  const previous = el<HTMLButtonElement>('#previous-course')
  const next = el<HTMLButtonElement>('#next-course')
  const caption = el('#caption')
  const tabs = keys.map((id) => el('#categories [data-category=' + id + ']'))
  let category: Category = 'mountain'
  let lastBase: Category = 'mountain'

  function summary() {
    const course = level()
    if (live(category)) return setup.current()
    if (category === 'style') {
      const look = readStyle(query)
      return { name: artStyles[look], index: looks.indexOf(look), count: looks.length }
    }
    if (category === 'camera') {
      const camera = readCamera(query)
      return { name: camera, index: cameraOptions.indexOf(camera), count: cameraOptions.length }
    }
    return {
      name: courses[course].name,
      index: snowLevels.indexOf(course),
      count: snowLevels.length,
    }
  }
  function refresh() {
    const { name, index, count } = summary()
    const course = courses[level()]
    const label = groups[category][0]
    const kicker =
      category === 'mountain'
        ? course.sport
        : count === 1
          ? 'Snowmobile only'
          : live(category)
            ? label
            : course.name + ' · ' + label
    setText(el('#discipline'), kicker)
    setText(el('h1'), name)
    caption.toggleAttribute('data-long', name.length > 12)
    const marks = el('#marks')
    const key = index + '/' + count
    if (marks.dataset.key !== key) {
      marks.dataset.key = key
      marks.innerHTML =
        count < 2
          ? ''
          : Array.from({ length: count }, (_, i) =>
              i === index ? '<i class="on"></i>' : '<i></i>',
            ).join('')
    }
    caption.setAttribute('aria-label', label + ', ' + name + ', ' + (index + 1) + ' of ' + count)
    previous.disabled = next.disabled = count <= 1
    previous.setAttribute('aria-label', 'Previous ' + label.toLowerCase())
    next.setAttribute('aria-label', 'Next ' + label.toLowerCase())
  }
  function choose(id: Category): void {
    if (setup.dialog.open && !live(id)) return setup.apply(() => choose(id))
    category = id
    wheel.dataset.category = id
    for (const [i, tab] of tabs.entries()) tab.setAttribute('aria-pressed', String(keys[i] === id))
    el('#overview').hidden = id !== 'mountain'
    el('#art').hidden = id !== 'style' && id !== 'camera'
    el('#wheel-actions').hidden = live(id)
    if (live(id)) {
      if (setup.dialog.open) setup.changeSection(id)
      else setup.open(level(), id)
    } else lastBase = id
    refresh()
  }
  for (const [i, tab] of tabs.entries()) tab.onclick = () => choose(keys[i])
  el('#machine').onclick = () => choose('rider')
  el('#report').onclick = (e) =>
    choose((e.target as Element).closest('span:first-child') ? 'time' : 'weather')
  function step(direction: number, offset: number) {
    if (!live(category)) slide(direction, offset)
    if (category === 'mountain') cycle(direction)
    else if (category === 'style') styles.select(wrapped(looks, readStyle(query), direction))
    else if (category === 'camera')
      styles.setCamera(wrapped(cameraOptions, readCamera(query), direction))
    else setup.step(direction)
  }
  function launch() {
    if (setup.dialog.open) {
      setup.accept()
      // The browser can restore this same document on Back.
      choose('mountain')
    }
    play()
  }
  const move = bindCarousel(
    active,
    step,
    launch,
    () => (setup.dialog.open ? el('.sky-view') : el('#scene')),
    caption,
    () => !previous.disabled,
  )
  previous.onclick = () => move(-1)
  next.onclick = () => move(1)
  function key(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      move(e.key === 'ArrowRight' ? 1 : -1)
    } else if (e.key === 'Escape' && !setup.dialog.open) {
      choose('mountain')
    } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.target === document.body)) {
      e.preventDefault()
      if (!e.repeat) launch()
    } else if (e.code === 'KeyC' && !setup.dialog.open && !e.repeat) {
      styles.setCamera(wrapped(cameraOptions, readCamera(query), 1))
    }
  }
  choose('mountain')
  return { refresh, key, home: () => choose('mountain'), restore: () => choose(lastBase) }
}
