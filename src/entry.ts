import { carCourse, boatCourse } from './shared/courseKinds.ts'
import './game/loading.css'
import { readCamera, readStyle, posterURL } from './shared/art.ts'
import { launch } from './shared/launch.ts'
const params = new URLSearchParams(location.search)
const level = params.get('level')
if (params.has('preview')) document.documentElement.dataset.preview = 'true'
else if (
  level &&
  (carCourse(level) || boatCourse(level) || ['pass', 'glacier', 'park', 'surf'].includes(level))
) {
  const html = document.documentElement
  html.dataset.trip = level
  const portrait = matchMedia('(orientation: portrait)').matches
  const poster = new URL(
    posterURL(level, portrait, readStyle(params), readCamera(params)),
    document.baseURI,
  )
  html.style.setProperty('--poster', 'url("' + poster.href + '")')
}
if (!level) {
  void import('./game/home.ts')
} else if (level === 'surf') {
  void launch(() => import('./surf/main.ts'))
} else if (carCourse(level)) {
  void launch(() => import('./rally/main.ts'))
} else if (boatCourse(level)) {
  void launch(() => import('./sea/main.ts'))
} else {
  void launch(() => import('./snow/main.ts'))
}
