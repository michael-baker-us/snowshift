// Real seconds per game day. The first step holds the current sky.
export const dayLengths = [0, 86400, 3600, 1800, 600, 300, 180, 120, 60, 30]

// Store seconds so inserting a preset never changes a rider's saved day.
export function dayRate(seconds: string | null, oldIndex: string | null) {
  const legacy = [0, 86400, 3600, 1800, 600, 300, 120, 60, 30]
  const duration = seconds ?? (oldIndex === null ? undefined : legacy[Number(oldIndex)])
  const rate = dayLengths.indexOf(Number(duration))
  return rate < 0 ? dayLengths.indexOf(180) : rate
}

export const startHours = {
  dawn: 5.5,
  golden: 6.4,
  day: 12,
  sunset: 17.6,
  alpine: 18.8,
  night: 22,
  midnight: 0,
}

// Keep the live dial moving with the sky without changing the saved start time.
export function lightPeriod(hour: number): keyof typeof startHours {
  if (hour < 4.5 || hour >= 23) return 'midnight'
  if (hour < 6) return 'dawn'
  if (hour < 8) return 'golden'
  if (hour < 16.5) return 'day'
  if (hour < 18.2) return 'sunset'
  if (hour < 19.65) return 'alpine'
  return 'night'
}

const periods = Object.keys(startHours) as (keyof typeof startHours)[]
export function nextPeriod(hour: number) {
  return periods[(periods.indexOf(lightPeriod(hour)) + 1) % periods.length]
}

export function rateLabel(index: number) {
  const seconds = dayLengths[index]
  if (!seconds) return 'Frozen'
  if (seconds === 86400) return 'Real time'
  return seconds < 60 ? '1 day in ' + seconds + ' sec' : '1 day in ' + seconds / 60 + ' min'
}

export function advanceHour(hour: number, dt: number, index: number) {
  const seconds = dayLengths[index]
  return seconds ? (hour + (dt * 24) / seconds) % 24 : hour
}

export function clockLabel(hour: number) {
  const minutes = Math.floor(hour * 60 + 1e-7)
  const two = (n: number) => String(n).padStart(2, '0')
  return two(Math.floor(minutes / 60)) + ':' + two(minutes % 60)
}
