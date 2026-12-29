import { rideHost } from './shared/rideHost.ts'
import { snowCourse } from './snow/levels.ts'
import './game/loading.css'
import { competition, freeRoamQuery } from './game/experience.ts'
import { readCamera, readStyle, posterURL } from './shared/art.ts'
import { launch, forecastPreview } from './shared/launch.ts'
const params = new URLSearchParams(location.search)
if (!competition) {
  const before = params.toString()
  freeRoamQuery(params)
  if (before !== params.toString())
    history.replaceState(
      history.state,
      '',
      location.pathname + (params.size ? '?' + params : '') + location.hash,
    )
}
const level = params.get('level')
if (params.has('preview') || forecastPreview) document.documentElement.dataset.preview = 'true'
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
  void import('./game/home.ts')
} else {
  void launch(() => import('./snow/main.ts'))
}
