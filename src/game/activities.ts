import { waterCourse, carCourse, mountainCourse } from '../shared/courseKinds.ts'
import {
  calendar,
  collections,
  collectionOf,
  eventsFor,
  order,
  survival,
  type Collection,
  type Course,
  type EventSpec,
} from './career.ts'
import type { Model } from './vehicles.ts'

// The Play carousel offers one start per course in each mode. Events also
// lists the individual disciplines and the three stages of each career.
const primary = {
  races: 'Races',
  downhill: 'Downhill Rush',
  escape: 'Escape',
  free: 'Free Roam',
  survival: 'Survival',
}
export const modes = { all: 'All', ...primary }
export type Mode = keyof typeof modes
export const modeKeys = Object.keys(modes) as Mode[]
export const activities = {
  ...primary,
  ski: 'Ski racing',
  tricks: 'Freestyle',
  fishing: 'Fishing',
  trials: 'Time trials',
  score: 'Score attack',
  clean: 'Clean runs',
}
export type Activity = keyof typeof activities
export const activityKeys = Object.keys(activities) as Activity[]
export const readMode = (value: string | null) => modeKeys.find((id) => id === value) ?? 'all'

export function activityFor(course: Course, event?: EventSpec): Activity {
  if (!event) return 'free'
  if (event.id === 'race') return 'races'
  if (event.id === 'sprint' && (mountainCourse(course) || course === 'plunge' || course === 'wave'))
    return 'downhill'
  if (event.kind === 'haul') return 'fishing'
  if (event.kind === 'score') return event.ride ? 'tricks' : 'score'
  if (event.kind === 'trial') return event.ride === 'skier' ? 'ski' : 'trials'
  return event.kind
}

export function courseEntries(course: Course) {
  return [...eventsFor(course), undefined, survival(course)].map((event) => ({
    course,
    event,
    activity: activityFor(course, event),
  }))
}

export type CourseEntry = ReturnType<typeof courseEntries>[number]
const entries = order.flatMap(courseEntries)
export function activityEntries(id: Activity, collection: Collection) {
  return entries.filter((item) => item.activity === id && collectionOf(item.course) === collection)
}
export function activitiesFor(collection: Collection) {
  const keys: Activity[] =
    collection === 'snow'
      ? ['ski', 'tricks', ...activityKeys.filter((key) => key !== 'ski' && key !== 'tricks')]
      : activityKeys
  return keys.filter((key) => activityEntries(key, collection).length)
}
export function coursesFor(mode: Mode, collection: Collection) {
  if (mode === 'all') return collections[collection]
  return activityEntries(mode, collection).map(({ course }) => course)
}

// Keep the terrain when changing mode, e.g. a driver can switch from
// Copper Ridge to Timberline and then Granite Plunge without changing cars.
export function modeCourse(mode: Mode, current: Course = collections.snow[0]) {
  const choices = coursesFor(mode, collectionOf(current))
  if (choices.includes(current)) return current
  const family = (id: Course) => (carCourse(id) ? 'car' : waterCourse(id) ? 'boat' : 'snow')
  return choices.find((id) => family(id) === family(current)) ?? choices[0]
}

export function startEvent(mode: Mode, course: Course, ride: Model) {
  if (mode !== 'all')
    return activityEntries(mode, collectionOf(course)).find((item) => item.course === course)?.event
  // A specialist event can require a different ride. The first career
  // sprint accepts any rider or boat the player picked in the Garage.
  if (course === 'sea' && ride !== 'kestrel') return calendar.sea[0]
  const events = eventsFor(course)
  if (course === 'pass' || course === 'park')
    return events.find((event) => event.ride === ride) ?? calendar[course][0]
  return events[0]
}
