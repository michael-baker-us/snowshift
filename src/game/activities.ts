import { mountainCourse } from '../snow/levels.ts'
import { calendar, eventsFor, order, survival, type Course, type EventSpec } from './career.ts'
import type { Rider } from '../snow/types.ts'

// The Ride carousel offers one start per course in each mode. Events also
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
  ski: 'Ski racing',
  tricks: 'Freestyle',
  ...primary,
  trials: 'Time trials',
  score: 'Score attack',
  clean: 'Clean runs',
}
export type Activity = keyof typeof activities
export const activityOrder = Object.keys(activities) as Activity[]
export const readMode = (value: string | null) => modeKeys.find((id) => id === value) ?? 'all'

export function activityFor(course: Course, event?: EventSpec): Activity {
  if (!event) return 'free'
  if (event.id === 'race') return 'races'
  if (event.id === 'sprint' && mountainCourse(course)) return 'downhill'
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
export function activityEntries(id: Activity) {
  return entries.filter((item) => item.activity === id)
}
export function coursesFor(mode: Mode) {
  if (mode === 'all' || mode === 'free') return order
  return activityEntries(mode).map(({ course }) => course)
}

export function modeCourse(mode: Mode, current: Course = order[0]) {
  const choices = coursesFor(mode)
  if (choices.includes(current)) return current
  return choices[0]
}

export function startEvent(mode: Mode, course: Course, ride: Rider) {
  if (mode === 'free') return undefined
  if (mode !== 'all') return activityEntries(mode).find((item) => item.course === course)?.event
  const events = eventsFor(course)
  if (course === 'pass' || course === 'park')
    return events.find((event) => event.ride === ride) ?? calendar[course][0]
  return events[0]
}
