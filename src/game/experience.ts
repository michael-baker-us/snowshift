// Only the optional competition build exposes the career. Bookmarked event
// links on the public site should still take riders to the right mountain.
export const competition = import.meta.env?.MODE === 'competition'

export function freeRoamQuery(params: URLSearchParams) {
  for (const key of ['event', 'cup', 'group', 'tab']) params.delete(key)
  if (params.get('mode') !== 'free') params.delete('mode')
}
