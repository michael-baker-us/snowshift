// Keep this catalog free of simulation imports. The start page uses it
// to validate deep links before loading the game.
export const courses = {
  pass: {
    name: 'Frostline Pass',
    sport: 'Backcountry',
  },
  aurora: {
    name: 'Aurora Vale',
    sport: 'Night skiing',
  },
  cinder: {
    name: 'Cinder Chute',
    sport: 'Couloir',
  },
  cloudbreak: {
    name: 'Cloudbreak',
    sport: 'High alpine',
  },
  park: {
    name: 'Summit Park',
    sport: 'Terrain park',
  },
  prism: {
    name: 'Prism Plunge',
    sport: '♦♦  Time trial',
  },
  crown: { name: 'Hollow Crown', sport: '♦♦  Time trial' },
}
export type SnowLevel = keyof typeof courses
export const snowLevels = Object.keys(courses) as SnowLevel[]
export type MappedCourse = Exclude<SnowLevel, 'park'>
export type Mountain = Exclude<MappedCourse, 'prism'>
export function hasTrailMap(id: SnowLevel): id is MappedCourse {
  return id !== 'park'
}
export function snowCourse(id: string | null): id is SnowLevel {
  return id !== null && Object.hasOwn(courses, id)
}
export function mountainCourse(id: string | null): id is Mountain {
  return snowCourse(id) && id !== 'park' && id !== 'prism'
}
