import { selectedRider } from '../game/riders.ts'
import { query } from '../game/links.ts'
import { readCamera, readStyle, summitURL, posterURL, type ArtStyle } from '../shared/art.ts'
import { snowLevels, type SnowLevel } from '../snow/terrain/levels.ts'
import { wrapped } from './carousel.ts'

// The preview stays below a single live renderer. Keep at most the current
// capture and its neighbours decoded. Never discard the last paint on a miss.
export function summitPreview(stage: HTMLElement) {
  const tall = matchMedia('(orientation: portrait)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  const cache = new Map<string, { photo: HTMLImageElement; ready: Promise<boolean> }>()
  let active: SnowLevel, look: ArtStyle
  let pending = ''
  let warm = 0
  let direction = 0

  function load(url: string, priority: 'high' | 'low') {
    const hit = cache.get(url)
    if (hit) {
      if (priority === 'high') hit.photo.fetchPriority = 'high'
      return hit
    }
    const photo = new Image()
    photo.alt = ''
    photo.decoding = 'async'
    photo.fetchPriority = priority
    photo.src = url
    const entry = {
      photo,
      ready: photo.decode().then(
        () => true,
        () => false,
      ),
    }
    cache.set(url, entry)
    return entry
  }

  function showPoster(next: SnowLevel, style = readStyle(query)) {
    active = next
    look = style
    const previewing = style !== readStyle(query)
    stage.toggleAttribute('data-previewing', previewing)
    const camera = readCamera(query)
    const rider = selectedRider(query, next)
    const url = (id: SnowLevel) => summitURL(id, rider, style, camera, tall.matches)
    const src = url(next)
    const dir = direction
    direction = 0
    if (pending === src) return
    pending = src
    clearTimeout(warm)
    const near =
      previewing || connection?.saveData
        ? []
        : [-1, 1].map((i) => url(wrapped(snowLevels, next, i)))
    for (const key of cache.keys()) if (key !== src && !near.includes(key)) cache.delete(key)
    const { photo, ready } = load(src, 'high')
    photo.dataset.course = next
    const reveal = () => {
      if (src !== pending) return
      warm = window.setTimeout(() => {
        if (
          !document.hidden &&
          document.body.dataset.page === 'Home' &&
          document.body.dataset.state !== 'riding'
        )
          for (const key of near) load(key, 'low')
      }, 110)
      const previous = stage.firstElementChild
      if (previous === photo) return
      for (const old of stage.querySelectorAll('img')) {
        for (const motion of old.getAnimations()) motion.cancel()
        if (old !== previous) old.remove()
      }
      stage.prepend(photo)
      if (!previous || reduced.matches) {
        previous?.remove()
        return
      }
      // Both layers cover every edge throughout a swipe, even on an
      // interrupted transition. Only the incoming layer moves.
      const slide = photo.animate(
        [
          { transform: 'translateX(' + dir * 3 + '%) scale(1.07)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 205, easing: 'cubic-bezier(.2,.72,.28,1)' },
      )
      slide.onfinish = () => previous.remove()
    }
    void ready.then((ok) => {
      if (src !== pending) return
      if (ok) return reveal()
      cache.delete(src)
      photo.onload = reveal
      photo.src = posterURL(next, 'tile', style, camera)
    })
  }
  tall.addEventListener('change', () => {
    if (active) showPoster(active, look)
  })
  return {
    showPoster,
    slide(dir: number) {
      direction = dir
    },
  }
}
