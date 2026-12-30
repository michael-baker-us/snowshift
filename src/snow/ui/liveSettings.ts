import { riders } from '../../game/riders.ts'
import { el } from '../../shared/dom.ts'
import { equipment, lightIcons, weatherIcons } from '../../shared/rideIcons.ts'
import { lightPeriod, nextPeriod } from '../atmosphere/day.ts'
import { lightNames, weatherNames } from '../atmosphere/climate.ts'
import type { GameInput } from '../types.ts'

// Go through the pause controls so links and saved choices stay in sync.
export function bindLiveSettings(input: GameInput) {
  function bindCycle(name: 'weather' | 'lighting' | 'rider') {
    const control = el<HTMLSelectElement>('#' + name)
    const button = el<HTMLButtonElement>('#live-' + name)
    const action = button.getAttribute('aria-label')!
    const path = button.querySelector('path')!
    control.addEventListener('change', sync)
    button.onclick = () => {
      // The sky can have moved on since the last manual selection.
      if (name === 'lighting') control.value = nextPeriod(input.hour)
      else control.selectedIndex = (control.selectedIndex + 1) % control.length
      control.dispatchEvent(new Event('change'))
      button.blur()
    }
    let shown: string | undefined
    return (icon: string, label: string) => {
      if (shown === label) return
      shown = label
      path.setAttribute('d', icon)
      button.setAttribute('aria-label', label + ' · ' + action)
    }
  }
  const weather = bindCycle('weather')
  const rider = bindCycle('rider')
  const time = bindCycle('lighting')

  function sync() {
    const period = lightPeriod(input.hour)
    time(lightIcons[period], lightNames[period])
    weather(weatherIcons[input.weather], weatherNames[input.weather])
    rider(equipment[input.rider], riders[input.rider].name)
  }
  return sync
}
