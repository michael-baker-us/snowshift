// Lock the gesture to one axis after a little travel. Releasing a horizontal
// drag can advance one item, even across the first / last boundary.
type Gesture = 'browse' | 'launch' | 'ignore'
export function axis(dx: number, dy: number): Gesture | undefined {
  if (Math.hypot(dx, dy) < 10) return
  if (Math.abs(dx) > Math.abs(dy) * 1.15) return 'browse'
  if (Math.abs(dy) > Math.abs(dx) * 1.15) return dy < 0 ? 'launch' : 'ignore'
}
export function release(gesture: Gesture | undefined, dx: number, dy: number) {
  if (gesture === 'browse' && Math.abs(dx) >= 26) return dx < 0 ? 1 : -1
  if (gesture === 'launch' && dy < -70 && -dy > Math.abs(dx) * 1.35) return 'launch'
  return 0
}
export function wrapped<T>(items: readonly T[], current: T, step: number) {
  return items[(items.indexOf(current) + step + items.length) % items.length]
}

export function bindCarousel(
  active: () => boolean,
  step: (direction: number) => void,
  launch: () => void,
  layer: () => HTMLElement,
  caption: () => HTMLElement,
  canStep: () => boolean,
) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let drag: { id: number; x: number; y: number; axis?: Gesture; surface: HTMLElement } | undefined
  let animation: Animation | undefined
  let titleMotion: Animation | undefined
  let offset = 0
  function translate(x: number) {
    // Grow by exactly the two margins needed for the pan. Neither a
    // moving iframe nor its poster can uncover the page behind it.
    return 'translate3d(' + x + 'px,0,0) scale(' + (1 + (2 * Math.abs(x)) / innerWidth) + ')'
  }
  function settle(surface: HTMLElement, dir = 0) {
    const from = offset
    offset = 0
    surface.style.transform = ''
    animation?.cancel()
    if (reduced.matches) return
    const motion = { duration: dir ? 265 : 160, easing: 'cubic-bezier(.22,.72,.24,1)' }
    if (dir && canStep()) {
      const x = dir * Math.min(innerWidth * 0.022, 22)
      // Live scenes change in place. Pan back to the rider without copying
      // pixels from the GPU or starting another renderer for the animation.
      if (surface.id !== 'scene' && !surface.hasAttribute('data-browsing'))
        animation = surface.animate(
          [{ transform: translate(from || x) }, { transform: translate(0) }],
          motion,
        )
      // Slide just the label. Moving the button over an arrow can steal
      // the next tap, especially when cycling styles in quick succession.
      titleMotion?.cancel()
      titleMotion = caption().animate(
        [
          { transform: 'translateX(' + dir * 18 + 'px)', opacity: 0.35 },
          { transform: translate(0) },
        ],
        motion,
      )
    } else if (from) {
      animation = surface.animate(
        [{ transform: translate(from) }, { transform: translate(0) }],
        motion,
      )
    }
  }
  function cancel() {
    if (drag) settle(drag.surface)
    drag = undefined
  }
  function move(direction: number) {
    cancel()
    step(direction)
    settle(layer(), direction)
  }
  addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return cancel()
    if (!active() || e.button !== 0 || !(e.target instanceof Element)) return
    if (e.target.closest('input, select, a, [inert], button:not(#play, #course-list)')) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, surface: layer() }
    e.target.setPointerCapture(e.pointerId)
  })
  addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return
    if (!active()) return cancel()
    const dx = e.clientX - drag.x
    drag.axis ??= axis(dx, e.clientY - drag.y)
    if (drag.axis !== 'browse' || reduced.matches || !canStep()) return
    animation?.cancel()
    const limit = Math.min(28, innerWidth * 0.04)
    offset = limit * Math.tanh(dx / 100)
    drag.surface.style.transform = translate(offset)
  })
  addEventListener('pointerup', (e) => {
    if (!drag || drag.id !== e.pointerId) return
    if (!active()) return cancel()
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    const result = release(drag.axis ?? axis(dx, dy), dx, dy)
    const { surface } = drag
    drag = undefined
    // A drag starting on the title or launch button can end with a synthetic
    // click on that same control. Consume it only for the current gesture.
    if (result || Math.hypot(dx, dy) > 12) {
      const block = (event: MouseEvent) => event.stopPropagation()
      addEventListener('click', block, { capture: true, once: true })
      window.setTimeout(() => removeEventListener('click', block, true), 0)
    }
    if (result === 'launch') launch()
    else {
      if (result) step(result)
      settle(surface, result)
    }
  })
  addEventListener('pointercancel', cancel)
  addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === drag?.id) cancel()
  })
  addEventListener('blur', cancel)
  addEventListener('pagehide', cancel)
  return move
}
