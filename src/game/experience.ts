// Old bookmarks still open the same mountain with the player's setup.
export function freeRoamQuery(params: URLSearchParams) {
  for (const key of ['home', 'level']) {
    if (params.get(key) === 'glacier') params.set(key, 'pass')
  }
  for (const key of ['event', 'cup', 'group', 'tab', 'mode']) params.delete(key)
}
