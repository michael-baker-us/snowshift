// Keep this catalog free of simulation imports. The start page uses it
// to validate deep links before loading the game.
export const courses = {
  pass: {
    name: 'Frostline Pass',
    sport: 'Backcountry',
    speed: 18,
    sector: 260,
  },
  park: {
    name: 'Summit Park',
    sport: 'Terrain park',
    speed: 16,
    sector: 240,
  },
  glacier: {
    name: 'Glacier Run',
    sport: 'Snowmobile circuit',
    speed: 25,
    sector: 330,
  },
  aurora: {
    name: 'Aurora Vale',
    sport: 'Night skiing',
    speed: 17,
    sector: 240,
  },
  cinder: {
    name: 'Cinder Chute',
    sport: 'Couloir',
    speed: 21,
    sector: 295,
  },
  cloudbreak: {
    name: 'Cloudbreak',
    sport: 'High alpine',
    speed: 19,
    sector: 270,
  },
}
export type SnowLevel = keyof typeof courses
export const snowLevels = Object.keys(courses) as SnowLevel[]
export type Mountain = Exclude<SnowLevel, 'park' | 'glacier'>
export function snowCourse(id: string | null): id is SnowLevel {
  return id !== null && Object.hasOwn(courses, id)
}
export function mountainCourse(id: string | null): id is Mountain {
  return snowCourse(id) && id !== 'park' && id !== 'glacier'
}
