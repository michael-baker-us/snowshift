import { parseStyle, parseCamera } from '../shared/art.ts'
import { competition } from './experience.ts'
import { isRider } from './riders.ts'
import type { Course } from './career.ts'
import type { Mode } from './activities.ts'
export const query = new URLSearchParams(location.search)
export const preview = query.has('preview')
export function link(params: Record<string, string>) {
  const q = new URLSearchParams(params)
  for (const flag of ['webgl', 'lite']) if (query.has(flag)) q.set(flag, '')
  if (!competition && query.has('paint')) q.set('paint', query.get('paint')!)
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
export function homeLink(course: Course) {
  const mode = query.get('mode')
  return link(mode ? { home: course, mode } : { home: course })
}
export function playLink(level: Course, event?: string, mode: Mode = 'all') {
  const params: Record<string, string> = { level }
  if (event) params.event = event
  if (mode !== 'all') params.mode = mode
  return link(params)
}

// Only the embedding menu can control the garage camera.
export let orbit: number | undefined
if (preview)
  addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== location.origin || e.data?.type !== 'wildline-orbit')
      return
    orbit = Number.isFinite(e.data.angle) ? e.data.angle : undefined
  })
