import { parseStyle, parseCamera } from '../shared/art.ts'
import { category } from './vehicles.ts'
import type { Course } from './career.ts'
import type { Mode } from './activities.ts'
export const query = new URLSearchParams(location.search)
export const preview = query.has('preview')
export function link(params: Record<string, string>) {
  const q = new URLSearchParams(params)
  for (const flag of ['webgl', 'lite']) if (query.has(flag)) q.set(flag, '')
  for (const key of ['boat', 'car', 'rider'] as const) {
    const id = query.get(key)
    if (id && category(id) === key) q.set(key, id)
  }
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
    if (e.source !== parent || e.origin !== location.origin || e.data?.type !== 'wildline-orbit') return
    orbit = Number.isFinite(e.data.angle) ? e.data.angle : undefined
  })
