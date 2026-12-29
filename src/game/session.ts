import { carCourse, mountainCourse } from '../shared/courseKinds.ts'
import './session.css'
import { el, setText } from '../shared/dom.ts'
import {
  Run,
  scoreDuration,
  calendar,
  disciplines,
  escapeFor,
  cup,
  collectionOf,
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
import { TouchControls } from './touch.ts'

const tips: Record<Course, string> = {
  surf: 'A / D carve · W pump · S stall · Release J to jump, then steer to spin or flip',
  timber: 'W power · A / D steer · S brake · Space drift',
  strait: 'W power · A / D steer · S reduce thrust',
  glacier: 'W power · A / D steer · Hold S to reverse',
  plunge: 'W power · A / D steer · S brake before a drop',
  rally: 'W accelerate · A / D steer · S brake · Space drift',
  aurora: 'Carve between the birches · W tuck · S brake',
  cinder: 'Ride the banks · A / D turn · S brake',
  cloudbreak: 'Release J on a lip · Steer in the air to spin',
  pass: 'W for speed · A / D steer · Space brake',
  park: 'Release J to jump · Steer in the air to spin or flip',
  sea: 'W for thrust · A / D steer toward 000°',
  wave: 'W for thrust · A / D dodge wrecks and buoys',
}
const skills: Record<Course, string> = {
  surf: 'Link cutbacks, barrel rides and aerials',
  timber: 'Drift through the forest bends',
  strait: 'Skim the headlands',
  glacier: 'Carve through the bends',
  plunge: 'Land jumps and drift on gravel',
  rally: 'Drift through turns',
  aurora: 'Link turns through the glades',
  cinder: 'Carve the banks and thread the spires',
  cloudbreak: 'Launch off the wind lips and land tricks',
  pass: 'Carve at speed',
  park: 'Land jumps and tricks',
  sea: 'Skim the rocks',
  wave: 'Clear rows of wrecks',
}
export function session(course: Course) {
  const touch = new TouchControls(course)
  const events = calendar[course]
  const id = query.get('event')
  const escape = escapeFor(course)
  const index = events.findIndex((e) => e.id === id)
  const profile = loadProfile()
  const event =
    id === 'survival'
      ? survival(course)
      : index >= 0 && unlocked(profile, course, index)
        ? events[index]
        : escape?.id === id
          ? escape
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
      touch,
      escape: undefined,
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
  if (e.kind === 'escape') document.body.dataset.escape = e.id
  // Older links used cup=1 for the original Wildline Cup.
  const tour = query.get('cup') === 'snow' ? 'snow' : 'extras'
  const touring = query.has('cup')
  const hub = touring
    ? link({ home: collectionOf(course) === tour ? course : 'rally', tab: 'cup' })
    : home + '&tab=events&group=' + activityFor(course, e)
  let run = new Run(course, e)
  let phase: 'brief' | 'play' | 'results' = 'brief'
  let begin: () => void
  const nodes = [...document.body.children].filter(
    (n): n is HTMLElement => n instanceof HTMLElement,
  )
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
  const goals = e.marks
    .map((v, i) => `<span>${medals[i + 1]} <b>${metric(e, v)}</b></span>`)
    .join('')
  if (run.escape) {
    hud.insertAdjacentHTML(
      'beforeend',
      '<button id="rear-view" title="Hold to look back · V" aria-label="Hold to look back">Look back <span>↓</span></button>',
    )
    const back = el('#rear-view')
    const release = () => {
      run.escape!.lookingBack = false
    }
    back.onpointerdown = (ev) => {
      ev.preventDefault()
      back.setPointerCapture(ev.pointerId)
      run.escape!.lookingBack = true
    }
    back.onpointerup = back.onpointercancel = back.onlostpointercapture = release
    back.oncontextmenu = () => false
    addEventListener('keydown', (ev) => {
      if (ev.code === 'KeyV' && !dialog.open && !ev.metaKey && !ev.ctrlKey)
        run.escape!.lookingBack = true
    })
    addEventListener('keyup', (ev) => {
      if (ev.code === 'KeyV') release()
    })
    addEventListener('blur', release)
    dialog.addEventListener('close', release)
  }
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
    if (run.escape) {
      const slide = run.escape
      const danger = slide.pressure
      const warning = slide.warning
      setText(line, e.name)
      setText(readout, Math.max(1, Math.ceil(slide.gap)) + ' m lead')
      setText(score, Math.max(0, Math.ceil(e.distance - slide.distance)) + ' m to safety')
      setText(chain, warning || (slide.time < 1 ? 'Go!' : run.split))
      bar.style.width = 100 * Math.min(1, slide.distance / e.distance) + '%'
      hud.dataset.danger = danger > 0.76 ? 'high' : danger > 0.34 ? 'mid' : 'low'
      hud.classList.toggle('falling', !!warning)
      return
    }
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
    const rounds = cup(p, tour).rounds
    const round = rounds.findIndex((r) => r.course === course && r.event === e)
    const onward = touring && round >= 0 && run.medal ? rounds[round + 1] : undefined
    const nextLink = onward
      ? playLink(onward.course, onward.event.id) + '&cup=' + tour
      : next && !touring
        ? playLink(course, next.id)
        : undefined
    const success = run.end === 'Finished'
    const result = success ? (run.escape ? 'Escaped · ' : '') + medals[run.medal] : run.end
    card.innerHTML =
      resultsLabel +
      `<strong>${result}</strong>
   <p>${metric(e, run.value)} · ${e.kind === 'score' ? Math.floor(run.distance) + ' m' : run.detail || run.bank + ' Adrenaline'}</p>
   <p>${reward.improved ? 'Personal best' : reward.best !== undefined ? 'Best ' + metric(e, reward.best) : 'Attempt ended'}${run.penalty && timed(e) ? ' · +' + run.penalty + ' s included' : ''}</p>
   <div class="wl-goals">${goals}</div>
   ${reward.promotions.map(({ title, tier, credits }) => '<p>' + title + ' · ' + medals[tier] + ' · +' + credits + ' CR included</p>').join('')}<p class="wl-reward">+${reward.xp} XP　 +${reward.credits} CR ${reward.bonus ? '· Daily bonus' : ''}${oldLevel !== level(p) ? ' · Level ' + level(p) : ''}</p>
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
      if (
        ev.repeat ||
        ev.target instanceof HTMLAnchorElement ||
        (ev.target as Element)?.closest?.('[data-control]')
      )
        return
      if (ev.code === 'Enter' || ev.code === 'Space') {
        ev.preventDefault()
        document.getElementById('wl-go')?.click()
      }
      if (ev.code === 'Escape') location.assign(home)
    },
    true,
  )
  const game = {
    touch,
    escape: run.escape ? () => run.escape! : undefined,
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
      let instructions = touch.mobile ? '' : tips[course]
      if (!touch.mobile && (course === 'park' || mountainCourse(course)))
        instructions += ' · X to point downhill'
      if (run.escape)
        instructions += touch.mobile
          ? 'Hold Look back to check your lead.'
          : ' · Hold V to look back'
      else if (course === 'surf')
        instructions =
          'Climb left, then turn right for speed. ' +
          (touch.mobile ? 'Release Jump and swipe in the air for tricks.' : instructions)
      else if (touch.mobile && (course === 'park' || mountainCourse(course)))
        instructions = 'Release Jump, then swipe in the air to spin or flip.'
      if (e.kind === 'haul')
        instructions = touch.mobile
          ? 'Slow down near the yellow marker and tap Winch.'
          : 'W / S thrust · Space neutral · E winch'
      if (e.kind === 'score' && e.ride)
        instructions += touch.mobile ? ' Hold Trick to grab.' : ' · Hold J in air to grab'
      card.innerHTML = `<div class="wl-brief">${label}<strong>${e.brief ? e.name : e.kind === 'score' ? 'Score attack' : e.kind === 'trial' ? 'Time trial' : e.kind === 'clean' ? 'Clean run' : 'Survival'}</strong>
   <p>${objective(course, e)}</p>
   <div class="wl-goals">${goals}</div>
   ${e.kind === 'score' && !e.ride ? `<p>${skills[course]} and chain high speeds for up to 5×. Crash before banking and the chain is lost.</p>` : ''}
   ${instructions ? '<p>' + instructions + '</p>' : ''}
   ${best !== undefined && !run.escape && ((carCourse(course) && e.id !== 'race') || (course === 'pass' && e.ride)) && timed(e) ? '<p>Chase your best run’s blue ghost.</p>' : ''}
   </div><div class="wl-start">
   <button id="wl-go">Start run　›</button>
   <div class="wl-options">${goHome}${best !== undefined ? '<span>Best ' + metric(e, best) + '</span>' : ''}<a href="${hub}">${touring ? 'Cup' : 'Events'}</a></div></div>`
      touch.briefing()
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
