import './stylePicker.css'
import {
  artStyles,
  cameraOptions,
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
const paths: Record<ArtStyle, string> = {
  original: 'M2 20 9 6l5 9 3-5 5 10H2ZM6 12l3 1 2-2M17 4a2 2 0 1 1 0 4 2 2 0 1 1 0-4',
  painterly: 'M8 13 18 3q3-2 3 1l-8 11M9 12c-6-1-4 6-7 7 7 3 11 0 10-4Z',
  pixel: 'M3 4h7v7H3zM14 2h4v4h-4zM17 9h4v4h-4zM3 15h7v6H3zM14 16h5v5h-5z',
  poly: 'M2 12 12 5l10 7-10 7zM7 8.5l10 7m-10 0 10-7M2 16l10 7 10-7',
  miniature: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
}
const icon = (path: string) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`
const check = icon('m4 12 5 5L20 6')
const arrow = icon('m9 5 7 7-7 7')

const viewIcons = [
  'M2 7h5l2-3h6l2 3h5v13H2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  'M12 2 2 8l10 6 10-6zM2 12l10 6 10-6M2 16l10 6 10-6',
]

// Keep the small course shots on Play. Only load a second full-size
// poster when the player previews a style or opens a comparison.
export function stylePicker(
  root: HTMLElement,
  show: (course: SnowLevel, style: ArtStyle) => void,
  onChange: () => void,
) {
  root.innerHTML = `
    <div class="art-heading">
      <h2 id="art-title">Art style</h2>
      <div id="camera-options" role="group" aria-label="Starting camera">
        ${cameraOptions.map((mode, i) => `<button data-camera="${mode.toLowerCase()}" aria-label="${mode} camera">${icon(viewIcons[i])}${mode}</button>`).join('')}
      </div>
      <button id="style-open" aria-haspopup="dialog">${icon('M12 2v20M8 5H3v14h5M16 5h5v14h-5')}Compare</button>
    </div>
    <div id="style-list" role="group" aria-labelledby="art-title">
      ${looks
        .map(
          (id) => `
        <button data-style="${id}">
          <img alt="" decoding="async" draggable="false">
          <span>${icon(paths[id])}${artStyles[id]}</span>
          <i>${check}</i>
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
  const cameras = cameraOptions.map((mode) => {
    const button = el<HTMLButtonElement>(`[data-camera="${mode.toLowerCase()}"]`)
    button.onclick = () => setCamera(mode)
    return { mode, button }
  })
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
    for (const { mode, button } of cameras)
      button.setAttribute('aria-pressed', String(mode === camera))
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
