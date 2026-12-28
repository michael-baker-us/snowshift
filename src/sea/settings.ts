import { el } from '../shared/dom.ts'
import type { View } from './render.ts'

export const weather = {
  clear: { storm: 0, fog: 0, light: 0.96, rain: 0, swell: 0.34 },
  haze: { storm: 0.46, fog: 0.88, light: 0.68, rain: 0.06, swell: 0.63 },
  storm: { storm: 0.86, fog: 0, light: 0.61, rain: 0.55, swell: 1.04 },
}

export function bindSettings(view: View) {
  const presets = document.querySelectorAll<HTMLButtonElement>('[data-weather]')
  const sliders = (['swell', 'rain', 'light', 'zoom'] as const).map((k) => {
    const slider = el<HTMLInputElement>('#' + k)
    const update = () => {
      slider.value = String(Math.round(view[k] * 100))
      slider.previousElementSibling!.textContent =
        k === 'swell' || k === 'zoom' ? view[k].toFixed(2) + '×' : slider.value + '%'
    }
    slider.oninput = () => {
      view[k] = slider.valueAsNumber / 100
      if (k !== 'zoom') for (const button of presets) button.setAttribute('aria-pressed', 'false')
      update()
    }
    return update
  })
  function refresh() {
    for (const update of sliders) update()
  }
  for (const button of presets)
    button.onclick = () => {
      for (const p of presets) p.setAttribute('aria-pressed', String(p === button))
      Object.assign(view, weather[button.dataset.weather as keyof typeof weather])
      refresh()
    }
  refresh()
}
