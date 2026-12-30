import type { ArtStyle } from '../../shared/art.ts'
import type { SnowLevel } from '../terrain/levels.ts'

// Resolve the terrain and its projection together, before starting any
// downloads. Pass and Park share a valley and can switch without a reload.
export function landscape(level: SnowLevel, style: ArtStyle) {
  const valley = level === 'park' ? 'pass' : level
  const range = valley === 'pass' ? null : valley
  const original = style === 'original'
  const poly = style === 'poly'
  const angular = !poly && (range !== null || style === 'pixel')
  let backdrop: string | null
  if (poly)
    backdrop = null // The skyline is a mesh.
  else if (original) backdrop = range ? 'ranges/' + range + '.webp' : 'sky.jpg'
  else if (angular) backdrop = 'ranges/' + style + '-' + valley + '.webp'
  else backdrop = style === 'miniature' ? 'styles/miniature-summits.webp' : 'styles/alpine.webp'
  if (range === 'prism' || range === 'crown') {
    const prefix = 'ranges/' + style + '-' + range
    return {
      style,
      range,
      angular,
      backdrop,
      clouds: original || poly ? null : prefix + '-clouds.webp',
      trees: poly ? null : prefix + '-fir.webp',
    }
  }
  const clouds = original || poly ? null : 'styles/' + style + '-clouds.webp'
  const trees = {
    original: 'trees.webp',
    pixel: 'styles/pixel-fir.webp',
    painterly: 'styles/painterly-fir.webp',
    miniature: 'styles/miniature-village.webp',
    poly: null,
  }[style]
  return { style, range, angular, backdrop, clouds, trees }
}

export type Landscape = ReturnType<typeof landscape>
