if (new URLSearchParams(location.search).get('level') === 'sea') {
  void import('./sea/main.ts')
} else {
  void import('./snow/main.ts')
}
