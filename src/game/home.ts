import './home.css'
import { ambience } from './ambience.ts'
import { el } from '../shared/dom.ts'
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
  objective,
  order,
  paints,
  saveProfile,
  survival,
  unlocked,
  type Course,
} from './career.ts'
import { link, playLink, query } from './links.ts'

const p = loadProfile()
let course = order.find((id) => id === query.get('home')) ?? 'rally'
const modes = ['Career', 'Free Ride', 'Survival']
let mode = 0
let swatch = p.paint
let today = daily()
const arrows = '<svg viewBox="0 0 24 24"><path d="m3 4 8 8-8 8m10-16 8 8-8 8"/></svg>'
document.body.innerHTML = `
<div id="scene"></div><div id="veil"></div>
<header>
 <div class="word"><img src="./wildline.svg" alt="">WILDLINE</div>
 <nav>${['Home', 'Garage', 'Events', 'Cup', 'Profile'].map((name) => `<button data-page="${name}">${name}</button>`).join('')}</nav>
 <div class="wallet"><button id="wind" aria-label="Ambient sound" aria-pressed="false"><svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" stroke-width="2" fill="none"><path d="M11 4 5 9H2v6h3l6 5z"/><path id="muted" d="m16 10 5 5m0-5-5 5"/><path id="audible" d="M15 8q4 4 0 8m3-11q7 7 0 14"/></svg></button><span id="rank">LV ${level(p)}</span><span id="balance"></span></div>
</header>
<main>
 <div id="hero">
 <button id="daily"></button>
 <div class="hero-bottom">
 <div><div class="kicker" id="sport"></div><h1></h1><div id="spec"></div></div>
 <div class="actions">
 <div id="modes">${modes.map((m, i) => `<button data-mode="${i}">${m}</button>`).join('')}</div>
 <button class="launch" id="play">Play ${arrows}</button>
 </div></div></div>
 <section hidden id="panel">
 <button id="close" aria-label="Close">×</button>
 <div id="content"></div>
 </section>
</main>
<footer>${order.map((id, i) => `<button id="card-${id}" data-id="${id}" style="background-image:url(./scenes/${id}.jpg)"><small>0${i + 1}</small><span>${courses[id].name}</span></button>`).join('')}</footer>
`
const scene = el('#scene'),
  panel = el('#panel'),
  content = el('#content')
let page = 'Home',
  timer = 0
let frame: HTMLIFrameElement | undefined
let sound: ReturnType<typeof ambience> | undefined
let angle = 0
function orbit() {
  frame?.contentWindow?.postMessage(
    { type: 'wildline-orbit', angle: page === 'Garage' ? angle : null },
    location.origin,
  )
}
const wind = el('#wind')
wind.onclick = () => {
  sound ??= ambience()
  const enabled = wind.getAttribute('aria-pressed') !== 'true'
  wind.setAttribute('aria-pressed', String(enabled))
  if (enabled) {
    sound.tune(course)
    void sound.ctx.resume()
  } else void sound.ctx.suspend()
}
addEventListener('pagehide', () => {
  void sound?.ctx.close()
})
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function showScene() {
  scene.style.backgroundImage = 'url(./scenes/' + course + '.jpg)'
  scene.replaceChildren()
  frame = undefined
  clearTimeout(timer)
  if (reduced.matches && page !== 'Garage') return
  timer = window.setTimeout(() => {
    frame = document.createElement('iframe')
    frame.tabIndex = -1
    frame.setAttribute('aria-hidden', 'true')
    frame.src = link({ level: course, preview: '1', paint: String(swatch) })
    scene.append(frame)
  }, 230)
}
addEventListener('message', (e) => {
  if (
    frame &&
    e.source === frame.contentWindow &&
    e.origin === location.origin &&
    e.data === 'wildline-ready'
  ) {
    frame.classList.add('live')
    orbit()
  }
})
function select(id: Course) {
  course = id
  sound?.tune(course)
  angle = 0
  swatch = p.paint
  showScene()
  for (const card of document.querySelectorAll<HTMLElement>('[data-id]'))
    card.setAttribute('aria-pressed', String(course === card.dataset.id))
  el('#sport').textContent =
    '0' + (order.indexOf(course) + 1) + ' / 0' + order.length + '　' + courses[course].sport
  el('h1').textContent = courses[course].name
  el('#spec').textContent = courses[course].detail
  if (page !== 'Home') openPage(page)
}
function balance() {
  el('#balance').textContent = p.credits.toLocaleString('en-US') + ' CR'
}
function events() {
  return `<div class="kicker">${courses[course].name}</div><h2>Career events</h2>
 ${eventsFor(course)
   .map((event, number) => {
     const i = calendar[course].indexOf(event)
     const open = i < 0 || unlocked(p, course, i)
     const type = i < 0 ? (event.ride ?? 'Fishing') : ['Time trial', 'Score attack', 'Clean run'][i]
     const entry = p.records[eventKey(course, event)]
     return `<button class="event" data-event="${event.id}" ${open ? '' : 'disabled'}>
 <small>${open ? (entry?.medal ? medals[entry.medal] : type) : 'Locked · Earn bronze in ' + calendar[course][i - 1].name}</small>
 <strong>0${number + 1}　${event.name} ${open ? '›' : ''}</strong>
 ${objective(course, event)} ${entry?.top.length ? 'Best ' + metric(event, entry.top[0]) : ''}</button>`
   })
   .join('')}
 <p>Bronze in the time trial opens Score Attack. Bronze there opens the clean run. Each new medal tier earns 150 CR.</p>`
}
function garage() {
  let rider = 'snowmobile'
  try {
    rider = localStorage.getItem('downhill.rider') ?? rider
  } catch {}
  const snow = courses[course].ride === 'Snow'
  const paint = paints[swatch],
    owned = p.owned.includes(swatch)
  return `<div class="kicker">${courses[course].name}</div><h2>${snow ? 'Ride setup' : courses[course].ride}</h2>
 ${snow ? `<div id="riders">${['snowmobile', 'skier', 'snowboarder'].map((r) => `<button data-rider="${r}" aria-pressed="${r === rider}">${r}</button>`).join('')}</div>` : ''}
 <label id="orbit">Rotate view <input type="range" min="-160" max="160" value="${(angle * 180) / Math.PI}"></label>
 <p>Team color · ${paint.name}</p>
 <div id="paints">${paints.map((x, i) => `<button aria-label="${x.name}" data-paint="${i}" aria-pressed="${i === swatch}" style="background:${x.color}"></button>`).join('')}</div>
 <p>One color for your rally livery, alpine gear and rescue boat.</p>
 <button id="equip" class="launch" ${swatch === p.paint || (!owned && paint.cost > p.credits) ? 'disabled' : ''}>${swatch === p.paint ? 'Equipped' : owned ? 'Equip' : (p.credits < paint.cost ? 'Need ' + (paint.cost - p.credits) + ' more' : 'Buy · ' + paint.cost) + ' CR'}</button>`
}
function championship() {
  const { rounds, tier, completed } = cup(p)
  return `<div class="kicker">Six rounds　/　${completed} complete</div>
 <h2>Wildline Cup</h2>
 <p>${tier ? medals[tier] + ' cup earned. ' : ''}Your lowest medal across all six rounds decides the cup. Earn 500 CR per cup tier.</p>
 ${rounds.map(({ course: id, event, medal }, i) => `<button class="event" data-round="${i}"><small>${courses[id].name} · ${medals[medal]}</small><strong>0${i + 1}　${event.name} ›</strong></button>`).join('')}`
}
function profile() {
  const count = Object.values(p.records).filter((x) => x.medal).length
  return `<div class="kicker">Level ${level(p)} · ${p.xp} XP</div><h2>Profile</h2>
 <progress value="${p.xp % 500}" max="500"></progress>
 <p>${500 - (p.xp % 500)} XP to next level</p><p>${count}/${order.reduce((n, c) => n + eventsFor(c).length, 0)} medals　 ${p.runs} runs　 ${(p.meters / 1000).toFixed(1)} km</p>
 <div class="kicker">${courses[course].name} · Local top 5</div>
 ${[...eventsFor(course), survival(course)]
   .map((event) => {
     const entry = p.records[eventKey(course, event)]
     return `<div class="record"><b>${event.name}</b> ${entry?.medal ? medals[entry.medal] : ''}<br>${entry?.top.length ? entry.top.map((n) => metric(event, n)).join('　') : 'No runs yet'}</div>`
   })
   .join('')}`
}
function openPage(next: string) {
  if (page === 'Garage' && next !== 'Garage' && swatch !== p.paint) {
    swatch = p.paint
    showScene()
  }
  const changePreview = reduced.matches && (next === 'Garage') !== (page === 'Garage')
  page = next
  if (changePreview) showScene()
  orbit()
  document.body.dataset.page = page
  for (const button of document.querySelectorAll<HTMLElement>('[data-page]'))
    button.setAttribute('aria-pressed', String(button.dataset.page === page))
  panel.hidden = page === 'Home'
  el('#hero').hidden = !panel.hidden
  content.innerHTML =
    page === 'Cup'
      ? championship()
      : page === 'Events'
        ? events()
        : page === 'Garage'
          ? garage()
          : page === 'Profile'
            ? profile()
            : ''
  if (page === 'Garage') {
    const slider = el<HTMLInputElement>('#orbit input')
    slider.oninput = () => {
      angle = (slider.valueAsNumber * Math.PI) / 180
      orbit()
    }
  }
  panel.scrollTop = 0
}
function setMode(i: number) {
  mode = i
  for (const button of document.querySelectorAll<HTMLElement>('[data-mode]'))
    button.setAttribute('aria-pressed', String(Number(button.dataset.mode) === mode))
}
function play() {
  if (!mode) openPage('Events')
  else location.assign(playLink(course, mode === 2 ? 'survival' : undefined))
}
el('#play').onclick = play
el('#close').onclick = () => openPage('Home')
function setDaily() {
  today = daily()
  el('#daily').innerHTML =
    `<small>Daily challenge　${p.claimed === today.day ? '✓ Complete' : '+250 CR'}</small>${courses[today.course].name} · ${calendar[today.course][0].name}　›`
}
setDaily()
setInterval(() => {
  if (today.day !== daily().day) setDaily()
}, 30000)
el('#daily').onclick = () => location.assign(playLink(daily().course, 'sprint'))
document.addEventListener('click', (e) => {
  const target = (e.target as Element).closest('button')
  if (!target) return
  const d = target.dataset
  if (d.page) openPage(d.page)
  if (d.id) select(d.id as Course)
  if (d.mode) setMode(Number(d.mode))
  if (d.round !== undefined) {
    const { course, event } = cup(p).rounds[Number(d.round)]
    location.assign(playLink(course, event.id) + '&cup=1')
  }
  if (d.event) location.assign(playLink(course, d.event))
  if (d.paint) {
    swatch = Number(d.paint)
    showScene()
    openPage('Garage')
  }
  if (d.rider) {
    try {
      localStorage.setItem('downhill.rider', d.rider)
    } catch {
      return
    }
    showScene()
    openPage('Garage')
  }
  if (target.id === 'equip' && equip(p, swatch)) {
    balance()
    openPage('Garage')
    if (!saveProfile(p)) el('#equip').textContent = 'Storage unavailable'
  }
})
const cycle = (delta: number) =>
  select(order[(order.indexOf(course) + order.length + delta) % order.length])
let origin = 0
el('#hero').onpointerdown = (e) => {
  origin = e.clientX
}
el('#hero').onpointerup = (e) => {
  if (Math.abs(e.clientX - origin) > 60) cycle(Math.sign(origin - e.clientX))
}
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') openPage('Home')
  if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') cycle(e.code === 'ArrowRight' ? 1 : -1)
  if (e.code === 'Enter' && page === 'Home' && e.target === document.body) play()
})
addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})
balance()
setMode(0)
select(course)
openPage(query.get('tab') === 'cup' ? 'Cup' : query.get('tab') === 'events' ? 'Events' : 'Home')
document.body.dataset.state = 'home'
