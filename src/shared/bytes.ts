export async function bytes(url: URL) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Unable to load ${url.pathname} (${response.status})`)
  return new Uint8Array(await response.arrayBuffer())
}
