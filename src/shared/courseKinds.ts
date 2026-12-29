export const snowLevels = ['pass', 'park', 'glacier', 'aurora', 'cinder', 'cloudbreak'] as const
export type SnowLevel = (typeof snowLevels)[number]
export type Mountain = Exclude<SnowLevel, 'park' | 'glacier'>
export function snowCourse(id: string | null): id is SnowLevel {
  return snowLevels.some((level) => level === id)
}
export function mountainCourse(id: string | null): id is Mountain {
  return snowCourse(id) && id !== 'park' && id !== 'glacier'
}
export function carCourse(id: string | null): id is 'rally' | 'plunge' | 'timber' {
  return id === 'rally' || id === 'plunge' || id === 'timber'
}
export function boatCourse(id: string | null): id is 'sea' | 'wave' | 'strait' {
  return id === 'sea' || id === 'wave' || id === 'strait'
}
export function waterCourse(id: string | null): id is 'sea' | 'wave' | 'strait' | 'surf' {
  return boatCourse(id) || id === 'surf'
}
