import type { Rider } from '../snow/types.ts'

export const weatherIcons = {
  variable:
    'M8 2v1M2 8h1m.7-4.3.8.8m7 0 .8-.8M5.5 11a4 4 0 1 1 6.3-4.2M7 21a4 4 0 0 1-.3-8 6 6 0 0 1 11.7.2A4 4 0 0 1 18 21Z',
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
}

export const equipment: Record<Rider, string> = {
  skier: 'M4 21 9 4q.6-2.6 3-2l-5 20-3-1Zm8 0 5-17q.6-2.6 3-2l-5 20-3-1ZM6 14l3 1m5-1 3 1',
  snowboarder: 'M4 15 14 4c4-4 10 1 6 5L10 20c-4 4-10-1-6-5Zm3-3 5 4m0-8 5 3',
  snowmobile:
    'M2 10h7l3 3h3L12 5H9m4 2h3l5 7-6 2H7l-5-6Zm2 6a2 2 0 1 0 0 4h6a2 2 0 1 0 0-4H4Zm13 0 2 4m-4 0h5q2 0 2-2',
}
