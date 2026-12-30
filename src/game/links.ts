import { parseStyle, parseCamera } from '../shared/art.ts'
import { isRider } from './riders.ts'
import type { SnowLevel } from '../snow/terrain/levels.ts'
export const query = new URLSearchParams(location.search)
export const preview = query.has('preview')
function link(params: Record<string, string>) {
  const q = new URLSearchParams(params)
  for (const flag of ['webgl', 'lite', 'stats']) if (query.has(flag)) q.set(flag, '')
  if (query.has('paint')) q.set('paint', query.get('paint')!)
  if (query.has('weather')) q.set('weather', query.get('weather')!)
  if (query.has('lighting') && (!query.has('home') || params.level === query.get('home')))
    q.set('lighting', query.get('lighting')!)
  const rider = query.get('rider')
  if (isRider(rider)) q.set('rider', rider)
  const style = parseStyle(query.get('style'))
  if (style) q.set('style', style)
  const camera = parseCamera(query.get('camera'))
  if (camera) q.set('camera', camera.toLowerCase())
  return '?' + q
}
export function homeLink(home: SnowLevel) {
  return link({ home })
}
export function playLink(level: SnowLevel) {
  return link({ level })
}

// The poster bake adjusts the camera between landscape and portrait shots.
export let orbit: number | undefined
if (preview)
  addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== location.origin || e.data?.type !== 'wildline-orbit')
      return
    orbit = Number.isFinite(e.data.angle) ? e.data.angle : undefined
  })
