import { carCourse } from '../shared/courseKinds.ts'
import './session.css'
import { el, setText } from '../shared/dom.ts'
import {
  Run,
  scoreDuration,
  calendar,
  disciplines,
  cup,
  courses,
  eventKey,
  level,
  loadProfile,
  medals,
  metric,
  objective,
  record,
  saveProfile,
  survival,
  timed,
  unlocked,
  type Sample,
  type Course,
} from './career.ts'
import { homeLink, link, playLink, preview, query } from './links.ts'
import { activityFor } from './activities.ts'

const touch = matchMedia('(pointer:coarse)').matches
const tips: Record<Course, string> = {
  timber: touch
    ? 'Auto throttle · Drag to steer · Pull down to brake'
    : 'W power · A / D steer · S brake · Space drift',
  strait: touch
    ? 'Drag up for thrust · Steer through the buoys'
    : 'W power · A / D steer · S reduce thrust',
  glacier: touch
    ? 'Drag up for power · Down to brake and reverse'
    : 'W power · A / D steer · Hold S to reverse',
  plunge: touch
    ? 'Drag to steer · Pull down to brake before a drop'
    : 'W power · A / D steer · S brake before a drop',
  rally: touch
    ? 'Auto throttle · Drag to steer · Pull down to brake'
    : 'W accelerate · A / D steer · S brake · Space drift',
  pass: touch ? 'Drag sideways to steer and up for speed' : 'W for speed · A / D steer · Space brake',
  park: touch
    ? 'Release Jump, then steer in the air for tricks'
    : 'Release J to jump · Steer in the air to spin or flip',
  sea: touch ? 'Drag up for thrust · Steer toward 000°' : 'W for thrust · A / D steer toward 000°',
  wave: touch
    ? 'Drag up for thrust · Steer clear of wrecks and buoys'
    : 'W for thrust · A / D dodge wrecks and buoys',
}
const skills: Record<Course, string> = {
  timber: 'Drift through the forest bends',
  strait: 'Skim the headlands',
  glacier: 'Carve through the bends',
  plunge: 'Land jumps and drift on gravel',
  rally: 'Drift through turns',
  pass: 'Carve at speed',
  park: 'Land jumps and tricks',
  sea: 'Skim the rocks',
  wave: 'Clear rows of wrecks',
}
export function session(course: Course) {
  const events = calendar[course]
  const id = query.get('event')
  const index = events.findIndex((e) => e.id === id)
  const profile = loadProfile()
  const event =
    id === 'survival'
      ? survival(course)
      : index >= 0 && unlocked(profile, course, index)
        ? events[index]
        : disciplines[course]?.find((e) => e.id === id)
  const home = homeLink(course)
  const dialog = el<HTMLDialogElement>('dialog')
  const back = el<HTMLAnchorElement>('header a')
  back.href = home
  dialog.insertAdjacentHTML(
    'beforeend',
    `<div id="wl-links"><a href="${home}">Wildline home</a><button id="wl-photo">Photo mode</button></div>`,
  )
  el('#wl-photo').onclick = (ev) => {
    ev.stopPropagation()
    dialog.classList.add('wl-photo')
    document.body.classList.add('wl-photo')
    const exit = () => {
      dialog.classList.remove('wl-photo')
      document.body.classList.remove('wl-photo')
      dialog.removeEventListener('click', exit)
      dialog.removeEventListener('close', exit)
    }
    dialog.addEventListener('click', exit)
    dialog.addEventListener('close', exit)
  }
  if (!event || preview)
    return {
      event: undefined,
      run: undefined,
      playing: undefined,
      restart: undefined,
      update: undefined,
      key: undefined,
      ready() {
        if (preview) parent.postMessage('wildline-ready', location.origin)
      },
    }
  const e = event
  const key = eventKey(course, e)
  document.body.dataset.event = course
  const touring = query.has('cup')
  const hub = touring
    ? link({ home: course, tab: 'cup' })
    : home + '&tab=events&group=' + activityFor(course, e)
  let run = new Run(course, e)
  let phase: 'brief' | 'play' | 'results' = 'brief'
  let begin: () => void
  const nodes = [...document.body.children].filter((n): n is HTMLElement => n instanceof HTMLElement)
  function block(active: boolean) {
    for (const node of nodes) node.inert = active
  }
  block(true)
  document.body.insertAdjacentHTML(
    'beforeend',
    `
 <div id="wl-hud" hidden><span></span><strong></strong><div><i></i></div><b></b><small></small></div>
 <div id="wl-overlay" role="dialog" aria-modal="true"><div id="wl-card"></div></div>`,
  )
  const overlay = el('#wl-overlay'),
    card = el('#wl-card'),
    hud = el('#wl-hud')
  const readout = el('#wl-hud strong'),
    line = el('#wl-hud span'),
    bar = el('#wl-hud i'),
    score = el('#wl-hud b'),
    chain = el('#wl-hud small')
  const label = `<small>${courses[course].name}　/　${e.brief ? (e.ride ?? (e.kind === 'haul' ? 'Fishing' : courses[course].sport)) : e.name}</small>`
  const resultsLabel = `<small>${courses[course].name}　/　${e.name}</small>`
  const goHome = `<a href="${home}">Home</a>`
  const goals = e.marks.map((v, i) => `<span>${medals[i + 1]} <b>${metric(e, v)}</b></span>`).join('')
  function start() {
    phase = 'play'
    run = new Run(course, e)
    overlay.hidden = true
    hud.hidden = false
    block(false)
    begin()
    paint()
  }
  function paint() {
    const target = e.kind === 'survival' ? e.distance * run.checkpoint : e.distance
    const goal = e.kind === 'score' ? e.marks.find((mark) => run.score < mark) : undefined
    setText(
      line,
      e.kind === 'survival' ? 'Checkpoint ' + run.checkpoint : goal ? 'Target ' + goal : e.name,
    )
    setText(
      readout,
      (timed(e) && e.kind !== 'haul' ? metric(e, run.value) : Math.ceil(run.remaining) + ' s') +
        (target ? '　' + Math.max(0, Math.ceil(target - run.distance)) + ' m left' : ''),
    )
    const fraction =
      e.kind === 'haul'
        ? run.progress
        : e.kind === 'survival'
          ? 1 - (target - run.distance) / e.distance
          : target
            ? run.distance / target
            : 1 - run.remaining / scoreDuration
    bar.style.width = Math.min(100, 100 * fraction) + '%'
    setText(score, run.detail || run.score + ' ADR' + (run.combo ? '　×' + run.multiplier : ''))
    setText(
      chain,
      run.detail
        ? run.split || (run.penalty ? '+' + run.penalty + ' s penalty' : '')
        : run.notice > 0
          ? run.label
          : run.combo
            ? 'Banking +' + run.combo
            : timed(e) && run.penalty
              ? '+' + run.penalty + ' s penalty'
              : '',
    )
  }
  function finish() {
    phase = 'results'
    block(true)
    hud.hidden = true
    const p = loadProfile()
    const oldLevel = level(p)
    const reward = record(p, run)
    const saved = saveProfile(p)
    const next = index >= 0 && run.medal ? events[index + 1] : undefined
    const rounds = cup(p).rounds
    const round = rounds.findIndex((r) => r.course === course && r.event === e)
    const onward = touring && round >= 0 && run.medal ? rounds[round + 1] : undefined
    const nextLink = onward
      ? playLink(onward.course, onward.event.id) + '&cup=1'
      : next && !touring
        ? playLink(course, next.id)
        : undefined
    const success = run.end === 'Finished'
    const result = success ? medals[run.medal] : run.end
    card.innerHTML =
      resultsLabel +
      `<strong>${result}</strong>
   <p>${metric(e, run.value)} · ${e.kind === 'score' ? Math.floor(run.distance) + ' m' : run.detail || run.bank + ' Adrenaline'}</p>
   <p>${reward.improved ? 'Personal best' : reward.best !== undefined ? 'Best ' + metric(e, reward.best) : 'Attempt ended'}${run.penalty && timed(e) ? ' · +' + run.penalty + ' s included' : ''}</p>
   <div class="wl-goals">${goals}</div>
   ${reward.promotion ? '<p>Wildline Cup · ' + medals[cup(p).tier] + ' · +' + reward.promotion * 500 + ' CR included</p>' : ''}<p class="wl-reward">+${reward.xp} XP　 +${reward.credits} CR ${reward.bonus ? '· Daily bonus' : ''}${oldLevel !== level(p) ? ' · Level ' + level(p) : ''}</p>
   ${saved ? '' : '<p>Storage unavailable. Run could not be saved.</p>'}
   <button id="wl-go">Run again　›</button>
   <div class="wl-options">${goHome}<a href="${hub}">${touring ? 'Cup' : 'Events'}</a>${nextLink && saved ? `<a href="${nextLink}">Next ${touring ? 'round' : 'event'} ›</a>` : ''}</div>`
    overlay.hidden = false
    el('#wl-go').onclick = start
    return saved && reward.improved
  }
  addEventListener(
    'keydown',
    (ev) => {
      if (phase === 'play' || ev.metaKey || ev.ctrlKey) return
      ev.stopImmediatePropagation()
      if (ev.repeat || ev.target instanceof HTMLAnchorElement) return
      if (ev.code === 'Enter' || ev.code === 'Space') {
        ev.preventDefault()
        document.getElementById('wl-go')?.click()
      }
      if (ev.code === 'Escape') location.assign(home)
    },
    true,
  )
  const game = {
    key,
    event: e,
    get run() {
      return run
    },
    get playing() {
      return phase === 'play'
    },
    ready(onStart: () => void) {
      begin = onStart
      const best = profile.records[key]?.top[0]
      let instructions = tips[course]
      if (e.kind === 'haul')
        instructions = touch
          ? 'Drag to steer · Tap Winch near the yellow marker'
          : 'W / S thrust · Space neutral · E winch'
      if (e.kind === 'score' && e.ride)
        instructions += touch ? ' · Hold Trick to grab' : ' · Hold J in air to grab'
      card.innerHTML =
        label +
        `<strong>${e.brief ? e.name : e.kind === 'score' ? 'Score attack' : e.kind === 'trial' ? 'Time trial' : e.kind === 'clean' ? 'Clean run' : 'Survival'}</strong>
   <p>${objective(course, e)}</p>
   <div class="wl-goals">${goals}</div>
   ${e.kind === 'score' && !e.ride ? `<p>${skills[course]} and chain high speeds for up to 5×. Crash before banking and the chain is lost.</p>` : ''}
   <p>${instructions}</p>
   ${best !== undefined && ((carCourse(course) && e.id !== 'race') || (course === 'pass' && e.ride)) && timed(e) ? '<p>Chase your best run’s blue ghost.</p>' : ''}
   <button id="wl-go">Start run　›</button>
   <div class="wl-options">${goHome}${best !== undefined ? '<span>Best ' + metric(e, best) + '</span>' : ''}<a href="${hub}">${touring ? 'Cup' : 'Events'}</a></div>`
      el('#wl-go').onclick = start
    },
    restart: start,
    update(dt: number, s: Sample) {
      if (phase !== 'play') return
      run.update(dt, s)
      if (run.end) return { best: finish() }
      paint()
    },
  }
  return game
}
