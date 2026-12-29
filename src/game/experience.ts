// Only the optional competition build exposes the career. Bookmarked event
// links on the public site should still take riders to the right mountain.
export const competition = import.meta.env?.MODE === 'competition'

export function freeRoamQuery(params: URLSearchParams) {
  for (const key of ['event', 'cup', 'group', 'tab']) params.delete(key)
  if (params.get('mode') !== 'free') params.delete('mode')
}

// Resolve retired links before the poster, menu or simulation reads the course.
export function restoreCourse(params: URLSearchParams) {
  for (const key of ['home', 'level']) {
    if (params.get(key) !== 'glacier') continue
    params.set(key, 'pass')
    freeRoamQuery(params)
  }
}
