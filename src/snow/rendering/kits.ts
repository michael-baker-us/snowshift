import { bytes } from '../../shared/bytes.ts'

export const snowKits = {
  alpine: new URL('../../assets/alpine.glb', import.meta.url),
  summit: new URL('../../assets/summit.glb', import.meta.url),
  miniature: new URL('../../assets/miniature.glb', import.meta.url),
  rider: new URL('../../assets/rider.glb', import.meta.url),
  figurine: new URL('../../assets/figurine.glb', import.meta.url),
}

export const mobileAlpine = new URL('../../assets/mobile/alpine.glb', import.meta.url)

export function rideKits(compact: boolean, miniature: boolean) {
  return [compact ? mobileAlpine : snowKits.alpine, miniature ? snowKits.figurine : snowKits.rider]
}

// A preload link can cause a second transfer in WebKit. Share the actual
// request with the loader, then release the bytes after the initial parse.
const pending = new Map<URL, ReturnType<typeof bytes>>()
export function warmKits(compact: boolean, miniature: boolean) {
  for (const url of rideKits(compact, miniature)) {
    const request = bytes(url)
    pending.set(url, request)
    request.catch(() => pending.delete(url))
  }
}

export function takeKit(url: URL) {
  const request = pending.get(url)
  pending.delete(url)
  return request ?? bytes(url)
}
