// Both the Play menu and the level entry points use this catalog. Change
// the default here for new players without overwriting a saved choice.
export const artStyles = {
  original: 'Original',
  painterly: 'Painterly',
  pixel: 'Pixel art',
  miniature: 'Miniature',
  gridlock: 'Gridlock',
}
export type ArtStyle = keyof typeof artStyles
export const defaultStyle: ArtStyle = 'original'
const storageKey = 'wildline.artStyle'

export function isStyle(value: string | null): value is ArtStyle {
  return value !== null && Object.hasOwn(artStyles, value)
}

export function readStyle(params: URLSearchParams): ArtStyle {
  const override = params.get('style')
  if (isStyle(override)) return override
  try {
    const saved = localStorage.getItem(storageKey)
    if (isStyle(saved)) return saved
  } catch {
    /* Private browsing may restrict persistent storage. */
  }
  return defaultStyle
}

export function saveStyle(style: ArtStyle, params: URLSearchParams) {
  try {
    localStorage.setItem(storageKey, style)
    params.delete('style')
  } catch {
    params.set('style', style)
  }
  const search = params.toString()
  history.replaceState(
    history.state,
    '',
    location.pathname + (search ? '?' + search : '') + location.hash,
  )
}

export function posterURL(level: string, portrait: boolean | 'tile', style: ArtStyle) {
  const folder = style === 'original' ? '' : style + '/'
  return (
    './scenes/' + folder + level + (portrait === 'tile' ? '-tile' : portrait ? '-tall' : '') + '.webp'
  )
}
