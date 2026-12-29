import { el } from '../shared/dom.ts'
import { Swipes, type Gesture } from '../shared/swipes.ts'
import type { Course } from './career.ts'
import './touch.css'

const preference = 'wildline.touch'
const choice = `<div class="touch-choice" role="group" aria-label="Touch controls">
  <button type="button" data-control="swipes">Swipes</button>
  <button type="button" data-control="joystick">Joystick</button>
</div>`

function help(course: Course, swipe: boolean) {
  const steer = swipe ? 'Swipe' : 'Drag'
  const hook = steer + ' sideways, then hook down to slide.'
  if (course === 'glacier') return hook + '\n↑ Power · ↓ Brake · Hold ↓ to reverse'
  return (
    hook +
    '\n↑ Speed · ↓ Brake · Angle ↓ to pick a side.' +
    '\nHold, then swipe ↑ to jump.' +
    '\nIn air, ' +
    steer.toLowerCase() +
    ' to spin or flip. Hold to grab.'
  )
}

// Shared by briefings, pause sheets and free roam. Desktop keeps its mouse
// and keyboard input. The gameplay canvas alone owns swipe gestures.
export class TouchControls {
  readonly mobile = matchMedia('(pointer: coarse)').matches
  private readonly course: Course
  private readonly input: Swipes
  private enabled = false
  tricks = false
  onGesture?: (cue: Gesture, tricks: boolean) => void

  constructor(course: Course) {
    this.course = course
    this.input = new Swipes()
    if (!this.mobile) return
    this.enabled = true
    try {
      this.enabled = localStorage.getItem(preference) !== 'joystick'
    } catch {
      // Private browsing can still switch modes for this run.
    }
    el('#controls').insertAdjacentHTML('afterbegin', choice + '<div class="touch-help"></div>')
    document.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('[data-control]')
      if (!button) return
      this.reset()
      this.enabled = button.dataset.control === 'swipes'
      this.render()
      try {
        localStorage.setItem(preference, button.dataset.control!)
      } catch {
        // Continue with the in-memory choice.
      }
    })
    this.render()
  }

  get swipes() {
    return this.enabled ? this.input : undefined
  }

  move(e: PointerEvent) {
    const cue = this.input.move(e.pointerId, e.clientX, e.clientY, this.tricks)
    if (cue) this.onGesture?.(cue, this.tricks)
  }

  release(e: PointerEvent) {
    const cue = this.input.release(e.pointerId, e.type !== 'pointerup')
    return cue === 'center'
  }

  reset() {
    this.input.reset()
    this.tricks = false
  }

  briefing() {
    if (!this.mobile) return
    el('.wl-start').insertAdjacentHTML('afterbegin', choice + '<p class="touch-help"></p>')
    this.render()
  }

  private render() {
    document.body.dataset.controls = this.enabled ? 'swipes' : 'joystick'
    for (const button of document.querySelectorAll<HTMLElement>('[data-control]'))
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.control === document.body.dataset.controls),
      )
    for (const hint of document.querySelectorAll('.touch-help')) {
      hint.textContent = help(this.course, this.enabled)
      if (this.course !== 'glacier') {
        const stance = document.createElement('span')
        stance.className = 'stance-hint'
        stance.textContent = ' · Double-tap to switch stance'
        hint.prepend('Tap for downhill', stance, '\n')
        const landing = document.createElement('span')
        landing.className = 'stance-hint'
        landing.textContent = '\nTap in the air to change your landing stance.'
        hint.append(landing)
      }
    }
  }
}
