export function snowCourse(id: string | null): id is 'pass' | 'park' | 'glacier' {
  return id === 'pass' || id === 'park' || id === 'glacier'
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
