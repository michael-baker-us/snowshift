import { Swipes, type Gesture } from './swipes.ts'
import './touch.css'

const preference = 'wildline.touch'

// Only the gameplay canvas owns swipe gestures.
export class TouchControls {
  readonly mobile = matchMedia('(pointer: coarse)').matches
  private readonly input: Swipes
  private enabled = false
  tricks = false
  grinding = false
  onGesture?: (cue: Gesture, tricks: boolean) => void

  constructor() {
    this.input = new Swipes()
    if (!this.mobile) return
    this.enabled = true
    try {
      this.enabled = localStorage.getItem(preference) !== 'joystick'
    } catch {
      // Private browsing can still switch modes for this run.
    }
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
    const cue = this.input.move(e.pointerId, e.clientX, e.clientY, this.tricks, this.grinding)
    if (cue) this.onGesture?.(cue, this.input.trick)
  }

  release(e: PointerEvent) {
    const cue = this.input.release(e.pointerId, e.type !== 'pointerup')
    return cue === 'center'
  }

  reset() {
    this.input.reset()
    this.tricks = this.grinding = false
  }

  private render() {
    document.body.dataset.controls = this.enabled ? 'swipes' : 'joystick'
    for (const button of document.querySelectorAll<HTMLElement>('[data-control]'))
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.control === document.body.dataset.controls),
      )
  }
}
