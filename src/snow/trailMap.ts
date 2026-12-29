import { el, setText } from '../shared/dom.ts'
import { courses, type Mountain } from './levels.ts'
import { mountain } from './park.ts'
import { gates } from './race.ts'
import { center } from './terrain.ts'
import { closestTrail, routes, trailColors, trailGap, trailNames } from './trails.ts'
import { draw, difficulty } from './trailDrawing.ts'
import { query } from '../game/links.ts'

export function guide(pause: () => void, resume: () => void) {
  function selection() {
    const requested = query.get('trail')
    return mountain && requested && /^[1-5]$/.test(requested) ? Number(requested) - 1 : -1
  }
  let route = selection()
  if (mountain && route >= 0)
    el('#start').firstChild!.textContent = 'Ride ' + trailNames[mountain][route] + ' '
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
  <div class="plan"><canvas width="440" height="570"></canvas><div><ol></ol><p>Tap a trail to follow it. Tap it again to clear the route.</p></div></div>
  <button class="primary">Resume</button>`
  document.body.append(sheet)
  const mini = toggle.querySelector('canvas')!,
    label = toggle.querySelector('span')!
  let lastD = NaN,
    lastX = NaN,
    previous: Mountain | null
  toggle.onclick = () => {
    const id = mountain
    if (!id || !Number.isFinite(lastD)) return
    pause()
    sheet.querySelector('h3')!.textContent = courses[id].name
    const list = sheet.querySelector('ol')!
    list.innerHTML = trailNames[id]
      .map(
        (name, i) =>
          `<li><button aria-pressed="${route === i}"><b style="background:${trailColors[i]}">${i + 1}</b>${name}<small>${difficulty(i)}</small></button></li>`,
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
    if (route >= 0) {
      const ahead = d + 26
      const delta = center(ahead) + routes(id, ahead)[route] - x
      const arrow = delta < -6 ? '↖' : delta > 6 ? '↗' : '↑'
      setText(label, arrow + ' ' + trailNames[id][route])
    } else {
      const u = x - center(d)
      const trail = closestTrail(id, u, d)
      setText(label, trailGap(id, u, d) > 10 ? 'Off piste' : (trailNames[id][trail] ?? 'Traverse'))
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
