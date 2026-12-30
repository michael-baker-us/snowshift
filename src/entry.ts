import { rideHost } from './game/rideHost.ts'
import { snowCourse } from './snow/terrain/levels.ts'
import './shared/theme.css'
import './game/loading.css'
import { freeRoamQuery } from './game/experience.ts'
import { selectedRider } from './game/riders.ts'
import { readCamera, readStyle, posterURL, summitURL } from './shared/art.ts'
import { warmKits } from './snow/rendering/kits.ts'
import { compact, launch, launchParams as params, recovery } from './game/launch.ts'
const before = params.toString()
freeRoamQuery(params)
if (before !== params.toString())
  history.replaceState(
    history.state,
    '',
    location.pathname + (params.size ? '?' + params : '') + location.hash,
  )
const level = params.get('level')
if (params.has('preview')) document.documentElement.dataset.preview = 'true'
else if (!rideHost && snowCourse(level)) {
  const html = document.documentElement
  html.dataset.trip = level
  const portrait = matchMedia('(orientation: portrait)').matches
  const poster = new URL(
    posterURL(level, portrait, readStyle(params), readCamera(params)),
    document.baseURI,
  )
  html.style.setProperty('--poster', 'url("' + poster.href + '")')
}
if (!snowCourse(level)) {
  // Begin the first image in parallel with the menu module and fonts.
  const home = params.get('home')
  const course = snowCourse(home) ? home : 'pass'
  const preload = document.createElement('link')
  preload.rel = 'preload'
  preload.as = 'image'
  preload.fetchPriority = 'high'
  preload.href = summitURL(
    course,
    selectedRider(params, course),
    readStyle(params),
    readCamera(params),
    matchMedia('(orientation: portrait)').matches,
  )
  document.head.append(preload)
  void import('./menu/home.ts')
} else {
  void launch(() => {
    const main = import('./snow/main.ts')
    warmKits(compact, !recovery && readStyle(params) === 'miniature')
    return main
  })
}
