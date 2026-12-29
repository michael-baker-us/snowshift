import { el } from '../../shared/dom.ts'
import { equipment, weatherIcons } from '../../shared/rideIcons.ts'
import { dayLengths, lightPeriod, rateLabel } from '../atmosphere/day.ts'
import { lightNames } from '../atmosphere/climate.ts'
import type { GameInput } from '../types.ts'
import './liveSettings.css'

const clock = 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2'
const wind =
  'M3 8h9a2.5 2.5 0 1 0-2.5-2.5M2 12h17a2.5 2.5 0 1 0-2.5-2.5M4 16h9a2.5 2.5 0 1 1-2.5 2.5'
const shortNames: Record<string, string> = {
  thunder: 'Thunder',
  golden: 'Golden',
  alpine: 'Glow',
  night: 'Night',
  breeze: 'Breeze',
  gusty: 'Gusts',
  left: 'Left',
  right: 'Right',
  skier: 'Skis',
  snowboarder: 'Board',
  snowmobile: 'Sled',
  km: 'km/h',
  mi: 'mph',
}

function dayLabel(value: number) {
  const seconds = dayLengths[value]
  if (!seconds) return 'Frozen'
  if (seconds === 86400) return '24h'
  return seconds < 60 ? seconds + 's' : seconds / 60 + 'm'
}

type Setting = { name: string } & (
  | { id: 'weather' | 'lighting' | 'wind' | 'rider'; icon: () => string }
  | { id: 'unit'; caption: string }
  | {
      id: 'zoom' | 'cloudSpeed' | 'timeSpeed' | 'sensitivity'
      caption: string
      steps: number[]
      format: (value: number) => string
    }
)

const factor = (value: number) => value / 100 + '×'

// The existing inputs own storage, links, and the live simulation. These
// buttons only move them to the next preset, including from a custom value.
export function bindLiveSettings(input: GameInput) {
  const groups: Setting[][] = [
    [
      { id: 'weather', name: 'Weather', icon: () => weatherIcons[input.weather] },
      { id: 'lighting', name: 'Time of day', icon: () => clock },
      { id: 'wind', name: 'Wind', icon: () => wind },
    ],
    [
      { id: 'rider', name: 'Rider', icon: () => equipment[input.rider] },
      {
        id: 'zoom',
        name: 'Camera distance',
        caption: 'Zoom',
        steps: [85, 100, 115, 135],
        format: factor,
      },
      { id: 'unit', name: 'Units', caption: 'Units' },
    ],
    [
      {
        id: 'cloudSpeed',
        name: 'Cloud speed',
        caption: 'Clouds',
        steps: [0, 50, 100, 150, 200, 300],
        format: factor,
      },
      {
        id: 'timeSpeed',
        name: 'Day length',
        caption: 'Day',
        steps: dayLengths.map((_, i) => i),
        format: dayLabel,
      },
      {
        id: 'sensitivity',
        name: 'Steering sensitivity',
        caption: 'Steer',
        steps: [50, 75, 100, 125, 150, 160],
        format: (v) => v + '%',
      },
    ],
  ]
  const pages = el('#live-pages')
  const next = el<HTMLButtonElement>('#live-next')
  const actions: ((back: boolean) => void)[] = []
  const refresh: (() => void)[] = []
  let period = lightPeriod(input.hour)
  let refreshTime: () => void

  function add(page: HTMLElement, setting: Setting) {
    const { id, name } = setting
    const control = el<HTMLSelectElement | HTMLInputElement>('#' + id)
    const button = document.createElement('button')
    const key = String(actions.length + 1)
    button.id = 'live-' + id
    button.setAttribute('aria-keyshortcuts', key + ' Shift+' + key)
    button.innerHTML =
      ('icon' in setting
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg>'
        : '<small>' + setting.caption + '</small>') +
      '<span></span><b aria-hidden="true">' +
      key +
      '</b>'
    const text = button.querySelector('span')!
    const path = button.querySelector('path')
    function sync() {
      let full: string
      if (id === 'lighting') {
        period = lightPeriod(input.hour)
        full = lightNames[period]
        text.textContent = shortNames[period] ?? full
      } else if ('steps' in setting) {
        const value = Number(control.value)
        text.textContent = setting.format(value)
        full = id === 'timeSpeed' ? rateLabel(value) : text.textContent
      } else {
        full = (control as HTMLSelectElement).selectedOptions[0].text
        text.textContent = shortNames[control.value] ?? full
      }
      if ('icon' in setting) path!.setAttribute('d', setting.icon())
      button.setAttribute('aria-label', name + ', ' + full + '. Cycle ' + name.toLowerCase())
    }
    function cycle(back: boolean) {
      if ('steps' in setting) {
        const { steps } = setting
        const now = Number(control.value)
        const preset = back
          ? (steps.findLast((v) => v < now) ?? steps.at(-1))
          : (steps.find((v) => v > now) ?? steps[0])
        control.value = String(preset)
        control.dispatchEvent(new Event('input', { bubbles: true }))
      } else if (control instanceof HTMLSelectElement) {
        if (id === 'lighting') control.value = lightPeriod(input.hour)
        const n = control.length
        control.selectedIndex = (control.selectedIndex + (back ? -1 : 1) + n) % n
      }
      control.dispatchEvent(new Event('change', { bubbles: true }))
    }
    button.onclick = (e) => {
      cycle(e.shiftKey)
      if (e.detail) button.blur()
    }
    control.addEventListener(control instanceof HTMLSelectElement ? 'change' : 'input', sync)
    page.append(button)
    actions.push((back) => {
      page.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      cycle(back)
    })
    refresh.push(sync)
    if (id === 'lighting') refreshTime = sync
  }

  for (const group of groups) {
    const page = document.createElement('div')
    for (const setting of group) add(page, setting)
    pages.append(page)
  }
  function pageIndex() {
    const page = Math.round(pages.scrollLeft / pages.clientWidth) || 0
    return Math.max(0, Math.min(groups.length - 1, page))
  }
  function mark() {
    const current = pageIndex()
    if (next.dataset.page === String(current)) return
    next.dataset.page = String(current)
    const names = groups[(current + 1) % groups.length].map((setting) => setting.name)
    next.setAttribute('aria-label', 'Show ' + names.join(', '))
  }
  pages.onscroll = mark
  next.onclick = (e) => {
    pages.scrollLeft = ((pageIndex() + 1) % groups.length) * pages.clientWidth
    if (e.detail) next.blur()
  }
  window.addEventListener('keydown', (e) => {
    if (
      document.body.dataset.state !== 'running' ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.repeat ||
      e.defaultPrevented ||
      !/^Digit[1-9]$/.test(e.code)
    )
      return
    actions[Number(e.code.slice(-1)) - 1](e.shiftKey)
  })
  return {
    reset() {
      for (const sync of refresh) sync()
      pages.scrollLeft = 0
      mark()
    },
    tick() {
      if (period !== lightPeriod(input.hour)) refreshTime()
    },
  }
}
