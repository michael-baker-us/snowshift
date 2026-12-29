import { courses, snowLevels, type SnowLevel } from '../snow/levels.ts'
import type { Rider } from '../snow/types.ts'
import { Escape, escapes } from './escape.ts'

export { courses, snowLevels as order }
export type Course = SnowLevel
export type Poster = Course | (typeof escapes)[keyof typeof escapes]['id']
export function posterFor(course: Course, escape: boolean): Poster {
  return escape && course === 'pass' ? escapes[course].id : course
}
export const medals = ['No medal', 'Bronze', 'Silver', 'Gold']
export const paints = [
  { name: 'Factory', color: '#ff501b', cost: 0 },
  { name: 'Glacier', color: '#12c2ff', cost: 150 },
  { name: 'Volt', color: '#c2fc16', cost: 300 },
  { name: 'Orchid', color: '#b870ff', cost: 450 },
  { name: 'Champagne', color: '#ffbc4d', cost: 650 },
]
export type EventSpec = {
  id: string
  name: string
  kind: 'trial' | 'score' | 'clean' | 'survival' | 'escape'
  brief?: string
  ride?: Rider
  distance: number
  marks: readonly number[]
}
function series(
  names: string[],
  sprint: number,
  trial: number[],
  points: number[],
  distance: number,
  clean: number[],
): EventSpec[] {
  return [
    { id: 'sprint', name: names[0], kind: 'trial', distance: sprint, marks: trial },
    { id: 'style', name: names[1], kind: 'score', distance: 0, marks: points },
    { id: 'final', name: names[2], kind: 'clean', distance, marks: clean },
  ]
}
export const calendar: Record<Course, EventSpec[]> = {
  pass: series(
    ['First tracks', 'Powder rush', 'Whiteout'],
    480,
    [55, 36, 28],
    [650, 1700, 3100],
    1250,
    [115, 84, 68],
  ),
  park: series(
    ['Drop zone', 'Big air', 'Perfect line'],
    360,
    [46, 32, 26],
    [800, 2300, 4500],
    840,
    [92, 67, 57],
  ),
  glacier: series(
    ['Ice sprint', 'Power slide', 'Glacier endurance'],
    900,
    [90, 55, 40],
    [650, 1550, 2700],
    5400,
    [450, 310, 235],
  ),
  aurora: series(
    ['Northern lights', 'Night shift', 'Last lantern'],
    690,
    [64, 45, 36],
    [800, 1900, 3400],
    1450,
    [135, 96, 77],
  ),
  cinder: series(
    ['Sunset drop', 'Edge of fire', 'Through the eye'],
    820,
    [77, 53, 41],
    [900, 2250, 4100],
    1740,
    [160, 115, 89],
  ),
  cloudbreak: series(
    ['Above the clouds', 'Hang time', 'White horizon'],
    940,
    [87, 63, 50],
    [800, 2100, 3900],
    1930,
    [177, 126, 102],
  ),
}
function ski(id: string, name: string, distance: number, marks: number[]): EventSpec {
  return {
    id,
    name,
    kind: 'trial',
    distance,
    marks,
    ride: 'skier',
    brief:
      'Ski ' +
      distance +
      ' m through ' +
      (id === 'backcountry' ? 'open mountain checkpoints' : 'alternating gates') +
      '. Miss +5 s · Impact +2 s.',
  }
}
function freestyle(ride: 'skier' | 'snowboarder'): EventSpec {
  return {
    id: ride === 'skier' ? 'freeski' : 'slopestyle',
    name: ride === 'skier' ? 'Freeski' : 'Board slopestyle',
    kind: 'score',
    ride,
    distance: 0,
    marks: [700, 1800, 3500],
    brief:
      '45 seconds. Land varied spins, flips and grabs. Line up with a side rail or box and countersteer to balance.',
  }
}
export const disciplines: Partial<Record<Course, EventSpec[]>> = {
  pass: [
    ski('slalom', 'Slalom', 420, [65, 45, 32]),
    ski('giant', 'Giant slalom', 750, [90, 65, 50]),
    ski('superg', 'Super-G', 1100, [105, 80, 63]),
    ski('downhill', 'Downhill', 1550, [140, 105, 82]),
    ski('backcountry', 'Backcountry', 1350, [165, 125, 95]),
  ],
  park: [
    freestyle('snowboarder'),
    freestyle('skier'),
    {
      ...freestyle('snowboarder'),
      id: 'pipe',
      name: 'Superpipe',
      brief:
        'Ride up the walls, then turn back across the pipe. Spin in the air and land cleanly. Score as much as you can in 45 seconds.',
    },
  ],
  glacier: [
    {
      id: 'race',
      name: 'Glacier Grand Prix',
      ride: 'snowmobile',
      kind: 'trial',
      distance: 5400,
      marks: [380, 290, 230],
      brief:
        'Race three riders over 5.4 km. Follow the flags and ease off on ice. Miss +5 s · Impact +2 s.',
    },
  ],
}
export const escapeFor = (course: Course): EventSpec | undefined =>
  course === 'pass' ? escapes[course] : undefined
export function eventsFor(course: Course) {
  const events = [...(disciplines[course] ?? []), ...calendar[course]]
  const escape = escapeFor(course)
  if (escape) events.push(escape)
  return events
}
const schedule: [Course, string][] = [
  ['pass', 'slalom'],
  ['pass', 'giant'],
  ['park', 'slopestyle'],
  ['park', 'pipe'],
  ['pass', 'avalanche'],
  ['glacier', 'race'],
]
export const cupTitle = 'Snow Cup'
export function cup(p: Profile) {
  const rounds = schedule.map(([course, id]) => {
    const event = eventsFor(course).find((e) => e.id === id)!
    const medal = p.records[eventKey(course, event)]?.medal ?? 0
    return { course, event, medal }
  })
  const tier = Math.min(...rounds.map((round) => round.medal))
  return { rounds, tier, completed: rounds.filter((r) => r.medal).length }
}
export function survival(course: Course): EventSpec {
  return {
    id: 'survival',
    name: 'Survival',
    kind: 'survival',
    distance: courses[course].sector,
    marks: [],
  }
}
export const scoreDuration = 45
export const timed = (e: EventSpec) =>
  e.kind === 'clean' || e.kind === 'trial' || e.kind === 'escape'
export function objective(e: EventSpec) {
  if (e.brief) return e.brief
  if (e.kind === 'survival')
    return (
      'Reach each ' +
      e.distance +
      ' m checkpoint' +
      ' before time runs out. One crash ends the run.'
    )
  if (e.kind === 'score')
    return 'Bank as much Adrenaline as you can in ' + scoreDuration + ' seconds.'
  return (
    'Cover ' +
    e.distance +
    ' m' +
    (e.kind === 'clean' ? ' without a crash.' : '. Impacts cost 2 seconds.')
  )
}
export function metric(e: EventSpec, value: number) {
  if (e.kind === 'survival') return Math.floor(value) + ' m'
  if (e.kind === 'score') return value.toLocaleString('en-US') + ' pts'
  return (
    (value >= 60 ? Math.floor(value / 60) + ':' : '') +
    (value % 60).toFixed(2).padStart(value >= 60 ? 5 : 0, '0') +
    (value < 60 ? ' s' : '')
  )
}
export function daily(now = Date.now()) {
  const day = Math.floor(now / 86400000)
  return { day, course: snowLevels[day % snowLevels.length] }
}
export type RecordEntry = { medal: number; top: number[] }
export function newProfile() {
  return {
    xp: 0,
    credits: 0,
    runs: 0,
    meters: 0,
    claimed: -1,
    owned: [0],
    paint: 0,
    records: {} as Record<string, RecordEntry>,
  }
}
export type Profile = ReturnType<typeof newProfile>
export const eventKey = (course: Course, e: EventSpec) => course + '.' + e.id
export function unlocked(profile: Profile, course: Course, index: number) {
  return index === 0 || !!profile.records[eventKey(course, calendar[course][index - 1])]?.medal
}
export const level = (p: Profile) => 1 + Math.floor(p.xp / 500)
export function equip(p: Profile, index: number) {
  if (!paints[index]) return false
  if (!p.owned.includes(index)) {
    if (p.credits < paints[index].cost) return false
    p.credits -= paints[index].cost
    p.owned.push(index)
  }
  p.paint = index
  return true
}
// GitHub project pages share an origin. Seed once from the original
// profile, then keep all future saves independent.
const key = 'wildline.snow.profile.v1'
export function loadProfile(): Profile {
  try {
    const current = localStorage.getItem(key)
    const data: Profile = JSON.parse(
      current ?? localStorage.getItem('wildline.profile.v1') ?? 'null',
    )
    if (
      !data ||
      ![data.xp, data.credits, data.runs, data.meters, data.paint, data.claimed].every(
        Number.isSafeInteger,
      ) ||
      !Array.isArray(data.owned) ||
      !data.owned.includes(data.paint) ||
      !paints[data.paint] ||
      !data.records ||
      !Object.values(data.records).every(
        (r) => r && medals[r.medal] && Array.isArray(r.top) && r.top.every(Number.isFinite),
      )
    )
      return newProfile()
    if (!current) {
      data.records = Object.fromEntries(
        Object.entries(data.records).filter(([id]) => Object.hasOwn(courses, id.split('.')[0])),
      )
      saveProfile(data)
    }
    return data
  } catch {
    return newProfile()
  }
}
export function saveProfile(p: Profile) {
  try {
    localStorage.setItem(key, JSON.stringify(p))
    return true
  } catch {
    return false
  }
}
export interface Sample {
  distance: number
  speed: number
  impact?: boolean
  penalty?: number
  action?: string
  bonus?: number
  detail?: string
  split?: string
  missed?: boolean
  offset?: number
  clearance?: number
}
export class Run {
  readonly escape?: Escape
  course: Course
  event: EventSpec
  elapsed = 0
  penalty = 0
  distance = 0
  checkpoint = 1
  remaining = 25
  bank = 0
  combo = 0
  multiplier = 1
  chainTime = 0
  label = ''
  notice = 0
  private pace = 0
  private hitting = false
  end = ''
  detail = ''
  split = ''
  constructor(course: Course, event: EventSpec) {
    this.course = course
    this.event = event
    if (event.kind === 'escape') this.escape = new Escape()
    if (event.kind === 'score') this.remaining = scoreDuration
  }
  get score() {
    return this.bank + this.combo
  }
  get value() {
    return this.event.kind === 'survival'
      ? Math.floor(this.distance)
      : this.event.kind === 'score'
        ? this.score
        : Math.round((this.elapsed + this.penalty) * 100) / 100
  }
  get medal() {
    return this.end === 'Finished'
      ? this.event.marks.filter((mark) =>
          timed(this.event) ? this.value <= mark : this.value >= mark,
        ).length
      : 0
  }
  private award(name: string, amount: number) {
    this.multiplier = this.combo ? Math.min(5, this.multiplier + 0.5) : 1
    this.combo += Math.round(amount * this.multiplier)
    this.label = name
    this.chainTime = 3
    this.notice = 1.6
  }
  private settle() {
    this.bank += this.combo
    this.combo = 0
    this.multiplier = 1
    this.chainTime = 0
  }
  update(dt: number, s: Sample) {
    if (this.end) return
    const e = this.event
    // Escape times are physical. Crashes slow the vehicle, never the slide.
    if (this.escape) {
      const slide = this.escape
      slide.advance(dt, s.distance, s.offset ?? 0, s.clearance ?? 0)
      this.elapsed = slide.time
      this.distance = slide.distance
      this.end = slide.end
      this.detail =
        this.end === 'Caught'
          ? Math.floor(slide.distance) + ' m reached'
          : Math.ceil(slide.gap) + ' m lead'
      this.split = slide.closing ? 'Closing in' : 'Pulling away'
      return
    }
    const hit = !!s.impact && !this.hitting
    this.hitting = !!s.impact
    this.detail = s.detail ?? ''
    this.split = s.split ?? ''
    if (s.missed) this.penalty += 5
    this.elapsed += dt
    this.distance = Math.max(this.distance, s.distance)
    this.notice -= dt
    this.chainTime -= dt
    if (this.chainTime <= 0) this.settle()
    if (hit) {
      this.combo = this.pace = 0
      this.settle()
      this.label = 'Chain lost'
      this.notice = 1.5
      if (e.kind === 'clean' || e.kind === 'survival') this.end = 'Crashed'
      if (e.kind === 'trial') this.penalty += 2
    } else if (!s.impact) {
      if (s.action) this.award(s.action, s.bonus ?? 100)
      this.pace = s.speed >= courses[this.course].speed ? this.pace + dt : 0
      if (this.pace >= 2 && !(e.kind === 'score' && e.ride)) {
        this.award('High speed', 45)
        this.pace -= 2
      }
    }
    if (s.penalty !== undefined) this.penalty = s.penalty
    if (this.end) return
    if (e.kind === 'survival') {
      this.remaining -= dt
      if (this.remaining <= 0) this.end = 'Time up'
      else if (this.distance >= e.distance * this.checkpoint) {
        this.remaining = Math.min(35, this.remaining + Math.max(9, 19 - this.checkpoint * 0.8))
        this.checkpoint++
        this.award('Checkpoint', 150)
      }
    } else if (e.kind === 'score') {
      this.remaining = Math.max(0, scoreDuration - this.elapsed)
      if (!this.remaining) this.end = 'Finished'
    } else if (this.distance >= e.distance) this.end = 'Finished'
    if (this.end) this.settle()
  }
}
export function record(p: Profile, run: Run, now = Date.now()) {
  if (!run.end) throw new Error('Incomplete run')
  const { event: e, course, medal, value } = run
  const id = eventKey(course, e)
  const entry = (p.records[id] ??= { medal: 0, top: [] })
  const ranked = run.end === 'Finished' || e.kind === 'survival'
  const improved =
    ranked && (!entry.top.length || (timed(e) ? value < entry.top[0] : value > entry.top[0]))
  if (ranked)
    entry.top = [...entry.top, value].sort((a, b) => (timed(e) ? a - b : b - a)).slice(0, 5)
  const oldTier = cup(p).tier
  const gain = Math.max(0, medal - entry.medal)
  entry.medal = Math.max(medal, entry.medal)
  const tier = cup(p).tier
  const promotions =
    tier > oldTier ? [{ title: cupTitle, tier, credits: (tier - oldTier) * 500 }] : []
  const today = daily(now)
  const bonus = today.course === course && e.id === 'sprint' && medal > 0 && p.claimed !== today.day
  if (bonus) p.claimed = today.day
  const xp = Math.min(150, Math.floor(run.distance / 15) + Math.floor(run.bank / 80)) + gain * 100
  const credits =
    promotions.reduce((sum, award) => sum + award.credits, 0) +
    gain * 150 +
    (bonus ? 250 : 0) +
    (medal ? 25 : e.kind === 'survival' ? Math.min(100, (run.checkpoint - 1) * 10) : 0)
  p.xp += xp
  p.credits += credits
  p.runs++
  p.meters += Math.floor(run.distance)
  return { xp, credits, promotions, bonus, improved, best: entry.top[0] }
}
