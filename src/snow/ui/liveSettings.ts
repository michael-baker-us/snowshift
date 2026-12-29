import { el } from '../../shared/dom.ts'
import { weatherIcons } from '../../shared/rideIcons.ts'
import { lightPeriod } from '../atmosphere/day.ts'
import { weatherNames } from '../atmosphere/climate.ts'
import type { GameInput } from '../types.ts'

// Go through the pause controls so links and saved choices stay in sync.
export function bindLiveSettings(input: GameInput) {
  const weather = el<HTMLSelectElement>('#weather')
  const lighting = el<HTMLSelectElement>('#lighting')
  const forecast = el<HTMLButtonElement>('#live-weather')
  const clock = el<HTMLButtonElement>('#live-lighting')
  const icon = forecast.querySelector('path')!

  function cycle(control: HTMLSelectElement) {
    control.selectedIndex = (control.selectedIndex + 1) % control.length
    control.dispatchEvent(new Event('change'))
  }
  function showWeather() {
    icon.setAttribute('d', weatherIcons[input.weather])
    forecast.setAttribute('aria-label', weatherNames[input.weather] + ' · Cycle weather')
  }
  weather.addEventListener('change', showWeather)
  forecast.onclick = () => {
    cycle(weather)
    forecast.blur()
  }
  clock.onclick = () => {
    // The sky can have moved on since the last manual selection.
    lighting.value = lightPeriod(input.hour)
    cycle(lighting)
    clock.blur()
  }
  return showWeather
}
