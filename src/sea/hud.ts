import { marks } from './strait.ts'
import type { DebrisField } from './hazards.ts'
import type { View } from './render.ts'
import type { Cutter } from './navigation.ts'
import { el, setText } from '../shared/dom.ts'

function helmHint(b: Cutter, mode: View['mode'], touched: boolean, touch: boolean, swipes: boolean) {
  if (b.hit) return b.riding ? 'Recovering' : 'Hull impact'
  if (mode === 'Orbit') return 'Drag to orbit'
  if (Math.abs(b.rudder) > 0.035)
    return (b.rudder < 0 ? 'Port ' : 'Starboard ') + Math.round(Math.abs(b.rudder) * 35) + '°'
  if (swipes) return touched ? 'Midships' : 'Swipe ↔ Steer · ↕ Power'
  if (b.riding) return touch ? 'Drag to steer' : 'A / D steer · W / S power'
  if (touched) return 'Midships'
  return touch ? 'Drag to steer' : 'WASD  /  Drag to steer'
}

export function createHud(field: DebrisField | null, racing = false) {
  const touch = matchMedia('(pointer:coarse)').matches
  const heading = el('#heading')
  const speed = el('#speed strong')
  const distance = el('#distance')
  const rudder = el('#rudder i')
  const hint = el('#hint')
  const record = el('header small')
  const course = el('#course')
  if (field || racing) el('#scale').hidden = true
  if (racing) course.dataset.alert = 'gate'
  const compass = el('#ticks')
  const ticks = Array.from({ length: 21 }, () => {
    const mark = document.createElement('span')
    compass.append(mark)
    return mark
  })
  return function hud(b: Cutter, mode: View['mode'], touched: boolean, swipes: boolean) {
    if (field) {
      const danger = field.threat(b)
      setText(record, field.cleared + ' clear · ' + field.hits + ' hit' + (field.hits === 1 ? '' : 's'))
      course.dataset.alert = b.hit ? 'hit' : danger ? 'warn' : ''
      setText(
        heading,
        b.hit
          ? field.lastHit + ' impact'
          : danger
            ? (danger.wreck ? 'Wreck' : 'Buoy') + ' · ' + Math.ceil(b.z - danger.z) + ' m'
            : field.streak > 1
              ? field.streak + ' clean in a row'
              : 'Dodge wrecks & buoys',
      )
    } else if (racing) {
      const g = marks.find((g) => g.d > -b.z)
      let cue = 'Finish'
      if (g) {
        const target = Math.atan2(g.x - b.x, g.d + b.z) - b.heading
        const angle = Math.atan2(Math.sin(target), Math.cos(target))
        cue =
          (Math.abs(angle) < 0.13 ? '↑' : angle < 0 ? '←' : '→') +
          ' ' +
          Math.ceil(Math.hypot(g.x - b.x, g.d + b.z)) +
          ' m'
      }
      setText(heading, cue)
    } else {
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
    }
    setText(speed, (Math.abs(b.speed) * 1.94384).toFixed(1))
    setText(
      distance,
      b.riding
        ? Math.round(b.descent).toLocaleString() + ' m drop'
        : (b.speed < -0.1 ? 'Astern · ' : '') + (b.distance / 1852).toFixed(2) + ' nm',
    )
    rudder.style.left = 50 + b.rudder * 50 + '%'
    setText(hint, helmHint(b, mode, touched, touch, swipes))
  }
}
