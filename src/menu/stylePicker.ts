import './stylePicker.css'
import {
  artStyles,
  isStyle,
  posterURL,
  readCamera,
  readStyle,
  saveCamera,
  saveStyle,
  type ArtStyle,
  type CameraChoice,
} from '../shared/art.ts'
import { el } from '../shared/dom.ts'
import type { SnowLevel } from '../snow/terrain/levels.ts'
import { query } from '../game/links.ts'

const looks = Object.keys(artStyles).filter(isStyle)
const icon = (path: string) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`
const arrow = icon('m9 5 7 7-7 7')

// Keep the small course shots on Play. Only load a second full-size
// poster when the player previews a style or opens a comparison.
export function stylePicker(
  root: HTMLElement,
  show: (course: SnowLevel, style: ArtStyle) => void,
  onChange: () => void,
) {
  root.innerHTML = `
    <div id="style-list" role="group" aria-label="Art style">
      ${looks
        .map(
          (id) => `
        <button data-style="${id}">
          <img alt="" decoding="async" draggable="false">
          <span>${artStyles[id]}</span>
        </button>`,
        )
        .join('')}
    </div>`
  const list = el('#style-list')
  let course: SnowLevel
  let camera = readCamera(query)
  function setCamera(mode: CameraChoice) {
    saveCamera(mode, query)
    update(course)
    onChange()
  }
  let active = readStyle(query)
  let other: ArtStyle = 'miniature'
  function select(id: ArtStyle) {
    if (active !== id) other = active
    saveStyle(id, query)
    update(course)
    onChange()
  }
  const choices = looks.map((id) => {
    const button = el<HTMLButtonElement>(`[data-style="${id}"]`)
    button.onclick = () => select(id)
    button.onpointerenter = (event) => {
      if (event.pointerType === 'mouse') show(course, id)
    }
    return { id, button, image: button.querySelector('img')! }
  })
  list.onpointerleave = () => show(course, active)

  function update(next: SnowLevel) {
    const previous = camera
    camera = readCamera(query)
    active = readStyle(query)
    if (other === active) other = active === 'miniature' ? 'original' : 'miniature'
    show(next, active)
    for (const { id, button, image } of choices) {
      if (course !== next || camera !== previous) image.src = posterURL(next, 'tile', id, camera)
      button.setAttribute('aria-pressed', String(id === active))
    }
    course = next
  }

  const dialog = document.createElement('dialog')
  dialog.id = 'styles'
  dialog.setAttribute('aria-label', 'Compare art styles')
  dialog.innerHTML = `
    <div class="comparison" aria-hidden="true"></div>
    <div class="divider">${icon('m9 7-5 5 5 5m6-10 5 5-5 5')}</div>
    <input type="range" id="split" aria-label="Reveal selected style" autofocus>
    <div class="compare-labels">
      <div><span><small>Selected</small><b id="current-look"></b></span></div>
      <div>
        <button id="previous-look" aria-label="Previous preview">${arrow}</button>
        <span aria-live="polite"><small>Preview</small><b id="next-look"></b></span>
        <button id="following-look" aria-label="Next preview">${arrow}</button>
      </div>
    </div>
    <div class="compare-actions">
      <button id="style-close">Close</button>
      <button id="style-apply" class="launch"></button>
    </div>`
  document.body.append(dialog)
  const split = el<HTMLInputElement>('#split')
  const shots = el('.comparison')
  function picture(id: ArtStyle) {
    return `<picture>
      <source media="(orientation: portrait)" srcset="${posterURL(course, true, id, camera)}">
      <img src="${posterURL(course, false, id, camera)}" alt="">
    </picture>`
  }
  function divide() {
    dialog.style.setProperty('--split', split.value + '%')
    split.setAttribute(
      'aria-valuetext',
      `${split.value}% ${artStyles[active]}, ${100 - split.valueAsNumber}% ${artStyles[other]}`,
    )
  }
  function preview() {
    shots.querySelector('picture + picture')?.remove()
    shots.insertAdjacentHTML('beforeend', picture(other))
    el('#next-look').textContent = artStyles[other]
    el('#style-apply').textContent = 'Use ' + artStyles[other]
    divide()
  }
  function step(direction: number) {
    const options = looks.filter((id) => id !== active)
    other = options[(options.indexOf(other) + direction + options.length) % options.length]
    preview()
  }
  el('#style-open').onclick = () => {
    el('#current-look').textContent = artStyles[active]
    split.value = '50'
    shots.innerHTML = picture(active)
    preview()
    dialog.showModal()
  }
  split.oninput = divide
  el('#previous-look').onclick = () => step(-1)
  el('#following-look').onclick = () => step(1)
  el('#style-close').onclick = () => dialog.close()
  el('#style-apply').onclick = () => {
    dialog.close()
    select(other)
  }
  dialog.onclose = () => {
    if (!dialog.open) shots.replaceChildren()
  }
  return { update, dialog, select, setCamera }
}
