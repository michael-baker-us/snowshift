import { boatCourse, carCourse, snowCourse } from '../shared/courseKinds.ts'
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
  if (!swipe) {
    if (carCourse(course))
      return 'Drag to steer or use the pad. Pull down to brake. Release for auto throttle.'
    if (boatCourse(course))
      return 'Drag to steer. Slide up or down to set power. In Orbit, steer on the rudder scale.'
    if (course === 'glacier')
      return 'Drag to steer. Slide up for power or down to brake. Hold down to reverse.'
    if (snowCourse(course))
      return 'Drag to carve. Lift to glide. Tap to point downhill.\n↑ Speed · ↓ Brake · Second thumb for speed'
    return 'Drag to steer. Slide up for speed or down to brake. Use a second thumb for speed.'
  }
  const turn = 'Flick sideways to steer. Swipe farther for a tighter turn. Tap to straighten.\n'
  if (carCourse(course)) return turn + 'Auto throttle · ↑ Full power · ↓ Brake'
  if (boatCourse(course))
    return turn + '↑ More power · ↓ Less power\nIn Orbit, steer on the rudder scale.'
  if (course === 'surf') return turn + '↑ Pump for speed · ↓ Stall'
  if (course === 'glacier') return turn + '↑ Full power · ↓ Brake and hold to reverse'
  return 'Swipe to carve. Lift to glide on that line. Tap to point downhill.\n↑ Hold speed · ↓ Brake'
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
    this.input = new Swipes(snowCourse(course) ? 'carve' : 'flick')
    if (!this.mobile) return
    this.enabled = true
    try {
      this.enabled = localStorage.getItem(preference) !== 'joystick'
    } catch {
      // Private browsing can still switch modes for this run.
    }
    el(carCourse(course) ? 'dialog #help' : 'dialog .row').insertAdjacentHTML(
      carCourse(course) ? 'afterbegin' : 'afterend',
      choice + '<div class="touch-help"></div>',
    )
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
    const canvas = el('canvas')
    const move = (e: PointerEvent) => {
      const cue = this.input.move(e.pointerId, e.clientX, e.clientY, this.tricks)
      if (cue) this.signal(cue, e)
    }
    const end = (e: PointerEvent) => {
      if (e.type === 'pointerup') move(e)
      const cue = this.input.release(e.pointerId, e.type !== 'pointerup')
      if (cue) this.signal(cue, e)
    }
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)
    canvas.addEventListener('lostpointercapture', end)
    this.render()
  }

  get swipes() {
    return this.enabled ? this.input : undefined
  }

  press(e: PointerEvent, sensitivity: number) {
    if (!this.enabled) return false
    if (
      e.button === 0 &&
      this.input.press(e.pointerId, e.clientX, e.clientY, innerWidth, innerHeight, sensitivity)
    )
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    return true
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
    for (const hint of document.querySelectorAll('.touch-help'))
      hint.textContent = help(this.course, this.enabled)
  }

  private label(cue: Gesture) {
    if (cue === 'center') return 'Straight'
    const horizontal = cue === 'left' || cue === 'right'
    if (this.tricks) return horizontal ? 'Spin' : 'Flip'
    if (horizontal) return 'Turn'
    if (boatCourse(this.course)) return 'Power'
    if (this.course === 'surf') return cue === 'down' ? 'Stall' : 'Pump'
    if (cue === 'down') return 'Brake'
    const rider = document.body.dataset.vehicle
    return rider === 'skier' || rider === 'snowboarder' ? 'Tuck' : 'Power'
  }

  private signal(cue: Gesture, e: PointerEvent) {
    this.onGesture?.(cue, this.tricks)
    const node = this.feedback
    node.textContent = arrows[cue] + ' ' + this.label(cue)
    node.dataset.gesture = cue
    node.style.left = clamp(e.clientX, 60, innerWidth - 60) + 'px'
    node.style.top = clamp(e.clientY - 70, 54, innerHeight - 50) + 'px'
    this.fade?.cancel()
    this.fade = node.animate([{ opacity: 1 }, { opacity: 1, offset: 0.48 }, { opacity: 0 }], 480)
  }
}
