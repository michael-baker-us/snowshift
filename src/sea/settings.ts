import { el } from '../shared/dom.ts'
import { advanceHour, clockLabel, dayLengths, rateLabel } from '../shared/day.ts'
import type { View } from './render.ts'

export const weather = {
  clear: { storm: 0, fog: 0, hour: 12.5, rain: 0, swell: 0.34 },
  haze: { storm: 0.46, fog: 0.88, hour: 15.2, rain: 0.06, swell: 0.63 },
  storm: { storm: 0.86, fog: 0, hour: 16.6, rain: 0.55, swell: 1.04 },
}

export function bindSettings(view: View, storm: typeof weather.storm, clear = false) {
  const presets = document.querySelectorAll<HTMLButtonElement>('[data-weather]')
  const sliders = (['swell', 'rain', 'zoom'] as const).map((k) => {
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
  const clock = el<HTMLInputElement>('#light')
  const cycle = el<HTMLInputElement>('#cycle')
  cycle.max = String(dayLengths.length - 1)
  function showTime() {
    clock.value = String(Math.floor(view.hour * 60 + 1e-7))
    clock.previousElementSibling!.textContent = clockLabel(view.hour)
  }
  clock.oninput = () => {
    view.hour = clock.valueAsNumber / 60
    clock.previousElementSibling!.textContent = clockLabel(view.hour)
  }
  function showRate() {
    cycle.value = String(view.rate)
    cycle.previousElementSibling!.textContent = rateLabel(view.rate)
  }
  cycle.oninput = () => {
    view.rate = cycle.valueAsNumber
    showRate()
  }
  showRate()
  function refresh() {
    showTime()
    for (const update of sliders) update()
  }
  for (const button of presets) {
    button.setAttribute('aria-pressed', String(button.dataset.weather === (clear ? 'clear' : 'storm')))
    button.onclick = () => {
      for (const p of presets) p.setAttribute('aria-pressed', String(p === button))
      Object.assign(
        view,
        button.dataset.weather === 'storm'
          ? storm
          : weather[button.dataset.weather as keyof typeof weather],
      )
      refresh()
    }
  }
  refresh()
  return (dt: number, open: boolean) => {
    if (!view.rate) return
    view.hour = advanceHour(view.hour, dt, view.rate)
    if (open) showTime()
  }
}
