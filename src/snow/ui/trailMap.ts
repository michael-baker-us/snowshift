import { lanes } from '../crown/layout.ts'
import { el, setText } from '../../shared/dom.ts'
import { courses, type MappedCourse } from '../terrain/levels.ts'
import { inPrism, mountain } from '../terrain/park.ts'
import { center } from '../terrain/heightfield.ts'
import { closestTrail, routes, trailGap } from '../terrain/trails.ts'
import { prismLabel } from './prismMap.ts'
import { draw, mapNames, routeColor, routeDetail } from './trailDrawing.ts'
import { query } from '../../game/links.ts'

function mapCourse() {
  return inPrism ? 'prism' : mountain
}

export function guide(pause: () => void, resume: () => void) {
  function selection() {
    const id = mapCourse()
    const requested = query.get('trail')
    return id && requested && /^[1-5]$/.test(requested) && Number(requested) <= mapNames[id].length
      ? Number(requested) - 1
      : -1
  }
  let route = selection()
  const initial = mapCourse()
  if (initial && route >= 0)
    el('#start').firstChild!.textContent = 'Ride ' + mapNames[initial][route] + ' '
  const toggle = document.createElement('button')
  toggle.id = 'trail-guide'
  toggle.hidden = true
  toggle.setAttribute('aria-label', 'Open trail map')
  toggle.innerHTML = '<canvas width="224" height="116"></canvas><span></span>'
  el('header').append(toggle)
  const sheet = document.createElement('dialog')
  sheet.id = 'trail-sheet'
  sheet.setAttribute('aria-label', 'Trail map')
  sheet.innerHTML = `<div class="row"><h3></h3><button class="round" aria-label="Resume"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg></button></div>
  <div class="plan"><canvas width="440" height="570"></canvas><div><ol></ol><p>Tap a trail to follow it. Tap it again to clear the route.</p></div></div>
  <button class="primary">Resume</button>`
  document.body.append(sheet)
  const mini = toggle.querySelector('canvas')!,
    label = toggle.querySelector('span')!
  let lastD = NaN,
    lastX = NaN,
    previous: MappedCourse | null
  toggle.onclick = () => {
    const id = mapCourse()
    if (!id || !Number.isFinite(lastD)) return
    pause()
    sheet.querySelector('h3')!.textContent = courses[id].name
    const list = sheet.querySelector('ol')!
    list.innerHTML = mapNames[id]
      .map(
        (name, i) =>
          `<li><button aria-pressed="${route === i}"><b style="background:${routeColor(id, i)}">${i + 1}</b>${name}<small>${routeDetail(id, i)}</small></button></li>`,
      )
      .join('')
    const refresh = () => draw(sheet.querySelector('canvas')!, id, lastX, lastD, true, route)
    const choices = list.querySelectorAll('button')
    choices.forEach((choice, i) => {
      choice.onclick = () => {
        route = route === i ? -1 : i
        if (route < 0) query.delete('trail')
        else query.set('trail', String(route + 1))
        history.replaceState(null, '', '?' + query + location.hash)
        choices.forEach((b, j) => b.setAttribute('aria-pressed', String(j === route)))
        previous = null
        update(lastX, lastD)
        refresh()
      }
    })
    refresh()
    sheet.showModal()
  }
  for (const b of sheet.querySelectorAll('button')) b.onclick = () => sheet.close()
  sheet.onclose = resume
  function update(x: number, d: number) {
    const id = mapCourse()
    const hidden = !id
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
    if (id === 'prism') {
      setText(label, prismLabel(x, d, route))
    } else if (id === 'crown') {
      const [high, mid, low] = lanes(d)
      const distances = [mid, low, high].map((lane) => Math.abs(x - lane))
      const nearest = distances.indexOf(Math.min(...distances))
      const target = route < 0 ? nearest : route
      const bend = d > 1085 && d < 1250
      const hint = route >= 0 && !bend ? lanes(d + 26)[[1, 2, 0][target]] - x : 0
      const name = bend ? 'Crown Spiral' : d > 1250 ? 'Finish bowl' : mapNames.crown[target]
      setText(label, (hint > 6 ? '↗ ' : hint < -6 ? '↖ ' : '') + name)
    } else if (route >= 0) {
      const ahead = d + 26
      const delta = center(ahead) + routes(id, ahead)[route] - x
      const arrow = delta < -6 ? '↖' : delta > 6 ? '↗' : '↑'
      setText(label, arrow + ' ' + mapNames[id][route])
    } else {
      const u = x - center(d)
      const trail = closestTrail(id, u, d)
      setText(label, trailGap(id, u, d) > 10 ? 'Off piste' : (mapNames[id][trail] ?? 'Traverse'))
    }
    draw(mini, id, x, d, false, route)
  }
  return Object.assign(update, {
    reset() {
      sheet.close()
      route = selection()
      previous = null
    },
  })
}
