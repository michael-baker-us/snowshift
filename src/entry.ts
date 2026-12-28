if (new URLSearchParams(location.search).get('level') === 'sea') {
  document.body.replaceChildren()
  void import('./sea/main.ts')
} else {
  void import('./main.ts')
}
