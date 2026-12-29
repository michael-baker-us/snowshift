import { riders } from '../../game/riders.ts'
import { el } from '../../shared/dom.ts'
import { equipment, weatherIcons } from '../../shared/rideIcons.ts'
import { lightPeriod } from '../atmosphere/day.ts'
import { weatherNames } from '../atmosphere/climate.ts'
import type { GameInput } from '../types.ts'

// Go through the pause controls so links and saved choices stay in sync.
export function bindLiveSettings(input: GameInput) {
  function bindCycle(name: 'weather' | 'lighting' | 'rider') {
    const control = el<HTMLSelectElement>('#' + name)
    const button = el<HTMLButtonElement>('#live-' + name)
    button.onclick = () => {
      // The sky can have moved on since the last manual selection.
      if (name === 'lighting') control.value = lightPeriod(input.hour)
      control.selectedIndex = (control.selectedIndex + 1) % control.length
      control.dispatchEvent(new Event('change'))
      button.blur()
    }
    return button
  }
  const weather = bindCycle('weather')
  const rider = bindCycle('rider')
  bindCycle('lighting')

  function sync() {
    weather.querySelector('path')!.setAttribute('d', weatherIcons[input.weather])
    weather.setAttribute('aria-label', weatherNames[input.weather] + ' · Cycle weather')
    rider.querySelector('path')!.setAttribute('d', equipment[input.rider])
    rider.setAttribute('aria-label', riders[input.rider].name + ' · Cycle rider')
  }
  el('#weather').addEventListener('change', sync)
  el('#rider').addEventListener('change', sync)
  return sync
}
