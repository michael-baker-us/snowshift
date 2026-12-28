import type { View } from './render.ts'
import type { Cutter } from './navigation.ts'
import { el, setText } from '../shared/dom.ts'

function helmHint(b: Cutter, mode: View['mode'], touched: boolean, touch: boolean) {
  if (b.hit) return 'Hull impact'
  if (mode === 'Orbit') return 'Drag to orbit'
  if (Math.abs(b.rudder) > 0.035)
    return (b.rudder < 0 ? 'Port ' : 'Starboard ') + Math.round(Math.abs(b.rudder) * 35) + '°'
  if (touched) return 'Midships'
  return touch ? 'Drag to steer' : 'WASD  /  Drag to steer'
}

export function createHud() {
  const touch = matchMedia('(pointer:coarse)').matches
  const heading = el('#heading')
  const speed = el('#speed strong')
  const distance = el('#distance')
  const rudder = el('#rudder i')
  const hint = el('#hint')
  const compass = el('#ticks')
  const ticks = Array.from({ length: 21 }, () => {
    const mark = document.createElement('span')
    compass.append(mark)
    return mark
  })
  return function hud(b: Cutter, mode: View['mode'], touched: boolean) {
    const deg = ((((b.heading * 180) / Math.PI) % 360) + 360) % 360
    setText(heading, String(Math.round(deg) % 360).padStart(3, '0') + '°')
    const start = Math.floor(deg / 15) * 15 - 45
    for (let j = 0; j < ticks.length; j++) {
      const a = start + j * 5,
        dir = (a + 360) % 360
      const text = dir % 90 === 0 ? 'NESW'[dir / 90] : dir % 15 === 0 ? String(dir) : ''
      setText(ticks[j], text)
      ticks[j].style.left = (a - deg) * 3 - 18 + 'px'
    }
    setText(speed, (Math.abs(b.speed) * 1.94384).toFixed(1))
    setText(distance, (b.speed < -0.1 ? 'Astern · ' : '') + (b.distance / 1852).toFixed(2) + ' nm')
    rudder.style.left = 50 + b.rudder * 50 + '%'
    setText(hint, helmHint(b, mode, touched, touch))
  }
}
