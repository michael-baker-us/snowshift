import type { Sled } from './physics/sled.ts'
import type { runner } from './physics/contact.ts'
import type { rockShape } from './terrain/course.ts'
import type { Trick } from './physics/aerial.ts'
import type { WeatherMode } from './atmosphere/conditions.ts'
import type { startHours } from './atmosphere/day.ts'
import type { treeForm } from './terrain/woodland.ts'

export type Rider = 'snowmobile' | 'skier' | 'snowboarder'
export type Level = import('./terrain/levels.ts').SnowLevel
export type WindMode = 'variable' | 'calm' | 'left' | 'right' | 'breeze' | 'gusty'
export interface Drive {
  turn: number
  turnResponse?: number
  slash?: number
  grab?: boolean
  straighten?: boolean
  tuck: number
  throttle: number
  brake: number
  brakeTurn?: number
  switchStance?: boolean
  spinPressure?: number
  flipPressure?: number
  jump: boolean
  jumpHeld: boolean
  trick: Trick | null
}

// Simulation callers may use a digital brake or an analog pressure.
export type DriveCommand = Partial<Omit<Drive, 'brake'>> & { brake?: number | boolean }

export interface GameInput extends Drive {
  rider: Rider
  level: Level
  wind: WindMode
  weather: WeatherMode
  lighting: keyof typeof startHours
  readonly isometric: boolean
  zoom: number
  hour: number
  cloudSpeed: number
  timeSpeed: number
}

export type Runner = ReturnType<typeof runner> & { yaw?: number }
export type Position = Pick<Sled, 'x' | 'y' | 'd'>
export type PropKind = 'Rock' | 'Flag' | 'Fence' | 'Spruce' | 'Birch' | 'Snag' | 'Lodge'
export interface Prop extends Position {
  type: PropKind
  scale: number
  yaw: number
  rock?: ReturnType<typeof rockShape>
  form?: ReturnType<typeof treeForm>
  angle?: number
  tension?: number
  broken?: boolean
  brushed?: boolean
  struck?: boolean
  bend?: number
  bendRate?: number
  charge?: number
  shock?: number
  touched?: number
  flex?: number
}

export type Impact = (prop: Prop | null, force: number, kind?: 'brush' | 'tumble') => void
export type Release = (
  tree: Prop,
  force: number,
  side: number,
  velocity: number,
  contact: boolean,
) => void
