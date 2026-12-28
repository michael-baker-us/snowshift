import './home.css'
import { ambience } from './ambience.ts'
import type { Rider } from '../snow/types.ts'
import { showroom } from './showroom.ts'
import { el, setText } from '../shared/dom.ts'
import {
  calendar,
  eventsFor,
  cup,
  courses,
  daily,
  equip,
  eventKey,
  level,
  loadProfile,
  medals,
  metric,
  order,
  paints,
  saveProfile,
  survival,
  unlocked,
  type Course,
  type EventSpec,
} from './career.ts'
import { playLink, query } from './links.ts'

const paths = {
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  next: 'm9 5 7 7-7 7',
  close: 'm5 5 14 14M19 5 5 19',
  clock: 'M10 2h4m-2 4V2m6 6 2-2m-8 4v4l3 1m5-1a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  flag: 'M5 21V4c5-5 9 5 15 0v10c-6 5-10-5-15 0',
  free: 'm2 19 8-15 8 15H2m12-9 2-3 6 12h-4m-12-7 3-1 2 2 3-2',
  survival: 'M2 12h5l3-8 4 16 3-8h5',
  lock: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3m-4 5v1',
  cup: 'M6 4h12v5a6 6 0 0 1-12 0zm0 2H2v1a5 5 0 0 0 5 5m11-6h4v1a5 5 0 0 1-5 5m-5 3v5m-4 0h8',
  credits: 'M12 2 21 7v10l-9 5-9-5V7zM15 9H9v6h6',
  sound: 'M11 4 5 9H2v6h3l6 5zM16 9q3 3 0 6m3-9q6 6 0 12',
  mute: 'M11 4 5 9H2v6h3l6 5zM16 10l5 5m0-5-5 5',
  check: 'm4 12 5 5L20 6',
  reset: 'M3 4v6h6M3.5 10a9 9 0 1 1 1 7',
}
function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`
}
const two = (n: number) => String(n).padStart(2, '0')
const pages = ['Home', 'Events', 'Cup', 'Garage', 'Profile'] as const
type Page = (typeof pages)[number]
const modes = ['Career', 'Free ride', 'Survival']
const symbols = ['flag', 'free', 'survival'] as const
const rides: Rider[] = ['snowmobile', 'skier', 'snowboarder']
let p = loadProfile()
let course = order.find((id) => id === query.get('home')) ?? 'rally'
let page: Page = 'Home'
let mode = 0,
  swatch = p.paint
let today = daily()
let rider = readRider()
function readRider(): Rider {
  try {
    const saved = localStorage.getItem('downhill.rider')
    return rides.find((r) => r === saved) ?? rides[0]
  } catch {}
  return rides[0]
}
document.body.innerHTML = `
<div id="scene" aria-hidden="true"></div><div id="veil"></div>
<header>
 <div class="word"><img src="./wildline.svg" alt="">Wildline</div>
 <nav aria-label="Main">${pages.map((name) => `<button data-page="${name}">${name === 'Home' ? 'Play' : name}</button>`).join('')}</nav>
 <div class="wallet"><button id="wind" aria-label="Ambient sound" aria-pressed="false">${icon('mute')}</button><button data-page="Profile" id="account" aria-label="Open profile"><span id="rank"></span>${icon('credits')}<span id="balance"></span></button></div>
</header>
<main>
 <div id="studio" hidden>
  <span id="studio-status" role="status"></span>
  <button id="retry-preview" hidden>Retry 3D preview</button>
 </div>
 <div id="hero">
  <button id="daily"></button>
  <section id="selection">
    <div id="sport" class="kicker"></div><h1></h1><div id="spec"></div>
    <div id="modes" role="group" aria-label="Mode">${modes.map((name, i) => `<button data-mode="${i}">${icon(symbols[i])}${name}</button>`).join('')}</div>
    <button class="launch" id="play"><span></span>${icon('arrow')}</button>
  </section>
 </div>
 <section hidden id="panel" aria-labelledby="panel-name">
  <div class="panel-head"><div><div class="kicker" id="context"></div><h2 id="panel-name"></h2></div><button id="close" aria-label="Back to play">${icon('close')}</button></div>
  <div id="content"></div>
  <div id="garage" hidden>
   <div id="riders" role="group" aria-label="Ride">${rides.map((r) => `<button data-rider="${r}">${r}</button>`).join('')}</div>
   <div class="pair"><span>Team color</span><span aria-live="polite"><span id="preview-label" hidden>Preview · </span><strong id="color-name"></strong></span></div>
   <div id="paints" role="group" aria-label="Team color">${paints.map((x, i) => `<button aria-label="${x.name}" data-paint="${i}" style="--paint:${x.color}">${icon('check')}</button>`).join('')}</div>
   <div class="inspect">
     <label for="orbit">Rotate</label>
     <input type="range" min="-180" max="180" id="orbit" disabled>
     <button id="reset-view" aria-label="Reset camera angle" title="Reset camera angle" disabled>${icon('reset')}</button>
   </div>
   <button id="equip" class="launch"></button>
  </div>
 </section>
</main>
<footer aria-label="Destinations">
 <div class="rail-head"><span>Destinations</span><i></i><span id="position"></span></div>
 <div id="tiles">${order.map((id, i) => `<button id="card-${id}" data-id="${id}" aria-label="${courses[id].name}"><img src="./scenes/${id}-tile.webp" alt="" decoding="async"><small>${two(i + 1)}</small><span>${courses[id].name}</span></button>`).join('')}</div>
</footer>`
const panel = el('#panel'),
  content = el('#content'),
  hero = el('#hero')
const stage = showroom(el('#scene'), panel)
let sound: ReturnType<typeof ambience> | undefined
const wind = el('#wind')
wind.onclick = () => {
  sound ??= ambience()
  const enabled = wind.getAttribute('aria-pressed') !== 'true'
  wind.setAttribute('aria-pressed', String(enabled))
  wind.innerHTML = icon(enabled ? 'sound' : 'mute')
  if (enabled) {
    sound.tune(course)
    void sound.ctx.resume()
  } else void sound.ctx.suspend()
}
addEventListener('pagehide', () => {
  void sound?.ctx.close()
  sound = undefined
  wind.setAttribute('aria-pressed', 'false')
  wind.innerHTML = icon('mute')
})
function pressed(key: string, value: string | number) {
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-' + key + ']'))
    button.setAttribute('aria-pressed', String(button.dataset[key] === String(value)))
}
function balance() {
  setText(el('#rank'), 'LV ' + level(p))
  setText(el('#balance'), p.credits.toLocaleString('en-US') + ' CR')
}
function setMode(i: number) {
  mode = i
  pressed('mode', i)
  setText(el('#play span'), ['Choose event', 'Start free ride', 'Start survival'][i])
}
function summary(event: EventSpec) {
  if (event.kind === 'haul') return '8 pots · 5 min'
  if (event.kind === 'score') return '45 s · ' + (event.ride ?? 'Score attack')
  return (
    (event.distance >= 1000 ? event.distance / 1000 + ' km' : event.distance + ' m') +
    ' · ' +
    (event.ride === 'skier'
      ? 'Ski race'
      : event.id === 'race'
        ? '4 riders'
        : event.kind === 'clean'
          ? 'Clean run'
          : 'Time trial')
  )
}
function entry(i: number, name: string, note: string, award: number, attr: string, locked = false) {
  return `<button class="event" ${attr} ${locked ? 'disabled' : ''}><span class="num">${two(i + 1)}</span>
 <span><strong>${name}</strong><small>${note}</small></span>
 <span class="medal tier-${award}">${award ? medals[award] : ''}</span>${icon(locked ? 'lock' : 'next')}</button>`
}
function events() {
  return (
    eventsFor(course)
      .map((e, i) => {
        const stageIndex = calendar[course].indexOf(e)
        const locked = stageIndex > 0 && !unlocked(p, course, stageIndex)
        const best = p.records[eventKey(course, e)]
        const note = locked
          ? 'Bronze in ' + calendar[course][stageIndex - 1].name + ' required'
          : summary(e) + (best?.top.length ? ' · PB ' + metric(e, best.top[0]) : '')
        return entry(
          i,
          e.name,
          note,
          best?.medal ?? 0,
          `data-event="${e.id}" data-preview="${course}"`,
          locked,
        )
      })
      .join('') + '<p>Earn 150 CR for each new medal tier.</p>'
  )
}
function championship() {
  const { rounds, tier } = cup(p)
  return (
    rounds
      .map(({ course: id, event, medal }, i) =>
        entry(i, event.name, courses[id].name, medal, `data-round="${i}" data-preview="${id}"`),
      )
      .join('') +
    `<p>${tier ? medals[tier] + ' cup earned. ' : ''}Your lowest medal in six rounds sets your Cup tier. Each new tier earns 500 CR.</p>`
  )
}
function profile() {
  const count = Object.values(p.records).filter((x) => x.medal).length
  const stats = [
    ['Medals', count + '/' + order.reduce((n, c) => n + eventsFor(c).length, 0)],
    ['Runs', p.runs],
    ['Distance', (p.meters / 1000).toFixed(1) + ' km'],
  ]
  return `<div class="pair"><span>${p.xp} XP</span><span>${500 - (p.xp % 500)} XP to level ${level(p) + 1}</span></div>
 <progress value="${p.xp % 500}" max="500" aria-label="Level progress"></progress>
 <div class="stats">${stats.map(([k, v]) => `<div><strong>${v}</strong><small>${k}</small></div>`).join('')}</div>
 <div class="pair"><span>${courses[course].name}</span><span>Local top 5</span></div>
 ${[...eventsFor(course), survival(course)]
   .map((e) => {
     const record = p.records[eventKey(course, e)]
     return `<div class="record"><div>${e.name}${record?.medal ? `<span class="tier-${record.medal}">${medals[record.medal]}</span>` : ''}</div><small>${record?.top.length ? record.top.map((n) => metric(e, n)).join('　') : 'No runs yet'}</small></div>`
   })
   .join('')}`
}
function configure() {
  const paint = paints[swatch],
    owned = p.owned.includes(swatch)
  el('#riders').hidden = courses[course].ride !== 'Snow'
  pressed('rider', rider)
  pressed('paint', swatch)
  el('#preview-label').hidden = swatch === p.paint
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-paint]')) {
    const index = Number(button.dataset.paint)
    const equipped = index === p.paint
    button.toggleAttribute('data-equipped', equipped)
    const label =
      paints[index].name +
      (equipped
        ? ', equipped'
        : p.owned.includes(index)
          ? ', owned'
          : ', ' + paints[index].cost + ' CR')
    button.setAttribute('aria-label', label)
    button.title = label
  }
  setText(el('#color-name'), paint.name)
  const equipButton = el<HTMLButtonElement>('#equip')
  const need = paint.cost - p.credits
  equipButton.disabled = swatch === p.paint || (!owned && need > 0)
  setText(
    equipButton,
    swatch === p.paint
      ? 'Equipped'
      : owned
        ? 'Equip color'
        : need > 0
          ? 'Need ' + need + ' more CR'
          : 'Buy & equip · ' + paint.cost + ' CR',
  )
  stage.configure(course, swatch, rider)
}
function openPage(next: Page) {
  if (page === 'Garage' && next !== 'Garage') {
    stage.stop()
    swatch = p.paint
  }
  page = next
  stage.showPoster(course)
  document.body.dataset.page = page
  pressed('page', page)
  panel.hidden = page === 'Home'
  hero.hidden = !panel.hidden
  const garage = page === 'Garage'
  el('#garage').hidden = !garage
  content.hidden = garage
  if (panel.hidden) return
  let title = '',
    context = courses[course].name
  switch (page) {
    case 'Garage':
      title = courses[course].ride === 'Snow' ? 'Ride setup' : courses[course].ride
      configure()
      break
    case 'Cup':
      title = 'Wildline Cup'
      context = cup(p).completed + ' of ' + order.length + ' rounds complete'
      content.innerHTML = championship()
      break
    case 'Events':
      title = 'Career events'
      content.innerHTML = events()
      break
    case 'Profile':
      title = 'Profile'
      context = 'Level ' + level(p)
      content.innerHTML = profile()
  }
  setText(el('#context'), context)
  setText(el('#panel-name'), title)
  content.scrollTop = panel.scrollTop = 0
}
function select(id: Course) {
  course = id
  if (page !== 'Garage') swatch = p.paint
  sound?.tune(course)
  stage.showPoster(course)
  pressed('id', course)
  const data = courses[course]
  setText(el('#position'), two(order.indexOf(course) + 1) + ' / ' + two(order.length))
  setText(el('#sport'), data.sport)
  setText(el('h1'), data.name)
  el('#spec').innerHTML = data.detail
    .split(' · ')
    .map((t) => `<span>${t}</span>`)
    .join('')
  if (page !== 'Home') openPage(page === 'Cup' ? 'Events' : page)
}
function play() {
  if (mode) location.assign(playLink(course, mode === 2 ? 'survival' : undefined))
  else openPage('Events')
}
el('#play').onclick = play
el('#close').onclick = () => openPage('Home')
function setDaily() {
  today = daily()
  el('#daily').dataset.preview = today.course
  el('#daily').innerHTML =
    `${icon('clock')}<span><small>Daily challenge <b>${p.claimed === today.day ? 'Complete' : '+250 CR'}</b></small>${courses[today.course].name} · ${calendar[today.course][0].name}</span>${icon('next')}`
}
setInterval(() => {
  if (today.day !== daily().day) setDaily()
}, 30000)
el('#daily').onclick = () => location.assign(playLink(daily().course, 'sprint'))
// A race can belong to another destination. Preview its artwork without
// changing the selected course, play action, ambience or Garage model.
function previewFor(target: EventTarget | null) {
  if (!(target instanceof Element)) return
  const data = target.closest<HTMLButtonElement>('button[data-preview], button[data-id]')?.dataset
  return (data?.preview ?? data?.id) as Course | undefined
}
document.addEventListener('pointerover', (e) => {
  if (e.pointerType === 'touch' || page === 'Garage') return
  const id = previewFor(e.target)
  if (id) stage.showPoster(id)
})
document.addEventListener('pointerout', (e) => {
  if (e.pointerType === 'touch' || !previewFor(e.target) || previewFor(e.relatedTarget)) return
  const focus = document.querySelector(':focus-visible')
  stage.showPoster(previewFor(focus) ?? course)
})
document.addEventListener('focusin', (e) => {
  const id = previewFor(e.target)
  if (id && page !== 'Garage' && (e.target as Element).matches(':focus-visible')) stage.showPoster(id)
})
document.addEventListener('focusout', (e) => {
  if (previewFor(e.target) && !previewFor(e.relatedTarget)) stage.showPoster(course)
})
document.addEventListener('click', (e) => {
  const target = (e.target as Element).closest('button')
  if (!target) return
  const d = target.dataset
  if (d.page) openPage(d.page as Page)
  if (d.id && course !== d.id) select(d.id as Course)
  if (d.mode) setMode(Number(d.mode))
  if (d.round !== undefined) {
    const { course, event } = cup(p).rounds[Number(d.round)]
    location.assign(playLink(course, event.id) + '&cup=1')
  }
  if (d.event) location.assign(playLink(course, d.event))
  if (d.paint) {
    swatch = Number(d.paint)
    configure()
  }
  if (d.rider) {
    rider = d.rider as Rider
    try {
      localStorage.setItem('downhill.rider', rider)
    } catch {}
    configure()
  }
  if (target.id === 'equip' && equip(p, swatch)) {
    balance()
    configure()
    if (!saveProfile(p)) setText(el('#equip'), 'Storage unavailable')
  }
})
const cycle = (delta: number) =>
  select(order[(order.indexOf(course) + order.length + delta) % order.length])
let start: PointerEvent | undefined
hero.onpointerdown = (e) => {
  if (e.isPrimary && !(e.target as Element).closest('button')) start = e
}
hero.onpointercancel = () => {
  start = undefined
}
hero.onpointerup = (e) => {
  if (start?.pointerId !== e.pointerId) return
  const dx = start.clientX - e.clientX
  if (Math.abs(dx) > Math.max(56, Math.abs(start.clientY - e.clientY))) cycle(Math.sign(dx))
  start = undefined
}
addEventListener('keydown', (e) => {
  if (e.metaKey || e.altKey || e.ctrlKey) return
  if (e.code === 'Escape') {
    openPage('Home')
    el('#play').focus()
    return
  }
  const from = e.target as HTMLElement
  if (from instanceof HTMLInputElement) return
  const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
  if (dir) {
    if (from.matches('[data-mode],[data-id],[data-paint],[data-rider],nav button')) {
      const group = [...from.parentElement!.querySelectorAll('button')]
      const index = group.findIndex((b) => b === from)
      const button = group[(index + dir + group.length) % group.length]
      button.focus()
      button.click()
    } else if (page !== 'Cup') cycle(dir)
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const choices = [...content.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    if (!choices.length || panel.hidden || content.hidden) return
    e.preventDefault()
    const i = choices.findIndex((b) => b === from)
    choices[Math.max(0, Math.min(choices.length - 1, i + (e.key === 'ArrowUp' ? -1 : 1)))].focus()
  }
  if (e.code === 'Enter' && page === 'Home' && from === document.body) play()
})
addEventListener('pageshow', (e) => {
  if (!e.persisted) return
  p = loadProfile()
  swatch = p.paint
  rider = readRider()
  balance()
  setDaily()
  openPage(page)
})
balance()
setDaily()
setMode(0)
select(course)
openPage(query.get('tab') === 'cup' ? 'Cup' : query.get('tab') === 'events' ? 'Events' : 'Home')
document.body.dataset.state = 'home'
