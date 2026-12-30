import type { GameInput, Rider } from '../snow/types.ts'
import type { ArtStyle } from './art.ts'

export const styleIcons = {
  original: 'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
  painterly: 'M9 13 18 3c2-2 5 1 3 3L11 16m-2-3c-5-1-3 6-7 7 6 2 11 0 9-4z',
  pixel: 'M3 3h7v7H3zM15 3h6v6h-6zM3 15h6v6H3zM14 14h7v7h-7z',
  miniature: 'M7 18a9 9 0 1 1 10 0ZM5 21h14M6 14l4-6 4 6m-1-2 2-2 3 4',
  poly: 'M2 9l5-6h10l5 6-10 12zM2 9h20M12 21 8 9l4-6 4 6-4 12',
} satisfies Record<ArtStyle, string>

const horizon = 'M2 19h20M6 19a6 6 0 0 1 12 0M2 12l2 2m16 0 2-2'

export const lightIcons = {
  midnight: 'M10 6Q11 13 18 14Q11 15 10 22Q9 15 2 14Q9 13 10 6ZM18 2v6m-3-3h6M4 3v2m-1-1h2',
  dawn: horizon + 'M12 9V2m-3 3 3-3 3 3',
  golden: 'M2 17h20M5 17a7 7 0 0 1 14 0M12 2v4M3 6l3 3m12 0 3-3M6 21h12',
  day: 'M16 9a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM12 1.5V2m0 14v1M4 9h1m14 0h1M6 3l1 1m10 10 1 1M6 15l1-1M17 4l1-1M3 21h18',
  sunset: horizon + 'M12 2v7m-3-3 3 3 3-3',
  alpine: 'M2 20 9 8l7 12H2Zm11-5 3-5 6 10h-6M5 7a6 6 0 0 1 11-1',
  night: 'M21 14A9 9 0 0 1 10 3a9.5 9.5 0 1 0 11 11ZM18 2v6m-3-3h6',
} satisfies Record<GameInput['lighting'], string>

export const weatherIcons = {
  variable:
    'M3 6a12 12 0 0 1 18 0m0-4v4h-4M21 18a12 12 0 0 1-18 0m0 4v-4h4M8.5 15.5a2.75 2.75 0 0 1 0-5.5 3.6 3.6 0 0 1 7 .5 2.5 2.5 0 0 1 0 5Z',
  clear:
    'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  flurry:
    'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1-1-4M18 19l-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1',
  snow: 'M5 14a4 4 0 0 1 0-8 6.4 6.4 0 0 1 12 1 3.6 3.6 0 1 1 1 7H5ZM8 17l-1 1m6-1-1 1m6-1-1 1M10 21l-.4.4M15 21l-.4.4',
  blizzard:
    'M2 7h10a2.5 2.5 0 1 0-2.5-2.5M3 11h16a2.6 2.6 0 1 0-2.6-2.6M2 15h10a2.5 2.5 0 1 1-2.5 2.5M19 14v7m-3-5.5 6 4m0-4-6 4',
  thunder:
    'M6 15H5a4.3 4.3 0 0 1 .3-8.6A6.3 6.3 0 0 1 17.5 7a4 4 0 0 1 .5 8h-1M13 9l-5 7h5l-2 6 6-9h-5l1-4',
  fog: 'M3 7h3a6 6 0 0 1 11 0h3M2 11h12m4 0h4M4 15h4m4 0h8M2 19h13m4 0h2',
} satisfies Record<GameInput['weather'], string>

export const equipment: Record<Rider, string> = {
  skier: 'M4 21 9 4q.6-2.6 3-2l-5 20-3-1Zm8 0 5-17q.6-2.6 3-2l-5 20-3-1ZM6 14l3 1m5-1 3 1',
  snowboarder: 'M4 15 14 4c4-4 10 1 6 5L10 20c-4 4-10-1-6-5Zm3-3 5 4m0-8 5 3',
  snowmobile:
    'M2 10h7l3 3h3L12 5H9m4 2h3l5 7-6 2H7l-5-6Zm2 6a2 2 0 1 0 0 4h6a2 2 0 1 0 0-4H4Zm13 0 2 4m-4 0h5q2 0 2-2',
}
