import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Keep the static site self-contained, even for a custom output directory.
// Vite already copies the original, plain-text credits from public/.
export default defineConfig({
  plugins: [
    {
      name: 'snowshift-licenses',
      apply: 'build',
      generateBundle() {
        for (const fileName of [
          'LICENSE',
          'THIRD_PARTY_NOTICES.md',
          'docs/dependency-licenses.txt',
        ]) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync(fileName) })
        }
      },
    },
  ],
})
