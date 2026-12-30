# Repository Guidelines

## Project Structure

Snowshift is a Three.js snow sports tech demo. `src/entry.ts` opens the mountain picker in `src/menu/` or a ride in `src/snow/`. Both use `src/game/` for launch settings, links, and saved selections.

- In `src/snow/`, `main.ts` manages ride state and UI, `world.ts` advances the simulation, and `scene.ts` assembles the mountain.
- Keep feature code in directories such as `physics/`, `terrain/`, and `rendering/`. Put reusable utilities in `src/shared/`.
- Keep the course catalog in `src/snow/terrain/levels.ts` free of renderer imports so browsing mountains stays lightweight.
- `art/` contains Blender sources and generators. Commit generated runtime assets in `src/assets/` and menu previews in `public/scenes/`. See [development notes](docs/development.md) for regeneration steps.

## Build and Development

Use Node.js 22.13 or newer. Run commands from the repository root.

- `npm ci` installs locked dependencies.
- `npm run dev` starts Vite.
- `npm run typecheck` checks the app, tests, and tools.
- `npm run build` type-checks and bundles into `dist/`. Keep asset URLs relative for GitHub Pages under `/snowshift/`.
- `npm run preview` serves the production build locally.

## Coding Style

Use strict TypeScript, two-space indentation, single quotes, and no trailing semicolons. Use camelCase for files and functions and PascalCase for types and classes. Include `.ts` in local imports and use `import type` so Node can strip types. No formatter or linter is configured.

## Testing

Run `npm test` for the Node test suite. Add regression cases in `test/<feature>.test.ts` using `node:test` and `node:assert/strict`. No coverage threshold is enforced.

After building, install browsers once with `npx playwright install chromium webkit`. Run `npm run smoke` for desktop Chromium and mobile WebKit. For rendering changes, check both cameras and all five styles. Run `npm run bench -- --snow` separately to avoid GPU contention.

## Commits and Pull Requests

Write short, imperative commit subjects such as “Show Prism Plunge routes on the trail map”. In pull requests, describe the user-visible change, link relevant issues, and list checks run. Include before-and-after screenshots or clips for visual changes.

Pushes to `main` trigger tests, build, and GitHub Pages deployment. Verify the published demo with `npm run smoke -- --pages`.
