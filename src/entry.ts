const level = new URLSearchParams(location.search).get('level')
if (new URLSearchParams(location.search).has('preview'))
  document.documentElement.dataset.preview = 'true'
if (!level) {
  void import('./game/home.ts')
} else if (level === 'rally') {
  void import('./rally/main.ts')
} else if (level === 'sea' || level === 'wave') {
  void import('./sea/main.ts')
} else {
  void import('./snow/main.ts')
}
