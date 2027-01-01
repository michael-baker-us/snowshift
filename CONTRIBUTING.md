# Contributing to Snowshift

Snowshift's central feature is switching art styles during a ride. A style change should preserve the rider's line, speed, stance and tracks.

## Get started

Use Node.js 22.13 or newer and npm. From the repository root, run `npm ci` and `npm run dev`. The browser loads checked-in assets. Blender is only needed for model work.

Read the [source map](docs/development.md#source-layout), [repository conventions](AGENTS.md) and [code of conduct](CODE_OF_CONDUCT.md). For security concerns, follow [private reporting instructions](SECURITY.md#reporting-a-vulnerability).

## Make a focused change

- Put a regression test beside related cases in `test/`. For example, run `node --experimental-strip-types --test test/wayfinding.test.ts` while adjusting trail markers.
- Keep the 120 Hz simulation independent of the frame rate. Reuse terrain and route data for physics, rendering and the map.
- For artwork, record sources, permissions and edits. Follow the [asset workflow](docs/development.md#preparing-artwork) and include the affected generated files. Avoid unrelated binary updates.
- For dependency or attribution changes, follow the [notice workflow](docs/releasing.md#update-notices). Use npm to keep the lockfile in sync.

## Verify and submit

Run `npm test`, `npm run docs:check` and `npm run build`. For browser changes, follow the [Playwright instructions](docs/development.md#verify). Check touch and keyboard input, both cameras, and transitions into and out of each affected style. Compare performance on the same device with the same settings.

Use an imperative commit subject, for example “Keep trail markers visible in fog”. Describe what changed, why, related issues and the checks you ran. Include comparable images or a short clip for visual changes. For performance work, include the course, renderer, device, browser and measurements. Label emulated results clearly.
