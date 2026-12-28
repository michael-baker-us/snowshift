export function el<E extends HTMLElement = HTMLElement>(selector: string): E {
  const element = document.querySelector<E>(selector)
  if (!element) throw new Error(`Missing UI element ${selector}`)
  return element
}

export function setText(element: HTMLElement, value: string | number) {
  const text = String(value)
  if (element.textContent !== text) element.textContent = text
}

export function onInterrupt(pause: () => void) {
  window.addEventListener('blur', pause)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
}
