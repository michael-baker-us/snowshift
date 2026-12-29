import { rideHost } from './rideHost.ts'
import { mobileDisplay } from './quality.ts'

// Entry normalizes retired links before recovery records the active level.
export const launchParams = new URLSearchParams(location.search)
export const mobile = mobileDisplay(
  matchMedia('(pointer: coarse)').matches,
  navigator.userAgent,
  navigator.maxTouchPoints,
)
export const forecastPreview = launchParams.has('forecast') && window.parent !== window
export const compact = mobile || launchParams.has('lite') || forecastPreview
export let recovery = launchParams.has('lite') && launchParams.has('webgl')

// A killed WebContent process can't run a catch block. If the browser reopens
// the same level before it drew its first frames, try the small WebGL path once.
const key = 'wildline.loading'
let pending = ''

function clearLoad() {
  if (!pending) return
  try {
    if (sessionStorage.getItem(key) === pending) sessionStorage.removeItem(key)
  } catch {
    /* Storage is optional. */
  }
  pending = ''
}

export function loadFailed() {
  clearLoad()
  if (rideHost) return rideHost.failed()
  if (forecastPreview) {
    parent.postMessage('wildline-forecast-failed', location.origin)
    return
  }
  if (document.querySelector('#wl-retry')) return
  const retry = new URL(location.href)
  retry.searchParams.set('lite', '')
  retry.searchParams.set('webgl', '')
  const panel = document.createElement('dialog')
  panel.id = 'wl-retry'
  panel.innerHTML =
    '<strong>Graphics interrupted</strong><p>Try this level with reduced graphics.</p><a>Retry</a><a>Home</a>'
  const [again, home] = panel.querySelectorAll('a')
  again.href = retry.href
  home.href = '?home=' + encodeURIComponent(launchParams.get('level') ?? 'pass')
  panel.oncancel = (e) => e.preventDefault()
  document.body.append(panel)
  panel.showModal()
}

export async function launch(start: () => Promise<unknown>) {
  if (mobile && !launchParams.has('preview') && !forecastPreview) {
    try {
      const prior = JSON.parse(sessionStorage.getItem(key) || 'null')
      const level = launchParams.get('level')
      if (prior?.level === level && Date.now() - prior.time < 120_000) {
        if (prior.recovery) {
          sessionStorage.removeItem(key)
          return loadFailed()
        }
        recovery = true
      }
      pending = JSON.stringify({ level, time: Date.now(), recovery })
      sessionStorage.setItem(key, pending)
      addEventListener('pagehide', clearLoad, { once: true })
    } catch {
      /* Private browsing can restrict tab storage. */
    }
  }
  try {
    await start()
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(clearLoad)))
  } catch (error) {
    if (rideHost) {
      // During navigation WebKit rejects pending asset requests before
      // pagehide. Let the retiring document close before reporting a fault.
      clearLoad()
      const host = rideHost
      requestAnimationFrame(() => host.failed(error))
      return
    }
    console.error(error)
    loadFailed()
  }
}
