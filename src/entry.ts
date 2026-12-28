const level = new URLSearchParams(location.search).get('level')
if (level === 'rally') {
  void import('./rally/main.ts')
} else if (level === 'sea' || level === 'wave') {
  void import('./sea/main.ts')
} else {
  void import('./snow/main.ts')
}
