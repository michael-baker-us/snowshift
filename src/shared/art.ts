// Both the Play menu and the level entry points use this catalog. Change
// the default here for new players without overwriting a saved choice.
export const artStyles = {
  original: 'Original',
  miniature: 'Miniature',
  painterly: 'Painterly',
  poly: 'Poly',
  pixel: 'Pixel art',
}
export type ArtStyle = keyof typeof artStyles
export const defaultStyle: ArtStyle = 'original'
export const styleOrder: readonly ArtStyle[] = Object.keys(artStyles).filter(isStyle)

export function nextStyle(style: ArtStyle) {
  return styleOrder[(styleOrder.indexOf(style) + 1) % styleOrder.length]
}

const storageKey = 'wildline.artStyle'

export function isStyle(value: string | null): value is ArtStyle {
  return value !== null && Object.hasOwn(artStyles, value)
}

// Recognize links and saved preferences from before the Poly rename.
export function parseStyle(value: string | null) {
  if (value === 'gridlock') return 'poly'
  return isStyle(value) ? value : null
}

export function readStyle(params: URLSearchParams): ArtStyle {
  const override = parseStyle(params.get('style'))
  if (override) return override
  try {
    const raw = localStorage.getItem(storageKey)
    const saved = parseStyle(raw)
    if (saved) {
      if (raw !== saved) {
        try {
          localStorage.setItem(storageKey, saved)
        } catch {
          // A read-only store can still supply the old preference.
        }
      }
      return saved
    }
  } catch {
    /* Private browsing may restrict persistent storage. */
  }
  return defaultStyle
}

export const cameraOptions = ['Chase', 'Isometric'] as const
export type CameraChoice = (typeof cameraOptions)[number]
const cameraKey = 'wildline.camera'

export function parseCamera(value: string | null): CameraChoice | null {
  if (value === 'isometric') return 'Isometric'
  return value === 'chase' ? 'Chase' : null
}

export function readCamera(params: URLSearchParams): CameraChoice {
  const override = parseCamera(params.get('camera'))
  if (override) return override
  try {
    return parseCamera(localStorage.getItem(cameraKey)) ?? 'Chase'
  } catch {
    return 'Chase'
  }
}

export function saveStyle(style: ArtStyle, params: URLSearchParams) {
  saveChoice(params, 'style', storageKey, style)
}

export function saveCamera(mode: CameraChoice, params: URLSearchParams) {
  saveChoice(params, 'camera', cameraKey, mode.toLowerCase())
}

export function saveChoice(params: URLSearchParams, field: string, key: string, value: string) {
  try {
    localStorage.setItem(key, value)
    // Most live taps only change a preference. Avoid a history transaction
    // for each one when there's no URL override to remove.
    if (!params.has(field)) return
    params.delete(field)
  } catch {
    if (params.get(field) === value) return
    params.set(field, value)
  }
  const search = params.toString()
  history.replaceState(
    history.state,
    '',
    location.pathname + (search ? '?' + search : '') + location.hash,
  )
}

export function posterFolder(style: ArtStyle, camera: CameraChoice) {
  if (camera === 'Isometric') return 'isometric/' + style + '/'
  return style === 'original' ? '' : style + '/'
}

export function posterURL(
  level: string,
  shape: boolean | 'tile',
  style: ArtStyle,
  camera: CameraChoice = 'Chase',
) {
  const folder = posterFolder(style, camera)
  const suffix = typeof shape === 'string' ? '-' + shape : shape ? '-tall' : ''
  return './scenes/' + folder + level + suffix + '.webp'
}

// Menu stills match the live camera rather than the comparison gallery.
export function summitURL(
  level: string,
  rider: string,
  style: ArtStyle,
  camera: CameraChoice,
  tall: boolean,
) {
  return (
    './scenes/summit/' +
    rider +
    '/' +
    (tall ? 'tall/' : 'wide/') +
    posterFolder(style, camera) +
    level +
    '-vista.webp'
  )
}
