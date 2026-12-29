import { el } from './dom.ts'

// The controls remain usable when browser storage is disabled.
export function remember(control: HTMLInputElement | HTMLSelectElement, scope = '') {
  const key = 'downhill.' + scope + control.id
  try {
    const saved = localStorage.getItem(key)
    if (
      saved !== null &&
      (!(control instanceof HTMLSelectElement) ||
        Array.from(control.options).some((option) => option.value === saved))
    )
      control.value = saved
  } catch {
    // Keep the HTML default.
  }
  control.addEventListener('change', () => {
    try {
      localStorage.setItem(key, control.value)
    } catch {
      // Keep the selection for this session.
    }
  })
}

export function savedSlider(id: string, update: (value: number) => void) {
  const slider = el<HTMLInputElement>('#' + id)
  remember(slider)
  slider.oninput = () => update(slider.valueAsNumber)
  update(slider.valueAsNumber)
}
