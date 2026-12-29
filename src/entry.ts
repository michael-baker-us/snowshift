import { snowCourse } from './snow/levels.ts'
import './game/loading.css'
import { readCamera, readStyle, posterURL } from './shared/art.ts'
import { launch } from './shared/launch.ts'
const params = new URLSearchParams(location.search)
const level = params.get('level')
if (params.has('preview')) document.documentElement.dataset.preview = 'true'
else if (snowCourse(level)) {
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
