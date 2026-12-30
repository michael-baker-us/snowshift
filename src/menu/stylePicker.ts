import './stylePicker.css'
import {
  artStyles,
  posterURL,
  readCamera,
  readStyle,
  saveCamera,
  saveStyle,
  styleOrder,
  type ArtStyle,
  type CameraChoice,
} from '../shared/art.ts'
import { el } from '../shared/dom.ts'
import type { SnowLevel } from '../snow/terrain/levels.ts'
import { query } from '../game/links.ts'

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
      ${styleOrder
        .map(
          (id) => `
        <button data-style="${id}">
          <img alt="" decoding="async" loading="lazy" draggable="false">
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
  const choices = styleOrder.map((id) => {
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
  function picker(side: 'left' | 'right') {
    const suffix = side === 'left' ? 'left' : 'look'
    return `
      <div role="group" aria-label="${side} style">
        <button id="previous-${suffix}" aria-label="Previous style on the ${side}">${arrow}</button>
        <b id="${side === 'left' ? 'current-look' : 'next-look'}" aria-live="polite"></b>
        <button id="following-${suffix}" aria-label="Next style on the ${side}">${arrow}</button>
      </div>`
  }
  dialog.innerHTML = `
    <div class="comparison" aria-hidden="true"></div>
    <div class="divider">${icon('m9 7-5 5 5 5m6-10 5 5-5 5')}</div>
    <input type="range" id="split" aria-label="Reveal left style" autofocus>
    <div class="compare-labels">${picker('left')}${picker('right')}</div>
    <div class="compare-actions">
      <button id="style-apply-left" class="launch"></button>
      <button id="style-close" aria-label="Close comparison">${icon('m6 6 12 12m0-12L6 18')}</button>
      <button id="style-apply" class="launch"></button>
    </div>`
  document.body.append(dialog)
  const split = el<HTMLInputElement>('#split')
  const shots = el('.comparison')
  const labels = [el('#current-look'), el('#next-look')]
  const apply = [el('#style-apply-left'), el('#style-apply')]
  const pair = [active, other]
  function divide() {
    dialog.style.setProperty('--split', split.value + '%')
    split.setAttribute(
      'aria-valuetext',
      `${split.value}% ${artStyles[pair[0]]}, ${100 - split.valueAsNumber}% ${artStyles[pair[1]]}`,
    )
  }
  function preview(side: number, id: ArtStyle) {
    pair[side] = id
    labels[side].textContent = artStyles[id]
    apply[side].textContent = 'Use ' + artStyles[id]
    // Reuse each picture so the current image stays visible while its replacement loads.
    const picture = shots.children[side]
    picture.querySelector('source')!.srcset = posterURL(course, true, id, camera)
    picture.querySelector('img')!.src = posterURL(course, false, id, camera)
    divide()
  }
  for (const [side, controls] of dialog.querySelectorAll('.compare-labels > div').entries()) {
    function step(direction: number) {
      const options = styleOrder.filter((id) => id !== pair[1 - side])
      const index = options.indexOf(pair[side])
      preview(side, options[(index + direction + options.length) % options.length])
    }
    const [previous, next] = controls.querySelectorAll('button')
    previous.onclick = () => step(-1)
    next.onclick = () => step(1)
    apply[side].onclick = () => {
      dialog.close()
      select(pair[side])
    }
  }
  el('#style-open').onclick = () => {
    split.value = '50'
    shots.innerHTML =
      '<picture><source media="(orientation: portrait)"><img alt=""></picture>'.repeat(2)
    preview(0, active)
    preview(1, other)
    dialog.showModal()
  }
  split.oninput = divide
  el('#style-close').onclick = () => dialog.close()
  dialog.onclose = () => {
    if (dialog.open) return
    other = pair[1] === active ? pair[0] : pair[1]
    shots.replaceChildren()
  }
  return { update, dialog, select, setCamera }
}
