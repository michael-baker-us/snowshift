# Repository Guidelines

## Project structure

Snowshift is a Three.js snow sports tech demo. `src/entry.ts` opens the picker in `src/menu/` or a ride in `src/snow/`. Both use `src/game/` for launch settings, links and saved selections.

- In `src/snow/`, `main.ts` manages the ride UI, `world.ts` advances the simulation and `scene.ts` assembles the mountain.
- Keep the 120 Hz physics independent of rendering. Preserve rider state across live style switches. Keep renderer imports out of `terrain/levels.ts` so the menu stays lightweight.
- Put feature code beside its callers. Use `src/shared/` for cross-feature utilities.
- `art/` contains Blender sources and generators. Commit affected runtime assets in `src/assets/` and previews in `public/scenes/`. See [development notes](docs/development.md).

## Build and development

Use Node.js 22.13 or newer. Run `npm ci` and `npm run dev` from the root. `npm run typecheck` checks the app, tools and tests. `npm run build` checks types and notices and produces `dist/`. Serve it with `npm run preview`. Keep asset URLs relative for GitHub Pages.

## Coding style

Use strict TypeScript, two spaces, single quotes and no trailing semicolons. Use camelCase for modules and functions and PascalCase for classes and types. Include `.ts` extensions and use `import type` for Node’s type stripping. Follow `.editorconfig`. No formatter or linter is configured.

## Testing

Add regression cases under `test/<feature>.test.ts` with `node:test` and `node:assert/strict`. Run `npm test` and `npm run docs:check`. There is no coverage threshold.

After building, install browsers once with `npx playwright install chromium webkit`. Run `npm run smoke` for mobile WebKit and desktop Chromium. Check both cameras and all five styles for visual changes. Run `npm run bench -- --snow` separately to avoid GPU contention.

## Security and contributions

Keep secrets and machine paths out of tracked files and client assets. Follow [SECURITY.md](SECURITY.md) for reporting. Regenerate [notices](docs/releasing.md#update-notices) after dependency changes.

Write imperative commit subjects such as “Show Prism Plunge routes on the trail map”. Describe the change, link relevant issues, list checks and attach screenshots or clips for visual changes. Pushes to `main` deploy to Pages. Check the published build with `npm run smoke -- --pages`.
