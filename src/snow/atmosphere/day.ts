// Real seconds per game day. The first step holds the current sky.
export const dayLengths = [0, 86400, 3600, 1800, 600, 300, 120, 60, 30]
export const startHours = {
  dawn: 5.5,
  golden: 6.4,
  day: 12,
  sunset: 17.6,
  alpine: 18.8,
  night: 22,
  midnight: 0,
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
