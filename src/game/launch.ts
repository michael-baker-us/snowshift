import { rideHost } from './rideHost.ts'
import { appleTouch, mobileDisplay, limitedHardware } from './quality.ts'

// Entry normalizes retired links before recovery records the active level.
export const launchParams = new URLSearchParams(location.search)
export const mobile = mobileDisplay(
  matchMedia('(pointer: coarse)').matches,
  navigator.userAgent,
  navigator.maxTouchPoints,
)
export const ios = appleTouch(navigator.userAgent, navigator.maxTouchPoints)
const hints = navigator as Navigator & {
  deviceMemory?: number
  connection?: { saveData?: boolean }
}
// Some versions of Safari report four cores even on a recent phone.
// Explicit data saving, Lite and crash recovery still opt out of preloading.
export const warmOnSummit = ios && !hints.connection?.saveData && !launchParams.has('lite')
export const limited =
  launchParams.has('lite') ||
  limitedHardware(hints.hardwareConcurrency, hints.deviceMemory, hints.connection?.saveData)
export const compact = mobile || limited
export let recovery = launchParams.has('lite') && launchParams.has('webgl')

// A killed WebContent process can't run a catch block. If the browser reopens
// the same level before it drew its first frames, try the small WebGL path once.
const key = 'wildline.loading'
let pending = ''
let preparing = false

function markLoad() {
  pending = JSON.stringify({ level: launchParams.get('level'), time: Date.now(), recovery })
  try {
    sessionStorage.setItem(key, pending)
  } catch {
    /* Storage is optional. */
  }
}

// Keep the crash guard armed while the summit creates GPU resources, even
// when preparation starts after the first frames have already been shown.
export async function guardPreparation(prepare: () => Promise<void>) {
  preparing = true
  markLoad()
  try {
    await prepare()
  } finally {
    preparing = false
    clearLoad()
  }
}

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
  // Do not open a second UI on a failed level, even in a restored tab.
  const params = new URLSearchParams(location.search)
  params.set('home', params.get('level') ?? 'pass')
  for (const name of ['level', 'standalone', 'preview']) params.delete(name)
  location.replace('?' + params)
}

export async function launch(start: () => Promise<unknown>) {
  if (mobile && !launchParams.has('preview')) {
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
      markLoad()
      addEventListener('pagehide', clearLoad, { once: true })
      rideHost?.signal.addEventListener('abort', clearLoad, { once: true })
    } catch {
      /* Private browsing can restrict tab storage. */
    }
  }
  try {
    await start()
    const presented = () => {
      if (!preparing) clearLoad()
    }
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(presented)))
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
