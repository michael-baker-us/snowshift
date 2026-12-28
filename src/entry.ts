import './game/loading.css'
import { launch } from './shared/launch.ts'
const level = new URLSearchParams(location.search).get('level')
if (new URLSearchParams(location.search).has('preview'))
  document.documentElement.dataset.preview = 'true'
else if (level && ['pass', 'glacier', 'park', 'sea', 'wave', 'rally'].includes(level)) {
  const html = document.documentElement
  html.dataset.trip = level
  const suffix = matchMedia('(orientation: portrait)').matches ? '-tall' : ''
  const poster = new URL('./scenes/' + level + suffix + '.webp', document.baseURI)
  html.style.setProperty('--poster', 'url("' + poster.href + '")')
}
if (!level) {
  void import('./game/home.ts')
} else if (level === 'rally') {
  void launch(() => import('./rally/main.ts'))
} else if (level === 'sea' || level === 'wave') {
  void launch(() => import('./sea/main.ts'))
} else {
  void launch(() => import('./snow/main.ts'))
}
