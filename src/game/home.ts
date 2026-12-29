import { carCourse, boatCourse, mountainCourse, snowCourse } from '../shared/courseKinds.ts'
import './home.css'
import { report } from '../snow/climate.ts'
import { trailNames, trailColors } from '../snow/trails.ts'
import { difficulty, draw } from '../snow/trailDrawing.ts'
import { readCamera, readStyle, posterURL } from '../shared/art.ts'
import { stylePicker } from './stylePicker.ts'
import './mountain.css'
import { ambience } from './ambience.ts'
import { machines, category, selected, saveVehicle, type Model } from './vehicles.ts'
import { showroom } from './showroom.ts'
import { el, setText } from '../shared/dom.ts'
import {
  calendar,
  eventsFor,
  escapeFor,
  posterFor,
  type Poster,
  cup,
  cupTitles,
  collections,
  collectionOf,
  type Collection,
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
import {
  activities,
  activityEntries,
  activitiesFor,
  courseEntries,
  coursesFor,
  modeCourse,
  modeKeys,
  modes,
  readMode,
  startEvent,
  type CourseEntry,
  type Mode,
} from './activities.ts'

const paths = {
  peaks: 'M1 20 10 4l4.4 7.8L17 8l6 12ZM6 11.1l3.1 1.4 2-2 3.3 1.3M12 16l2.4-4.2',
  map: 'M2 5l6-2 8 3 6-2v15l-6 2-8-3-6 2zM8 3v15m8-12v15',
  snow: 'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1-1-4M18 19l-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0',
  moon: 'M21 15a9.6 9.6 0 0 1-12-12 9.6 9.6 0 1 0 12 12Z',
  rider: 'M3 14C2 6 7 3 12 3c7 0 10 5 10 11l-12 1v3q0 3-3 2l-3-2zM22 11l-11 1-1 3M3 9l8 3',
  downhillArrow: 'M3 6l6 6-6 6M11 6l6 6-6 6',

  folder: 'M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20',
  back: 'M21 12H3m7-7-7 7 7 7',
  profile: 'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  next: 'm9 5 7 7-7 7',
  close: 'm5 5 14 14M19 5 5 19',
  clock: 'M10 2h4m-2 4V2m6 6 2-2m-8 4v4l3 1m5-1a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  all: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  races: 'M4 21V3h16v12H4M4 9h16M9.3 3v12M14.7 3v12M6.6 4v4m5.4 2v4m5.4-10v4',
  downhill: 'm2 6 10 7 10-7M2 12l10 7 10-7',
  escape: 'm2 19 7-14 4 8 3-5 6 11H2Zm4-8 3 2 2-3m5 5 2-1',
  free: 'M2 19 10 4l8 15H2m12-8 2-3 6 11h-4m-12-7 3-1 2 2 3-2',
  list: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
  survival: 'M2 12h5l3-8 4 16 3-8h5',
  lock: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3m-4 5v1',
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
const pages = ['Home', 'Events', 'Cup', 'Garage'] as const
type Page = (typeof pages)[number] | 'Profile'
const vehicles = Object.entries(machines).map(([id, profile]) => [id, profile.name])
let p = loadProfile()
let mode = readMode(query.get('mode'))
let course = modeCourse(
  mode,
  order.find((id) => id === query.get('home')),
)
let collection = collectionOf(course)
let snowMenu = { course: collections.snow[0], mode: 'all' as Mode }
let page: Page = 'Home'
let swatch = p.paint
let today = daily()
document.body.innerHTML = `
<div id="scene" aria-hidden="true"></div><div id="veil"></div>
<header>
 <div class="word"><img src="./wildline.svg" alt="">Wildline</div>
 <nav aria-label="Main">${pages.map((name) => `<button data-page="${name}">${name === 'Home' ? 'Play' : name}</button>`).join('')}<button id="collection"></button></nav>
 <div class="wallet"><button id="wind" aria-label="Ambient sound" aria-pressed="false">${icon('mute')}</button><button data-page="Profile" id="account" aria-label="Open profile" title="Profile">${icon('profile')}<span id="rank"></span>${icon('credits')}<span id="balance"></span></button></div>
</header>
<main>
 <div id="studio" hidden>
  <span id="studio-status" role="status"></span>
  <button id="retry-preview" hidden>Retry 3D preview</button>
 </div>
 <div id="hero">
  <button id="daily"></button>
  <section id="selection">
    <div id="modes" role="group" aria-label="Game mode">
      ${modeKeys.map((key) => `<button data-mode="${key}">${icon(key)}${modes[key]}</button>`).join('')}
    </div>
    <div class="course-info">
      <div id="browse" role="group" aria-label="Choose course">
       <div class="course-switch">
        <button id="previous-course" aria-label="Previous course">${icon('next')}</button>
        <button id="course-list" aria-haspopup="dialog">${icon('list')}<span id="position"></span></button>
        <button id="next-course" aria-label="Next course">${icon('next')}</button>
       </div>
       <div id="discipline"></div>
      </div>
      <h1 aria-live="polite"></h1>
      <div id="conditions"><div id="report"></div><button id="plan-trail" aria-haspopup="dialog">${icon('map')}Trail map ${icon('next')}</button></div>
      <div id="spec"></div>
    </div>
    <section id="art" aria-label="Art style and camera"></section>
    <div id="drop">
      <button id="machine">${icon('rider')}<span></span>${icon('next')}</button>
      <button class="launch" id="play"><span><small></small><strong></strong></span>${icon('downhillArrow')}</button>
    </div>
  </section>
 </div>
 <section hidden id="panel" aria-labelledby="panel-name">
  <div class="panel-head"><div><div class="kicker" id="context"></div><h2 id="panel-name"></h2></div><button id="close" aria-label="Back to play">${icon('close')}</button></div>
  <div id="filter" hidden>
    <button id="prev-option" aria-label="Previous option">${icon('next')}</button>
    <label><select id="picker"></select>${icon('next')}</label>
    <button id="next-option" aria-label="Next option">${icon('next')}</button>
  </div>
  <div id="content"></div>
  <div id="garage" hidden>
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
<dialog id="trail-picker" aria-labelledby="trail-title">
 <div class="panel-head"><div><div class="kicker">Free roam · Follow a trail</div><h2 id="trail-title"></h2></div><button id="plan-close" aria-label="Close trail map">${icon('close')}</button></div>
 <div class="route-plan"><canvas width="440" height="570"></canvas><div id="route-list"></div></div>
 <p>Pick a run to highlight it on your map. You can change course anywhere.</p>
</dialog>
<dialog id="chooser"  aria-labelledby="chooser-title">
 <div class="panel-head"><div><div class="kicker">Choose course</div><h2 id="chooser-title"></h2></div>
 <button id="dismiss" aria-label="Back to play">${icon('close')}</button></div>
 <div id="grid"></div>
</dialog>`
const planner = el<HTMLDialogElement>('#trail-picker')
el('#plan-close').onclick = () => planner.close()
el('#plan-trail').onclick = () => {
  if (!mountainCourse(course)) return
  const id = course
  setText(el('#trail-title'), courses[id].name)
  const canvas = planner.querySelector('canvas')!
  const preview = (route = -1) => draw(canvas, id, 0, 0, true, route)
  el('#route-list').replaceChildren(
    ...trailNames[id].map((name, i) => {
      const button = document.createElement('button')
      button.innerHTML = `<b style="background:${trailColors[i]}">${i + 1}</b><span>${name}<small>${difficulty(i)}</small></span>${icon('next')}`
      button.onpointerenter = button.onfocus = () => preview(i)
      button.onclick = () => location.assign(playLink(id, undefined, 'free') + '&trail=' + (i + 1))
      return button
    }),
  )
  preview()
  planner.showModal()
}
const chooser = el<HTMLDialogElement>('#chooser')
const panel = el('#panel'),
  content = el('#content'),
  picker = el<HTMLSelectElement>('#picker'),
  hero = el('#hero')
const stage = showroom(el('#scene'), panel)
const styles = stylePicker(el('#art'), stage.showPoster)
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
function summary(event: EventSpec) {
  if (event.kind === 'escape') return event.distance + ' m to safety'
  if (event.kind === 'survival') return event.distance + ' m checkpoints'
  if (event.kind === 'haul') return 'Kestrel 07 · 8 pots · 5 min'
  if (event.kind === 'score') return '45 s · ' + (event.ride ?? 'Score attack')
  return (
    (event.distance >= 1000 ? event.distance / 1000 + ' km' : event.distance + ' m') +
    ' · ' +
    (event.ride === 'skier'
      ? 'Ski race'
      : event.id === 'race'
        ? '4 racers'
        : event.kind === 'clean'
          ? 'Clean run'
          : 'Time trial')
  )
}
function thumbnails() {
  const style = readStyle(query)
  const camera = readCamera(query)
  return (id: Poster) =>
    `<img src="${posterURL(id, 'tile', style, camera)}" alt="" decoding="async">`
}
function entry(
  i: number,
  name: string,
  note: string,
  award: number,
  attr: string,
  locked = false,
  art?: string,
) {
  return `<button class="event" ${attr} ${locked ? 'disabled' : ''}>${art ?? `<span class="num">${two(i + 1)}</span>`}
 <span><strong>${name}</strong><small>${note}</small></span>
 <span class="medal tier-${award}">${award ? medals[award] : ''}</span>${icon(locked ? 'lock' : 'next')}</button>`
}
function eventRow({ course: id, event, activity }: CourseEntry, i: number, art?: string) {
  const index = event ? calendar[id].indexOf(event) : -1
  const locked = index > 0 && !unlocked(p, id, index)
  const best = event && p.records[eventKey(id, event)]
  const destination = courses[id]
  // A course filter already names the location in the heading. When
  // browsing by activity, repeat the location on every row instead.
  const titled = event && event.kind !== 'survival'
  const name = art && !titled ? destination.name : (event?.name ?? modes.free)
  const details = []
  if (art && titled) details.push(destination.name)
  if (locked) details.push('Bronze in ' + calendar[id][index - 1].name + ' required')
  else {
    details.push(event ? summary(event) : destination.sport)
    if (event && best?.top.length) details.push('PB ' + metric(event, best.top[0]))
  }
  const attrs =
    `data-activity="${activity}" data-preview="${id}"` + (event ? ` data-event="${event.id}"` : '')
  return entry(i, name, details.join(' · '), best?.medal ?? 0, attrs, locked, art)
}
function eventList(filter: string) {
  const tile = thumbnails()
  function schedule(title: string, entries: CourseEntry[], id?: Course) {
    const rows = entries
      .map((item, i) =>
        eventRow(
          item,
          i,
          id ? undefined : tile(posterFor(item.course, item.activity === 'escape')),
        ),
      )
      .join('')
    return `<section class="schedule" aria-label="${title}">
      <h3>${id ? tile(id) : ''}${title}<small>${two(entries.length)}</small></h3>${rows}</section>`
  }
  const id = collections[collection].find((key) => key === filter)
  if (id) return schedule(courses[id].name, courseEntries(id), id)
  const groups = activitiesFor(collection).filter((key) => filter === 'all' || filter === key)
  return groups.map((key) => schedule(activities[key], activityEntries(key, collection))).join('')
}
function championship() {
  const { rounds, tier } = cup(p, collection)
  return (
    rounds
      .map(({ course: id, event, medal }, i) =>
        entry(
          i,
          event.name,
          courses[id].name,
          medal,
          `data-round="${i}" data-preview="${id}"${event.kind === 'escape' ? ' data-escape' : ''}`,
        ),
      )
      .join('') +
    `<p>${tier ? medals[tier] + ' cup earned. ' : ''}Your lowest medal in six rounds sets your Cup tier. Each new tier earns 500 CR.</p>`
  )
}
function profile(id: Course) {
  const records = collections[collection].flatMap((c) =>
    eventsFor(c).map((e) => p.records[eventKey(c, e)]),
  )
  const count = records.filter((record) => record?.medal).length
  const stats = [
    [collection === 'snow' ? 'Snow medals' : 'Extra medals', count + '/' + records.length],
    ['Total runs', p.runs],
    ['Total distance', (p.meters / 1000).toFixed(1) + ' km'],
  ]
  return `<div class="pair"><span>${p.xp} XP</span><span>${500 - (p.xp % 500)} XP to level ${level(p) + 1}</span></div>
 <progress value="${p.xp % 500}" max="500" aria-label="Level progress"></progress>
 <div class="stats">${stats.map(([k, v]) => `<div><strong>${v}</strong><small>${k}</small></div>`).join('')}</div>
 <div class="pair"><span>Local top 5</span></div>
 ${[...eventsFor(id), survival(id)]
   .map((e) => {
     const record = p.records[eventKey(id, e)]
     return `<div class="record"><div>${e.name}${record?.medal ? `<span class="tier-${record.medal}">${medals[record.medal]}</span>` : ''}</div><small>${record?.top.length ? record.top.map((n) => metric(e, n)).join('　') : 'No runs yet'}</small></div>`
   })
   .join('')}`
}
function configure() {
  const paint = paints[swatch],
    owned = p.owned.includes(swatch)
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
  const model = picker.value as Model
  setText(el('#context'), machines[model].role)
  stage.configure(model, swatch)
}
function garageVehicle(): Model {
  if (course === 'surf') return 'surfer'
  if (carCourse(course)) return selected('car', query)
  if (boatCourse(course)) return selected('boat', query, course === 'strait' ? 'marlin' : 'kestrel')
  return course === 'glacier' ? 'snowmobile' : selected('rider', query, course === 'park')
}
function options(label: string, items: string[][], value: string) {
  picker.setAttribute('aria-label', label)
  picker.replaceChildren(...items.map(([key, text]) => new Option(text, key)))
  picker.value = value
  el('#prev-option').setAttribute('aria-label', 'Previous ' + label)
  el('#next-option').setAttribute('aria-label', 'Next ' + label)
}
// A reload or browser Back should restore the same list without adding a
// history entry for every course swipe. Keep launch flags and style overrides.
function rememberMenu() {
  if (document.body.dataset.state !== 'home' || page === 'Garage' || page === 'Profile') return
  query.set('home', course)
  if (mode === 'all') query.delete('mode')
  else query.set('mode', mode)
  if (page === 'Events' || page === 'Cup') {
    query.set('tab', page.toLowerCase())
    if (page === 'Events') query.set('group', picker.value)
    else query.delete('group')
  } else {
    query.delete('tab')
    query.delete('group')
  }
  const search = '?' + query
  if (search !== location.search) history.replaceState(history.state, '', search + location.hash)
}
function updatePanel() {
  if (page === 'Garage') {
    configure()
    return
  }
  if (page === 'Events') {
    const info =
      picker.value === 'free'
        ? 'Explore without an event timer.'
        : picker.value === 'survival'
          ? 'Beat the clock to each checkpoint. One crash ends your run.'
          : 'Earn 150 CR for each new medal tier.'
    content.innerHTML = eventList(picker.value) + '<p>' + info + '</p>'
    rememberMenu()
  } else if (page === 'Profile') content.innerHTML = profile(picker.value as Course)
  stage.showPoster(background())
  content.scrollTop = 0
}
function applyFilter() {
  if (page === 'Garage') saveVehicle(query, picker.value)
  updatePanel()
}
picker.onchange = applyFilter
function stepOption(delta: number) {
  const count = picker.options.length
  picker.selectedIndex = (picker.selectedIndex + delta + count) % count
  applyFilter()
}
el('#prev-option').onclick = () => stepOption(-1)
el('#next-option').onclick = () => stepOption(1)
function background(): Poster {
  if (page === 'Events' || page === 'Profile') {
    const id = collections[collection].find((key) => key === picker.value)
    if (id) return id
    const activity = activitiesFor(collection).find((key) => key === picker.value)
    if (activity) {
      const group = activityEntries(activity, collection)
      const id = group.some((item) => item.course === course) ? course : group[0].course
      return posterFor(id, activity === 'escape')
    }
  }
  return posterFor(course, page === 'Home' && mode === 'escape')
}
function garageCourse(model: string): Course {
  if (model === 'surfer') return 'surf'
  const type = category(model)
  if (type === 'boat' && !boatCourse(course)) return 'sea'
  if (type === 'car' && !carCourse(course)) return 'rally'
  if (type === 'rider' && course === 'glacier') {
    if (model === 'snowboarder') return 'park'
    if (model === 'skier') return 'pass'
    return 'glacier'
  }
  return course
}
function openPage(next: Page, group?: string) {
  if (page === 'Garage' && next !== 'Garage') {
    stage.stop()
    swatch = p.paint
    if (next === 'Home') {
      const id = garageCourse(picker.value)
      // Glacier Run only supports snowmobiles.
      if (mode === 'races' && (id === 'pass' || id === 'park')) mode = 'all'
      if (mode === 'escape' && boatCourse(id)) mode = 'all'
      if (id === 'surf' && !coursesFor(mode, collection).includes(id)) mode = 'all'
      select(modeCourse(mode, id))
    } else showVehicle()
  }
  page = next
  stage.showPoster(background())
  document.body.dataset.page = page
  pressed('page', page)
  panel.hidden = page === 'Home'
  hero.hidden = !panel.hidden
  el('#garage').hidden = page !== 'Garage'
  content.hidden = page === 'Garage'
  el('#filter').hidden = page === 'Cup'
  if (panel.hidden) return rememberMenu()
  const courseOptions = collections[collection].map((id) => [id, courses[id].name])
  let title = '',
    context = ''
  switch (page) {
    case 'Garage':
      title = collection === 'snow' ? 'Gear' : 'Garage'
      context = 'Ride setup'
      options(
        'vehicle',
        vehicles.filter(([id]) => (category(id) === 'rider') === (collection === 'snow')),
        garageVehicle(),
      )
      break
    case 'Cup':
      title = cupTitles[collection]
      context =
        cup(p, collection).completed +
        ' of ' +
        cup(p, collection).rounds.length +
        ' rounds complete'
      content.innerHTML = championship()
      rememberMenu()
      break
    case 'Events':
      title = 'Events'
      context = collection === 'snow' ? 'Snow' : 'Extras'
      options('activity or course', [['all', 'All activities']], 'all')
      for (const [label, list] of [
        ['By activity', activitiesFor(collection).map((key) => [key, activities[key]])],
        ['By course', courseOptions],
      ] as const) {
        const section = document.createElement('optgroup')
        section.label = label
        section.append(...list.map(([key, name]) => new Option(name, key)))
        picker.append(section)
      }
      picker.value = [...picker.options].find((option) => option.value === group)?.value ?? mode
      break
    case 'Profile':
      title = 'Profile'
      context = 'Level ' + level(p)
      options('course', courseOptions, course)
  }
  setText(el('#context'), context)
  setText(el('#panel-name'), title)
  updatePanel()
  panel.scrollTop = 0
}
function showVehicle() {
  const model = garageVehicle()
  const event = startEvent(mode, course, model)
  setText(el('#play strong'), mode === 'escape' ? 'Start escape' : (event?.name ?? modes.free))
  setText(
    el('#play small'),
    !event
      ? 'Explore at your pace'
      : mode === 'downhill'
        ? modes.downhill + ' · ' + event.distance + ' m'
        : summary(event),
  )
  const name = machines[model].name
  setText(el('#machine span'), name)
  el('#machine').setAttribute(
    'aria-label',
    name + (collection === 'snow' ? ' · Change rider' : ' · Change vehicle in Garage'),
  )
}
el('#machine').onclick = () => openPage('Garage')
function select(id: Course) {
  course = id
  collection = collectionOf(id)
  const snow = collection === 'snow'
  if (snow) snowMenu = { course, mode }
  if (document.body.dataset.collection !== collection) {
    document.body.dataset.collection = collection
    el('#daily').hidden = !snow
    el('#collection').innerHTML = snow ? icon('folder') + 'Extras' : icon('back') + 'Snow'
    el('#collection').setAttribute('aria-label', snow ? 'Extras' : 'Back to snow')
    el('nav [data-page=Home]').textContent = snow ? 'Ride' : 'Extras'
    el('nav [data-page=Garage]').textContent = snow ? 'Gear' : 'Garage'
    el('nav [data-page=Cup]').textContent = snow ? 'Snow Cup' : 'Cup'
  }
  rememberMenu()
  const choices = coursesFor(mode, collection)
  pressed('mode', mode)
  const single = choices.length === 1
  el('#previous-course').hidden = el('#next-course').hidden = single
  el('#course-list').setAttribute(
    'aria-label',
    single
      ? 'Browse all courses'
      : 'Choose course, ' + (choices.indexOf(id) + 1) + ' of ' + choices.length,
  )
  sound?.tune(course)
  styles.update(posterFor(course, mode === 'escape'))
  hero.dataset.course = course
  const data = courses[course]
  setText(
    el('#position'),
    single ? 'All courses' : two(choices.indexOf(course) + 1) + ' / ' + two(choices.length),
  )
  showVehicle()
  const escape = mode === 'escape' ? escapeFor(id) : undefined
  setText(el('h1'), escape?.name ?? data.name)
  el('#conditions').hidden = !snow
  el('#spec').hidden = snow
  el('#plan-trail').hidden = !mountainCourse(id) || !!escape
  el('#discipline').innerHTML = icon(snow ? 'peaks' : 'races') + (escape ? 'Escape' : data.sport)
  if (snowCourse(id)) {
    const forecast = report(id)
    const detail = escape
      ? 'Avalanche'
      : id === 'park'
        ? 'Rails & jumps'
        : id === 'glacier'
          ? '5.4 km'
          : '5 trails'
    el('#report').innerHTML =
      `<span>${icon('clock')}${forecast.time}</span><span>${icon(forecast.clear ? (forecast.night ? 'moon' : 'sun') : 'snow')}${forecast.weather}</span><span>${detail}</span>`
  }
  const detail = escape
    ? data.name + ' · ' + (id === 'pass' ? 'Icefall' : 'Falling boulders')
    : data.detail
  el('#spec').innerHTML = detail
    .split(' · ')
    .map((t) => `<span>${t}</span>`)
    .join('')
}
function play() {
  location.assign(playLink(course, startEvent(mode, course, garageVehicle())?.id, mode))
}
el('#play').onclick = play
function browse(group: Collection, filter: Mode) {
  const tile = thumbnails()
  const escape = filter === 'escape'
  const title = group === 'snow' ? 'Mountains' : 'Extras'
  setText(el('#chooser-title'), filter === 'all' ? title : modes[filter])
  el('#grid').innerHTML = coursesFor(filter, group)
    .map(
      (id) =>
        `<button data-course="${id}" data-preview="${id}" data-filter="${filter}" ${escape ? 'data-escape' : ''} aria-pressed="${id === course}">
     ${tile(posterFor(id, escape))}<span><strong>${escape ? escapeFor(id)!.name : courses[id].name}</strong><small>${escape ? courses[id].name : courses[id].sport}</small></span>${icon(id === course ? 'check' : 'next')}</button>`,
    )
    .join('')
  chooser.showModal()
  const active = chooser.querySelector<HTMLButtonElement>('[aria-pressed=true]')
  ;(active ?? el('#grid button')).focus()
}
el('#course-list').onclick = () =>
  browse(collection, coursesFor(mode, collection).length === 1 ? 'all' : mode)
el('#collection').onclick = () => {
  if (collection === 'snow') browse('extras', 'all')
  else {
    openPage('Home')
    mode = snowMenu.mode
    select(snowMenu.course)
  }
}
el('#dismiss').onclick = () => chooser.close()
chooser.onclick = (e) => {
  if (e.target === chooser) chooser.close()
}
chooser.onclose = () => stage.showPoster(background())
chooser.onkeydown = (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || !e.key.startsWith('Arrow')) return
  const grid = el('#grid')
  const items = [...grid.querySelectorAll('button')]
  const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
  const step =
    e.key === 'ArrowUp'
      ? -columns
      : e.key === 'ArrowDown'
        ? columns
        : e.key === 'ArrowRight'
          ? 1
          : -1
  e.preventDefault()
  const index = items.indexOf(document.activeElement as HTMLButtonElement)
  items[index < 0 ? 0 : (index + step + items.length) % items.length].focus()
}
el('#previous-course').onclick = () => cycle(-1)
el('#next-course').onclick = () => cycle(1)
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
  const node = target.closest<HTMLElement>('[data-preview]')
  if (!node) return
  const escape = node.dataset.activity === 'escape' || node.hasAttribute('data-escape')
  return posterFor(node.dataset.preview as Course, escape)
}
document.addEventListener('pointerover', (e) => {
  if (e.pointerType === 'touch' || page === 'Garage') return
  const id = previewFor(e.target)
  if (id) stage.showPoster(id)
})
document.addEventListener('pointerout', (e) => {
  if (e.pointerType === 'touch' || !previewFor(e.target) || previewFor(e.relatedTarget)) return
  const focus = document.querySelector(':focus-visible')
  stage.showPoster(previewFor(focus) ?? background())
})
document.addEventListener('focusin', (e) => {
  const id = previewFor(e.target)
  if (id && page !== 'Garage' && (e.target as Element).matches(':focus-visible'))
    stage.showPoster(id)
})
document.addEventListener('focusout', (e) => {
  if (previewFor(e.target) && !previewFor(e.relatedTarget)) stage.showPoster(background())
})
document.addEventListener('click', (e) => {
  const target = (e.target as Element).closest('button')
  if (!target) return
  const d = target.dataset
  if (d.page) openPage(d.page as Page)
  if (d.mode) {
    mode = readMode(d.mode)
    select(modeCourse(mode, course))
  }
  if (d.course) {
    chooser.close()
    if (page !== 'Home') openPage('Home')
    mode = readMode(d.filter ?? null)
    select(d.course as Course)
  }
  if (d.round !== undefined) {
    const { course, event } = cup(p, collection).rounds[Number(d.round)]
    location.assign(playLink(course, event.id) + '&cup=' + collection)
  }
  if (d.activity) location.assign(playLink(d.preview as Course, d.event, readMode(d.activity)))
  if (d.paint) {
    swatch = Number(d.paint)
    configure()
  }
  if (target.id === 'equip' && equip(p, swatch)) {
    balance()
    configure()
    if (!saveProfile(p)) setText(el('#equip'), 'Storage unavailable')
  }
})
function cycle(delta: number) {
  const choices = coursesFor(mode, collection)
  select(choices[(choices.indexOf(course) + choices.length + delta) % choices.length])
}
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
  if (planner.open || styles.dialog.open || chooser.open || e.metaKey || e.altKey || e.ctrlKey)
    return
  if (e.code === 'Escape') {
    openPage('Home')
    el('#play').focus()
    return
  }
  const from = e.target as HTMLElement
  if (from instanceof HTMLInputElement || from instanceof HTMLSelectElement) return
  const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
  if (dir) {
    if (from.matches('[data-paint], [data-style], [data-camera], [data-mode], nav button')) {
      const group = [...from.parentElement!.querySelectorAll('button')]
      const index = group.findIndex((b) => b === from)
      const button = group[(index + dir + group.length) % group.length]
      button.focus()
      if (button.id !== 'collection') button.click()
    } else if (page === 'Home') cycle(dir)
    else if (page !== 'Cup') stepOption(dir)
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const choices = [...content.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    if (!choices.length || panel.hidden || content.hidden) return
    e.preventDefault()
    const i = choices.findIndex((b) => b === from)
    choices[Math.max(0, Math.min(choices.length - 1, i + (e.key === 'ArrowUp' ? -1 : 1)))].focus()
  }
  if (e.code === 'KeyC' && !e.repeat && page === 'Home')
    el('#camera-options [aria-pressed=false]').click()
  if (e.code === 'Enter' && page === 'Home' && from === document.body) play()
})
addEventListener('pageshow', (e) => {
  if (!e.persisted) return
  styles.update(posterFor(course, mode === 'escape'))
  p = loadProfile()
  swatch = p.paint
  showVehicle()
  balance()
  setDaily()
  openPage(page, picker.value)
})
balance()
setDaily()
select(course)
openPage(
  query.get('tab') === 'cup' ? 'Cup' : query.get('tab') === 'events' ? 'Events' : 'Home',
  query.get('group') ?? undefined,
)
document.body.dataset.state = 'home'
if (query.get('home') === 'extras') browse('extras', 'all')
