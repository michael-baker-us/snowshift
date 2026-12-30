import './homeCarousel.css'
import { el, setText } from '../shared/dom.ts'
import { lightIcons, styleIcons, weatherIcons } from '../shared/rideIcons.ts'
import { artStyles, cameraOptions, readCamera, readStyle, styleOrder } from '../shared/art.ts'
import { courses, mountainCourse, snowLevels, type SnowLevel } from '../snow/terrain/levels.ts'
import { query } from '../game/links.ts'
import { bindCarousel, wrapped } from './carousel.ts'
import type { mountainPreview, Section } from './mountainPreview.ts'
import type { stylePicker } from './stylePicker.ts'

const groups = {
  mountain: ['Mountain', 'M1.5 19.5 9.5 4l8 15.5H1.5Zm11-10 3-4 7 14h-5M6.5 10l3 2 2-1.5 2 1.5'],
  rider: [
    'Rider',
    'M3 14C2 6 7 3 12 3c7 0 10 5 10 11l-12 1v3q0 3-3 2l-3-2ZM22 10l-11 1-1 4M3 9l8 2',
  ],
  weather: ['Weather', weatherIcons.variable],
  time: ['Time', lightIcons.dawn],
  style: ['Style', styleIcons.original],
}
type Category = keyof typeof groups
const live = (id: Category): id is Section => id === 'rider' || id === 'weather' || id === 'time'
const arrow = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>'
const keys = Object.keys(groups) as (keyof typeof groups)[]

export const carouselMarkup = `
  <div id="wheel" data-category="mountain">
    <section id="readout" aria-label="Current selection" aria-roledescription="carousel">
      <button id="previous-course">${arrow}</button>
      <div id="caption" role="group" aria-live="polite" aria-atomic="true">
        <div class="eyebrow"><span id="terrain"></span>
          <button id="back-mountain" hidden>${arrow}<span></span></button>
          <span id="marks" aria-hidden="true"></span>
        </div>
        <h1><button id="course-list" aria-haspopup="dialog"><span></span>${arrow}</button><span id="option-name" hidden></span></h1>
        <div id="overview">
          <span id="machine"><svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg><span></span></span>
          <span id="report"></span>
          <span id="look"><svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg><span></span></span>
        </div>
      </div>
      <button id="next-course">${arrow}</button>
    </section>
    <div id="choices" hidden>
      <section id="art" aria-label="Art style" hidden></section>
    </div>
    <div id="wheel-actions">
      <button id="style-open" aria-haspopup="dialog" hidden>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2v20M8 5H3v14h5M16 5h5v14h-5"/></svg>Compare
      </button>
      <button id="plan-trail" aria-haspopup="dialog" aria-label="Trail map">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 5l6-2 8 3 6-2v15l-6 2-8-3-6 2zM8 3v15m8-12v15"/></svg>Trail map
      </button>
      <button data-page="Garage" hidden>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3q-4 6-8 0Z"/></svg>Gear
      </button>
      <button class="launch" id="play">
        <strong>Drop in</strong><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 5 7 7-7 7M13 5l7 7-7 7"/></svg>
      </button>
    </div>
    <div id="categories" role="group" aria-label="Customize your ride">
      ${keys.map((id) => `<button data-category="${id}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${groups[id][1]}"/></svg>${groups[id][0]}</button>`).join('')}
    </div>
  </div>`

export function homeCarousel(
  setup: ReturnType<typeof mountainPreview>,
  styles: ReturnType<typeof stylePicker>,
  level: () => SnowLevel,
  cycle: (direction: number) => void,
  play: () => void,
  slide: (dir: number) => void,
  active: () => boolean,
  update: (editing: boolean, angle?: number) => void,
) {
  const wheel = el('#wheel')
  const previous = el<HTMLButtonElement>('#previous-course')
  const next = el<HTMLButtonElement>('#next-course')
  const caption = el('#caption')
  const tabs = keys.map((id) => el('#categories [data-category=' + id + ']'))
  let category: Category = 'mountain'
  const back = el('#back-mountain')
  const camera = el('#change-camera')
  const compare = el('#style-open')

  function summary() {
    const course = level()
    if (live(category)) return setup.current()
    if (category === 'style') {
      const look = readStyle(query)
      return { name: artStyles[look], index: styleOrder.indexOf(look), count: styleOrder.length }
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
    const mountain = category === 'mountain'
    const label = groups[category][0]
    setText(el('#terrain'), course.sport)
    setText(el('#play strong'), level() === 'prism' || level() === 'crown' ? 'Race' : 'Drop in')
    const art = readStyle(query)
    setText(el('#look span'), artStyles[art])
    el('#look path').setAttribute('d', styleIcons[art])
    el('#categories [data-category=style] path').setAttribute('d', styleIcons[art])
    const view = readCamera(query)
    setText(el('#change-camera span'), view)
    setText(el('#course-list span'), course.name)
    el('#course-list').setAttribute('aria-label', course.name + ', choose a mountain')
    setText(el('#back-mountain span'), course.name)
    back.setAttribute('aria-label', 'Back to mountain selection, ' + course.name)
    setText(el('#option-name'), name)
    el('#plan-trail').hidden = !mountain || !mountainCourse(level())
    camera.setAttribute(
      'aria-label',
      view + ' camera. Switch to ' + wrapped(cameraOptions, view, 1),
    )
    camera.setAttribute('aria-pressed', String(view === 'Isometric'))
    update(live(category), category === 'rider' ? setup.angle : undefined)
    const marks = el('#marks')
    const number = (n: number) => String(n).padStart(2, '0')
    setText(marks, number(index + 1) + ' / ' + number(count))
    caption.setAttribute('aria-label', label + ', ' + name + ', ' + (index + 1) + ' of ' + count)
    previous.disabled = next.disabled = count <= 1
    previous.setAttribute('aria-label', 'Previous ' + label.toLowerCase())
    next.setAttribute('aria-label', 'Next ' + label.toLowerCase())
  }
  function choose(id: Category) {
    const previous = category
    category = id
    wheel.dataset.category = id
    for (const [i, tab] of tabs.entries()) tab.setAttribute('aria-pressed', String(keys[i] === id))
    const mountain = id === 'mountain'
    el('#terrain').hidden = el('#overview').hidden = el('#course-list').hidden = !mountain
    el('#choices').hidden = el('#option-name').hidden = back.hidden = mountain
    el('#art').hidden = compare.hidden = id !== 'style'
    el('.sky-panel').hidden = !live(id)
    el('#sky-reset').hidden = id !== 'weather' && id !== 'time'
    el('[data-page=Garage]').hidden = id !== 'rider'
    if (live(id)) {
      if (live(previous)) setup.changeSection(id)
      else setup.open(level(), id)
    }
    refresh()
  }
  for (const [i, tab] of tabs.entries())
    tab.onclick = () => choose(category === keys[i] ? 'mountain' : keys[i])
  back.onclick = () => choose('mountain')
  camera.onclick = () => styles.setCamera(wrapped(cameraOptions, readCamera(query), 1))
  function step(direction: number) {
    if (!live(category)) slide(direction)
    if (category === 'mountain') cycle(direction)
    else if (category === 'style') styles.select(wrapped(styleOrder, readStyle(query), direction))
    else setup.step(direction)
  }
  const move = bindCarousel(
    active,
    step,
    play,
    () =>
      document.querySelector<HTMLElement>('#mountain[data-live]:not([data-browsing])') ??
      el('#scene'),
    () => el(category === 'mountain' ? '#course-list span' : '#option-name'),
    () => !previous.disabled,
  )
  previous.onclick = () => move(-1)
  next.onclick = () => move(1)
  function key(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      move(e.key === 'ArrowRight' ? 1 : -1)
    } else if (e.key === 'Escape') {
      choose('mountain')
    } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.target === document.body)) {
      e.preventDefault()
      if (!e.repeat) play()
    } else if (e.code === 'KeyC' && !e.repeat) {
      styles.setCamera(wrapped(cameraOptions, readCamera(query), 1))
    }
  }
  choose('mountain')
  return { refresh, key, home: () => choose('mountain') }
}
