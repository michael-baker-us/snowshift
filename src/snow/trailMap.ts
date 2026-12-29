import { el, setText } from '../shared/dom.ts'
import type { Mountain } from '../shared/courseKinds.ts'
import { courses } from '../game/career.ts'
import { mountain } from './park.ts'
import { gates } from './race.ts'
import { center } from './terrain.ts'
import { closestTrail, routes, trailColors, trailGap, trailNames, valleyLength } from './trails.ts'

// The player heads up the map. Sample the actual fall line as well as
// its branches so the display shows bends before the next stand of trees.
function draw(canvas: HTMLCanvasElement, id: Mountain, x: number, d: number, full: boolean) {
  const g = canvas.getContext('2d')!
  const w = canvas.width,
    h = canvas.height
  const start = full ? Math.floor(d / valleyLength) * valleyLength : d - 37
  const span = full ? valleyLength : 308
  const scale = (w - 24) / (full ? 446 : 391)
  const origin = full ? 0 : x * 0.71
  const screenX = (world: number) => w / 2 + (world - origin) * scale
  const screenY = (dist: number) => h - 11 - ((dist - start) / span) * (h - 22)
  const points = full ? 160 : 32
  g.clearRect(0, 0, w, h)
  g.lineJoin = g.lineCap = 'round'
  const lines = Array.from({ length: 7 }, () => new Path2D())
  for (let j = 0; j <= points; j++) {
    const dist = start + (span * j) / points
    const offsets = routes(id, dist),
      mid = center(dist)
    for (let i = 0; i < 7; i++) {
      const left = screenX(mid + offsets[i]),
        top = screenY(dist)
      if (j === 0) lines[i].moveTo(left, top)
      else lines[i].lineTo(left, top)
    }
  }
  for (const i of [5, 6, 0, 4, 1, 3, 2]) {
    const line = lines[i]
    g.lineWidth = i < 5 ? 10 : 3
    g.strokeStyle = i === 4 ? '#e9effa' : '#021024'
    g.stroke(line)
    g.lineWidth = i < 5 ? 6 : 2.6
    g.strokeStyle = trailColors[i]
    g.stroke(line)
    if (full && i < 5) {
      const mid = start + 0.48 * span
      const px = screenX(center(mid) + routes(id, mid)[i]),
        py = screenY(mid)
      g.fillStyle = trailColors[i]
      g.strokeStyle = '#fff'
      g.lineWidth = 2
      g.beginPath()
      g.arc(px, py, 16, 0, 2 * Math.PI)
      g.fill()
      g.stroke()
      g.fillStyle = i === 4 ? 'white' : '#041429'
      g.font = 'bold 22px Barlow, sans-serif'
      g.textAlign = 'center'
      g.fillText(String(i + 1), px, py + 7)
    }
  }
  g.beginPath()
  g.arc(screenX(x), screenY(d), full ? 11 : 8, 0, 2 * Math.PI)
  g.fillStyle = '#ff612c'
  g.strokeStyle = 'white'
  g.lineWidth = 4
  g.fill()
  g.stroke()
}

export function guide(pause: () => void, resume: () => void) {
  const toggle = document.createElement('button')
  toggle.id = 'trail-guide'
  toggle.hidden = true
  toggle.setAttribute('aria-label', 'Open trail map')
  toggle.title = 'Trail map'
  toggle.innerHTML = '<canvas width="224" height="116"></canvas><span></span>'
  el('header').append(toggle)
  const sheet = document.createElement('dialog')
  sheet.id = 'trail-sheet'
  sheet.setAttribute('aria-label', 'Trail map')
  sheet.innerHTML = `<div class="row"><h3></h3><button class="round" aria-label="Resume"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg></button></div>
  <div class="plan"><canvas width="440" height="570"></canvas><div><ol></ol><p>Follow the signs or cut through the powder. The trails meet again downhill.</p></div></div>
  <button class="primary">Resume</button>`
  document.body.append(sheet)
  const mini = toggle.querySelector('canvas')!,
    label = toggle.querySelector('span')!
  let lastD = NaN,
    lastX = NaN,
    previous: Mountain | null
  toggle.onclick = () => {
    if (!mountain || !Number.isFinite(lastD)) return
    pause()
    sheet.querySelector('h3')!.textContent = courses[mountain].name
    sheet.querySelector('ol')!.innerHTML = trailNames[mountain]
      .map(
        (name, i) =>
          `<li><b style="background:${trailColors[i]}">${i + 1}</b>${name}<small>${i < 2 ? '● Easy' : i < 4 ? '■ Intermediate' : '◆ Expert'}</small></li>`,
      )
      .join('')
    draw(sheet.querySelector('canvas')!, mountain, lastX, lastD, true)
    sheet.showModal()
  }
  for (const b of sheet.querySelectorAll('button')) b.onclick = () => sheet.close()
  sheet.onclose = resume
  return (x: number, d: number) => {
    const id = mountain
    const hidden = !id || !!gates.length
    if (hidden !== toggle.hidden) toggle.hidden = hidden
    if (
      !id ||
      toggle.hidden ||
      (id === previous && Math.abs(lastD - d) < 1.25 && Math.abs(lastX - x) < 1)
    )
      return
    lastD = d
    lastX = x
    previous = id
    const u = x - center(d)
    const trail = closestTrail(id, u, d)
    const name = trailGap(id, u, d) > 10 ? 'Off piste' : (trailNames[id][trail] ?? 'Traverse')
    setText(label, name)
    draw(mini, id, x, d, false)
  }
}
