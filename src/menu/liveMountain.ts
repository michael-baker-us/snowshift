import { readCamera, readStyle } from '../shared/art.ts'
import { limited, mobile, recovery } from '../game/launch.ts'
import { el } from '../shared/dom.ts'
import type { MountainFrame, RideStage } from '../game/rideHost.ts'
import { SnowAudio } from '../snow/audio/audio.ts'
import { courses, type SnowLevel } from '../snow/terrain/levels.ts'
import { playLink, query } from '../game/links.ts'

// Reuse the mountain across style changes. Keep the poster swipe responsive
// while the player is browsing quickly.
export function liveMountain(level: () => SnowLevel, onHome: () => void) {
  const sound = new SnowAudio()
  if (!mobile && typeof requestIdleCallback === 'function') {
    requestIdleCallback(() => {
      if (!document.hidden && !pending && !riding()) sound.prepare()
    })
  }
  const play = el<HTMLButtonElement>('#play')
  const wait = el<HTMLDialogElement>('#launch-wait')
  const menu = [el('header'), el('main')]
  const wheel = el('#wheel')
  const title = document.title
  let frame: MountainFrame | undefined
  let stage: RideStage | undefined
  let key = ''
  let switching: { target: string } | undefined
  let waitTimer = 0
  let previousSelection = -Infinity
  let burst = 0
  let timer = 0
  let timeout = 0
  let heartbeat = 0
  let presenting = false
  let warmTimer = 0
  let prepared = false
  let warming: { controller: AbortController; done: Promise<void> } | undefined
  const preparing = el('#launch-wait .kicker')
  let lifetime: AbortController | undefined
  let fallback = recovery
  let failed = ''
  const playText = el('#play strong')
  let pending = ''
  let angle: number | undefined
  let returning = false
  const riding = () => document.body.dataset.state === 'riding'

  function release() {
    clearTimeout(timer)
    clearTimeout(timeout)
    clearTimeout(warmTimer)
    warming?.controller.abort()
    warming = undefined
    prepared = false
    preparing.textContent = 'Preparing run'
    const previous = frame
    frame = stage = undefined
    switching = undefined
    lifetime?.abort()
    lifetime = undefined
    presenting = false
    previous?.remove()
    key = ''
  }

  function setPending(search: string) {
    pending = search
    play.setAttribute('aria-busy', String(!!search))
    for (const item of menu) item.inert = !!search
    clearTimeout(waitTimer)
    if (!search) {
      wait.close()
      return
    }
    // A ready preview goes straight to the ride. Leave the scene visible
    // and give immediate feedback on the button for short waits.
    waitTimer = window.setTimeout(() => {
      el('#launch-status').textContent = courses[level()].name
      wait.showModal()
    }, 300)
  }
  function cancelLaunch() {
    if (!pending) return
    setPending('')
    sound.pause()
    play.focus({ preventScroll: true })
  }
  wait.oncancel = cancelLaunch
  el('#cancel-launch').onclick = cancelLaunch
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pending) {
      e.preventDefault()
      cancelLaunch()
    }
  })

  function sync() {
    if (frame && !frame.hasAttribute('data-browsing'))
      stage?.preview(playLink(level()), readCamera(query), angle)
  }

  // Prepare expensive first draws while the summit is live, once the user
  // has stopped swiping. A launch joins that job and stays cancellable.
  function warm(scene: RideStage) {
    if (
      stage !== scene ||
      !scene.prepareStyles ||
      prepared ||
      warming ||
      switching ||
      document.hidden
    )
      return
    clearTimeout(warmTimer)
    const controller = new AbortController()
    const { signal } = controller
    const done = scene
      .prepareStyles(signal, (ready, total) => {
        heartbeat = performance.now()
        preparing.textContent = 'Preparing styles · ' + ready + ' / ' + total
      })
      .catch((error) => {
        if (!signal.aborted) console.warn('Style preparation interrupted', error)
      })
      .finally(() => {
        if (warming?.controller !== controller) return
        warming = undefined
        preparing.textContent = 'Preparing run'
        prepared = !switching
        enter()
      })
    warming = { controller, done }
  }

  function enter(search = pending) {
    if (!search || !frame || !stage || switching || document.hidden) return
    warm(stage)
    if (warming) {
      if (!pending) {
        sound.start()
        setPending(search)
      }
      return
    }
    if (pending) setPending('')
    history.pushState({ riding: true }, '', search)
    document.title = 'Snowshift · ' + courses[level()].name
    document.body.dataset.state = 'riding'
    for (const motion of frame.getAnimations()) motion.cancel()
    frame.inert = false
    frame.focus()
    heartbeat = performance.now()
    stage.ride(search)
  }

  function leave() {
    if (!riding()) return
    const saved = stage?.stop()
    if (saved === null) release()
    else if (saved) restoreSettings(saved)
    if (frame) frame.inert = true
    document.title = title
    document.body.dataset.state = 'home'
    returning = false
    onHome()
    play.focus({ preventScroll: true })
  }

  addEventListener('popstate', () => {
    if (!new URLSearchParams(location.search).has('level')) leave()
    else location.reload() // Forward to a bookmarked run uses the normal direct entry.
  })

  function restoreSettings(search: string) {
    // Also preserve in-run edits when preferences cannot be stored locally.
    const next = new URLSearchParams(search)
    for (const name of ['lighting', 'weather', 'rider', 'style']) {
      const value = next.get(name)
      if (value === null) query.delete(name)
      else query.set(name, value)
    }
  }
  function home() {
    if (!riding() || returning) return
    returning = true
    history.back()
  }

  function safeArea() {
    const root = frame?.contentDocument?.documentElement
    if (!root) return
    // iOS exposes the safe area on the top-level viewport, not the frame.
    const computed = getComputedStyle(document.body)
    for (const edge of ['top', 'right', 'bottom', 'left']) {
      const name = '--safe-' + edge
      root.style.setProperty(name, computed.getPropertyValue(name))
    }
  }
  addEventListener('resize', safeArea)

  const selection = () => level() + '/' + readStyle(query)
  const canRestyle = () =>
    (!limited || !!stage?.prepareStyles) && !fallback && !!stage && key.startsWith(level() + '/')

  // Keep recovery in the same carousel. Never navigate the parent to a
  // bare renderer or repeatedly restart a device that has already failed.
  function interrupt(pane: MountainFrame, error?: unknown) {
    if (frame !== pane) return
    if (error) console.warn('Mountain interrupted', error)
    const wasRiding = riding()
    const retry = !fallback
    if (wasRiding) restoreSettings(location.search)
    release()
    if (wasRiding) {
      sound.pause()
      document.title = title
      document.body.dataset.state = 'home'
      returning = false
    }
    fallback = true
    if (!retry) {
      failed = selection()
      cancelLaunch()
    }
    if (wasRiding) onHome()
    if (retry) prepare()
    else playText.textContent = 'Retry'
  }

  // An iframe can stop producing frames without throwing (including on
  // a dropped device). Idle tabs and native dialogs are not failed runs.
  function watch(pane: MountainFrame) {
    if (frame !== pane) return
    const now = performance.now()
    const starting = !stage || !!switching || !!warming
    if (document.hidden || (!starting && !riding() && !pane.rideHost?.visible)) heartbeat = now
    const deadline = presenting ? 4500 : starting ? 16000 : 6000
    if (now - heartbeat > deadline) return interrupt(pane)
    timeout = window.setTimeout(() => watch(pane), 1000)
  }

  // The menu selects an absolute target. Only its latest selection can be
  // revealed or handed to Drop in, even when returning to the first look.
  async function restyle(scene: RideStage) {
    const target = selection()
    if (switching?.target === target) return
    const job = { target }
    switching = job
    heartbeat = performance.now()
    try {
      if (warming) {
        warming.controller.abort()
        await warming.done
        if (switching !== job) return
      }
      await scene.restyle(readStyle(query))
    } catch {
      if (switching !== job) return
      // Fall back to a normal single-renderer load.
      release()
      prepare()
      return
    }
    if (switching !== job) return
    switching = undefined
    key = target
    if (key !== selection()) return
    frame?.removeAttribute('data-browsing')
    sync()
    scheduleWarmup(scene)
    enter()
  }

  function scheduleWarmup(scene: RideStage) {
    clearTimeout(warmTimer)
    if (scene.prepareStyles && !prepared && !pending)
      warmTimer = window.setTimeout(() => {
        if (frame?.rideHost?.visible && !riding()) warm(scene)
      }, 850)
  }

  function prepare() {
    if (document.hidden || document.body.dataset.page !== 'Home') return
    if (failed === selection()) return
    if (frame && !frame.hasAttribute('data-browsing')) return
    if (stage && canRestyle()) return void restyle(stage)
    release()
    key = selection()
    const pane: MountainFrame = document.createElement('iframe')
    frame = pane
    pane.id = 'mountain'
    pane.title = 'Ride ' + courses[level()].name
    pane.inert = true
    pane.src = playLink(level()) + (fallback ? '&lite&webgl' : '')
    lifetime = new AbortController()
    pane.rideHost = {
      signal: lifetime.signal,
      sound,
      home,
      get expanded() {
        return wheel.dataset.category !== 'mountain'
      },
      get visible() {
        // Skip idle GPU work behind the picker, map and comparison.
        return !pane.hasAttribute('data-browsing') && !document.querySelector('dialog[open]')
      },
      styleChanged(style, search) {
        if (frame !== pane || !riding()) return
        key = level() + '/' + style
        if (location.search !== '?' + search) history.replaceState(history.state, '', '?' + search)
      },
      presenting() {
        if (frame !== pane) return
        presenting = true
        heartbeat = performance.now()
      },
      // Frame callbacks do not prove that a pending compile is progressing.
      // During loading only actual work and presentation count.
      loading() {
        if (frame === pane && !presenting) heartbeat = performance.now()
      },
      heartbeat() {
        if (frame === pane && stage && !warming && !switching) heartbeat = performance.now()
      },
      ready(scene) {
        if (frame !== pane) return
        heartbeat = performance.now()
        presenting = false
        safeArea()
        stage = scene
        sync()
        pane.dataset.live = ''
        scheduleWarmup(scene)
        enter()
      },
      failed(error) {
        interrupt(pane, error)
      },
    }
    heartbeat = performance.now()
    watch(pane)
    document.body.prepend(pane)
  }

  function update(editing: boolean, degrees?: number) {
    angle = degrees
    if (riding() || document.body.dataset.page !== 'Home') return
    clearTimeout(timer)
    if (failed === selection()) {
      playText.textContent = 'Retry'
      return
    }
    failed = ''
    const current = !switching && key === selection()
    frame?.toggleAttribute('data-browsing', !current)
    if (current) return sync()
    if (editing || (switching && key === selection())) return prepare()
    // A run of taps roughly 700 ms apart can start a renderer for
    // every skipped peak. Give those taps time to settle after the
    // second change. Editing and Drop in always bypass the delay.
    const now = performance.now()
    burst = now - previousSelection < 980 ? burst + 1 : 0
    if (key) previousSelection = now
    const delay = !key ? 0 : canRestyle() ? 85 : [135, 300, 825][Math.min(2, burst)]
    timer = window.setTimeout(prepare, delay)
  }

  function launch(trail?: number) {
    if (riding() || pending) return
    // Unlock Web Audio on the original tap, including a cold launch.
    if (failed) {
      failed = ''
      playText.textContent = level() === 'crown' || level() === 'prism' ? 'Race' : 'Drop in'
    }
    const route = trail ?? Number(query.get('trail'))
    const link = playLink(level()) + (route ? '&trail=' + route : '')
    clearTimeout(timer)
    prepare()
    if (stage && !switching && !document.hidden) return enter(link)
    sound.start()
    setPending(link)
  }

  addEventListener('visibilitychange', () => {
    heartbeat = performance.now()
    if (document.hidden || riding()) return
    prepare()
    enter()
  })
  addEventListener('pagehide', (event) => {
    sound.pause()
    if (!event.persisted) release()
  })
  return { update, launch, release, sound, busy: () => !!pending || riding() }
}
