import { el } from '../shared/dom.ts'
import { clamp } from '../shared/math.ts'
import { Swipes, type Gesture } from '../shared/swipes.ts'
import type { Course } from './career.ts'
import './touch.css'

const preference = 'wildline.touch'
const arrows = { left: '←', right: '→', up: '↑', down: '↓', center: '•' }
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
  private readonly feedback = document.createElement('div')
  private fade?: Animation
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
    this.feedback.id = 'swipe-cue'
    this.feedback.setAttribute('aria-hidden', 'true')
    document.body.append(this.feedback)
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
    const wasSliding = this.input.slash > 0
    const cue = this.input.move(e.pointerId, e.clientX, e.clientY, this.tricks)
    if (cue) this.signal(cue, e)
    else if (!wasSliding && this.input.slash) {
      this.show(document.body.dataset.vehicle === 'snowmobile' ? 'Drift' : 'Slash', 'slash', e)
    }
  }

  release(e: PointerEvent) {
    const cue = this.input.release(e.pointerId, e.type !== 'pointerup')
    return cue === 'center'
  }

  reset() {
    this.input.reset()
    this.tricks = false
    this.fade?.cancel()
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

  private label(cue: Gesture) {
    if (cue === 'center') return 'Straight'
    const horizontal = cue === 'left' || cue === 'right'
    if (this.tricks) return horizontal ? 'Spin' : 'Flip'
    if (horizontal) return 'Turn'
    if (cue === 'down') return 'Brake'
    const rider = document.body.dataset.vehicle
    return rider === 'skier' || rider === 'snowboarder' ? 'Tuck' : 'Power'
  }

  private signal(cue: Gesture, e: PointerEvent) {
    this.onGesture?.(cue, this.tricks)
    this.show(arrows[cue] + ' ' + this.label(cue), cue, e)
  }

  private show(text: string, cue: string, e: PointerEvent) {
    const node = this.feedback
    node.textContent = text
    node.dataset.gesture = cue
    node.style.left = clamp(e.clientX, 60, innerWidth - 60) + 'px'
    // Keep trick feedback above the rider, including a long swipe
    // across the centre of a portrait screen.
    const ceiling = this.tricks ? innerHeight * 0.37 : innerHeight - 50
    node.style.top = clamp(e.clientY - 70, 54, ceiling) + 'px'
    this.fade?.cancel()
    this.fade = node.animate([{ opacity: 1 }, { opacity: 1, offset: 0.48 }, { opacity: 0 }], 480)
  }
}
