import type { CrownClock } from '../crown/clock.ts'
import { start } from '../crown/clock.ts'
import { finish as end } from '../crown/layout.ts'
import { riders } from '../../game/riders.ts'
import { el, setText } from '../../shared/dom.ts'
import type { Sled } from '../physics/sled.ts'
import { finish, gaps, sectors, startLine } from './route.ts'
import { raceTime, type Trial, type Category } from './trial.ts'
import './score.css'

export function scoreboard(restart: () => void, crown = false) {
  const labels = crown ? ['Hollow Crown'] : sectors
  const from = crown ? start : startLine,
    to = crown ? end : finish
  const key = (category: Category) =>
    (crown ? 'snowshift.crown.v3.' : 'snowshift.prism.v5.') + category
  function record(category: Category): number[] {
    try {
      const times = JSON.parse(localStorage.getItem(key(category)) ?? '[]')
      if (
        Array.isArray(times) &&
        times.length === labels.length &&
        times.every((t, i) => Number.isFinite(t) && t > (times[i - 1] ?? 0))
      )
        return times
    } catch {
      /* A private session can still race. */
    }
    return []
  }

  el('.instruments').insertAdjacentHTML(
    'beforeend',
    `
    <div id="race-hud">
      <div id="race-sector"></div>
      <time id="race-time">0:00.000</time>
      <div id="race-line"><span></span></div>
    </div>`,
  )
  const result = document.createElement('dialog')
  result.id = 'race-result'
  result.setAttribute('aria-labelledby', 'finish-title')
  result.innerHTML = `
    <div class="race-kicker">♦♦ &nbsp; ${crown ? 'Hollow Crown' : 'Prism Plunge'} &nbsp; / &nbsp; <span id="finish-rider"></span></div>
    <h2 id="finish-title"></h2>
    <time id="finish-time"></time>
    <div id="race-best"></div>
    <ol>${labels.map((name) => '<li><span>' + name + '</span><time></time></li>').join('')}</ol>
    <div id="race-stats"></div>
    <button id="retry" class="primary" autofocus>Race again <svg><use href="#return" /></svg></button>
    <button id="race-home">Choose a mountain</button>`
  document.body.append(result)
  const label = el('#race-sector')
  const clock = el('#race-time')
  const fill = el('#race-line span')
  const hud = el('#race-hud')
  const times = result.querySelectorAll<HTMLElement>('li time')
  el('#retry').onclick = restart
  el('#race-home').onclick = () => {
    result.close()
    el('header a').click()
  }
  result.oncancel = (e) => e.preventDefault()
  result.onkeydown = (e) => {
    if (e.code === 'KeyR' && !e.repeat) {
      e.stopPropagation()
      restart()
    }
  }
  let current: Category | undefined
  let best: number[] = []
  function show(t: Trial | CrownClock, category: Category) {
    const pb = best[labels.length - 1]
    const improved = !pb || t.elapsed < pb
    if (improved) {
      try {
        localStorage.setItem(key(category), JSON.stringify(t.splits))
      } catch {
        /* Session only. */
      }
      best = t.splits.slice()
    }
    setText(el('#finish-rider'), category === 'mixed' ? 'Mixed riders' : riders[category].name)
    setText(el('#finish-title'), pb && improved ? 'New personal best' : 'Finish')
    setText(el('#finish-time'), raceTime(t.elapsed))
    setText(
      el('#race-best'),
      pb && improved
        ? 'Faster by ' + (pb - t.elapsed).toFixed(3) + ' s'
        : 'Personal best  ' + raceTime(best[labels.length - 1]),
    )
    times.forEach((node, i) => setText(node, raceTime(t.splits[i] - (t.splits[i - 1] ?? 0))))
    setText(
      el('#race-stats'),
      !('cleared' in t)
        ? ''
        : t.cleared +
            ' / ' +
            gaps.length +
            ' gaps cleared   ·   ' +
            t.misses +
            (t.misses === 1 ? ' ravine drop' : ' ravine drops'),
    )
    result.showModal()
  }
  return {
    reset() {
      result.close()
      hud.removeAttribute('data-cleared')
      fill.style.transform = 'scaleX(0)'
      setText(clock, '0:00.000')
      setText(label, 'Start')
    },
    update(s: Sled) {
      const trial = s.crown ?? s.trial!
      const category = trial.category
      if (!category) return false
      if (current !== category) {
        current = category
        best = record(category)
      }
      setText(clock, raceTime(trial.elapsed))
      hud.toggleAttribute('data-cleared', s.trial?.justCleared ?? false)
      fill.style.transform = 'scaleX(' + Math.max(0, Math.min(1, (s.d - from) / (to - from))) + ')'
      if (trial.complete) {
        show(trial, category)
        return true
      }
      if (crown) {
        setText(
          label,
          s.d < 430
            ? 'Crown Gate'
            : s.d < 1000
              ? 'Switchyard'
              : s.d < 1340
                ? 'Crown Spiral'
                : 'Finish bowl',
        )
        return false
      }
      const i = trial.splits.length
      const split = trial.splits[i - 1]
      if (split && trial.elapsed - split < 2.3) {
        const gap = split - best[i - 1]
        const time = Number.isFinite(gap)
          ? (gap > 0 ? '+' : '') + gap.toFixed(2) + ' s'
          : raceTime(split)
        setText(label, 'Split ' + i + '   ' + time)
      } else {
        setText(
          label,
          (s.trial?.justCleared ?? false) ? 'Gap cleared' : '0' + (i + 1) + ' / ' + sectors[i],
        )
      }
      return false
    },
  }
}
