# Developing Snowshift

[Play](https://michael-baker-us.github.io/snowshift/) · [README](../README.md) · [Source layout](#source-layout) · [Tests](#verify) · [Blender](#rebuild-the-models) · [Troubleshooting](#troubleshooting) · [Releases](releasing.md)

## Run locally

Use Node.js 22.13 or newer. Run commands from the repository root. The game ships with the generated assets, so you can play and test without installing Blender.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. No environment file or API key is needed. For an iPhone on trusted Wi-Fi, start Vite with `npm run dev -- --host 0.0.0.0` and open the network URL on the phone. An ordinary HTTP LAN URL exercises the WebGL 2 path. Use localhost on the development machine or an HTTPS deployment to test WebGPU with a supporting browser. Open `?level=pass&stats` to display the backend and frame rate. Try `?level=pass&webgl&stats` to force fallback or `?level=pass&lite&stats` to test the reduced graphics settings on desktop.

Vite bundles the TypeScript app. Node runs the tests and tools by stripping types, so include the `.ts` extension in local imports and use `import type` for types.

### Mobile and low-power rendering

| Profile | Starting render budget | Shadows |
| --- | --- | --- |
| Desktop | Up to 1.8 million pixels above 1.25× density, otherwise up to 1920 × 1080 pixels | 2048² |
| iPhone or iPad | 400,000 pixels at up to 1× | 768² |
| Other phones and tablets | 520,000 pixels at up to 1.25× across all styles | 1024² |
| [Lite](https://michael-baker-us.github.io/snowshift/?lite) | 400,000 pixels at up to 1× | 768² |

Desktop multisampling is reserved for viewports up to 1.8 million CSS pixels at 1.25× density or less. Pixel caps its scene at 380 pixels on the long edge. Phones keep a stable output size and sample Pixel’s smaller scene with nearest filtering. Phones and Lite use smaller models, textures, cloud fields and close snow grids, with no multisampling. Lite and iOS also reduce spray counts. All profiles keep the same terrain, 120 Hz physics and draw distance.

Lite activates with `?lite`, a data saver request, or a browser reporting four or fewer logical processors or 4 GB of memory or less. [Processor count](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/hardwareConcurrency) and [memory](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/deviceMemory) are optional hints. Frame times drive [resolution adjustments](../src/game/quality.ts) during a ride. Phones retain the measured scale between looks and defer resizing through takeoff, flight, rails and landing. Resolution recovers up to the starting budget.

All seven courses are available in Lite. Below 21 FPS, Lite and iOS can try rendering below 86% of its starting width and height. Each such step has to gain at least 2 FPS in the next sample. Otherwise Lite restores the previous scale and waits for full resolution before retrying that step.

A shared ride link or refresh opens the title carousel with the ride settings. Only the renderer tests and capture tools use `?standalone&level=pass` to bypass it. On mobile, reopening an interrupted load within two minutes tries WebGL 2 at Lite resolution if the tab retained session storage. The selected style stays in place. To test this profile use `?home=pass&webgl&lite`.

The carousel shows its poster until the first render completes. If loading stalls, the GPU stops presenting frames, or the browser loses the device, the carousel can retry once in WebGL 2. A second failure changes the same launch button to **Retry**. Switching mountains releases the previous renderer, even if it was still starting.

After changing textures or baking cloud fields, run `python3 art/mobile.py` with Pillow installed. After changing the Alpine, Summit, Miniature or rider models, run `npm run pack:kits`. Commit the generated files. No Blender or mesh simplification runs in the browser.

## Source layout

[Entry](../src/entry.ts) opens either [the menu](../src/menu/home.ts) or [a ride](../src/snow/main.ts). Both use [game](../src/game/) for launch, links and saved selections. The menu can hand off its [live mountain preview](../src/menu/liveMountain.ts) to the rider. Keep the [course catalog](../src/snow/terrain/levels.ts) lightweight so selecting a mountain doesn't load the renderer into the menu.

Within a ride, [main](../src/snow/main.ts) owns the UI and run state, [world](../src/snow/world.ts) advances the simulation and [scene](../src/snow/scene.ts) assembles the rendered mountain. Use the feature directories below to change one part of that flow.

| Change | Start here |
| --- | --- |
| Mountain picker and Gear | [Home carousel](../src/menu/homeCarousel.ts), [weather and rider preview](../src/menu/mountainPreview.ts), [showroom](../src/menu/showroom.ts) and [turntable](../src/menu/turntable.ts). The [garage bake](../scripts/garage.ts) builds previews from the same [model URLs](../src/snow/rendering/kits.ts) as a ride. |
| Controls and on-screen UI | [Input](../src/snow/input/) maps gestures and keys to commands. [Ride UI](../src/snow/ui/) owns the HUD, settings, photo mode and trail map. |
| Handling and impacts | [Sled.step](../src/snow/physics/sled.ts) runs at 120 Hz. Follow it into [takeoff and landing](../src/snow/physics/flight.ts), [velocity and drag](../src/snow/physics/integration.ts), [collisions](../src/snow/physics/collisions.ts) and [ski, board and track contact](../src/snow/physics/runners.ts). |
| Rider appearance and movement | [Rig](../src/snow/rider/rig.ts) builds the model and [materials](../src/snow/rider/riderMaterials.ts) once. [Rider](../src/snow/rider/rider.ts) samples [stance](../src/snow/rider/stance.ts) and poses the [body](../src/snow/rider/body.ts), [legs](../src/snow/rider/legs.ts) and [arms](../src/snow/rider/arms.ts). [Snowmobile](../src/snow/rider/snowmobile.ts) handles the machine. |
| Mountain shape and routes | [Terrain](../src/snow/terrain/) defines the height field, trails, park features and obstacle placement. The simulation, trail map and scenery share these coordinates. |
| Trail markers | [Junctions](../src/snow/terrain/trails.ts) follow groomer forks and traverses. [Trial plan](../src/snow/wayfinding/trialPlan.ts) places signs on each rideable surface and shares timing lines and jump locations with the map and [snow dye](../src/snow/wayfinding/trialDye.ts). [Prints](../src/snow/wayfinding/prints.ts) and [wind](../src/snow/wayfinding/markerWeather.ts) are generated at runtime. Rebuild both sets of previews after changing the start area. |
| Trial cliffs and foreground | [Strata](../src/snow/scenery/strata.ts) shades banks, arches and glaciers in world space. [Landmarks](../src/snow/terrain/landmarks.ts) places trees and rocks. [Poly and Miniature shapes](../src/snow/scenery/trialStone.ts) share contact heights with the Blender rocks. |
| Hollow Crown time trial | [Layout](../src/snow/crown/layout.ts) supplies the snowfield, bounded upper floors, soffits, switchback and map. [Contact](../src/snow/crown/contact.ts) selects a support surface after integration. The [clock](../src/snow/crown/clock.ts) observes the two timing planes and never drives the rider. [Jump profiles](../src/snow/crown/jumps.ts) use the same [takeoff shape](../src/snow/terrain/takeoffs.ts) as Prism. Records use `snowshift.crown.v3.*`. |
| Prism Plunge time trial | [Route](../src/snow/prism/route.ts) defines the fixed course used by [physics and timing](../src/snow/prism/trial.ts), the snow mesh and [track markers](../src/snow/wayfinding/trialMarkers.ts). [Scoreboard](../src/snow/prism/score.ts) saves splits locally under `snowshift.prism.v5.*`. Bump the storage key version after changes that invalidate old times. |
| Snow and tracks | [Surface](../src/snow/surface/) builds [distant tiles](../src/snow/surface/piste.ts) and the [close surface](../src/snow/surface/surface.ts). [Wake](../src/snow/surface/wake.ts) records displaced snow. [Particles](../src/snow/particles/) handle airborne snow and spray. |
| Trees, buildings and lifts | [Forest](../src/snow/scenery/forest.ts) streams scenery. [Crowns](../src/snow/scenery/crowns.ts), [materials](../src/snow/scenery/forestMaterials.ts) and [instance batches](../src/snow/scenery/forestBatches.ts) control geometry, shading and drawing. |
| Weather and lighting | [Atmosphere](../src/snow/atmosphere/) owns the clock, climate presets, sky, wind and light. The [cloud shadow cache](../src/snow/atmosphere/cloudShadows.ts) shares the layer dimensions and speeds with the [sky shader](../src/snow/atmosphere/sky.ts). |
| Camera, rendering and sound | [Camera](../src/snow/camera/) handles chase and isometric views. [Rendering](../src/snow/rendering/) loads models and textures and sets up the renderer, shadows and passes. [Audio](../src/snow/audio/) mixes wind, impacts and surface sounds. |

Keep feature-specific code next to its callers. [Shared](../src/shared/) holds small utilities used across features. [Art scripts](../art/) produce the checked-in [runtime assets](../src/assets/). The [tests](../test/) and [offline tools](../scripts/) import feature modules directly.

## Maintaining a mountain

1. Keep the level ID consistent across [course types](../src/snow/terrain/levels.ts), [climate](../src/snow/atmosphere/climate.ts) and [trails](../src/snow/terrain/trails.ts).
2. Check the course with both cameras. Use [the capture script](../scripts/styles.ts) to update its wide, tall and tile images. Rebuild before running the browser tests.
3. Run the [snow benchmark](../scripts/snowBench.ts) after changing terrain, weather, materials or draw distance. Run the garage bake check when models or poses change.

## Publish on GitHub Pages

See [release instructions](releasing.md) for the [workflow](../.github/workflows/pages.yml), packaging and deployment checks.

Use the published site for the primary post-deployment check. Run these commands separately to avoid competing for the GPU.

```sh
npm run smoke -- --pages
npm run bench -- --pages --live --park --sustained --retina
npm run bench -- --pages --snow
```

The smoke test covers the menu, previews, Gear, all seven courses and live switches in fresh WebKit and Chromium sessions. The benchmarks check Summit Park in desktop WebKit and full-speed runs on each mountain in mobile WebKit. Add `--pages` to any benchmark to use GitHub Pages directly. The URL printed at startup identifies the target.

## Verify

Run `npm run typecheck` for a standalone check of the game, tests and tools. The development server and `npm test` strip types for speed. The production build checks types and [license notices](releasing.md#update-notices) before bundling. Run `npm run docs:check` to check local links, heading references and script names without network access.

```sh
npm test
npm run docs:check
npm run build
npm run preview
```

For automated browser tests, run the following separately after building. Both scripts start their own temporary preview server.

```sh
npx playwright install chromium webkit
npm run smoke
npm run bench
npm run bench -- --snow
npm run bench -- --snow --webgl --lite
npm run bench -- --matrix --frames
npm run bench -- --matrix --all-presets --pages
npm run bench -- --matrix --park --webgl
CHROME_CHANNEL=chrome npm run bench -- --matrix --desktop
npm run bench -- --load
npm run bench -- --load --lite
npm run bench -- --menu
npm run bench -- --live
npm run bench -- --garage
npm run bench -- --carve --blizzard
npm run bench -- --park
npm run bench -- --live --park --sustained --retina
```

The snow benchmark rides all seven courses in mobile WebKit at 402 × 844 CSS pixels with 3× device scale. Each run accelerates, makes three turns and records median, 95th and 99th percentile frame intervals after warmup, plus frames over 33.3 ms. WebGPU captures draw calls, estimated triangles across all passes and the 99th percentile of bytes sent through `GPUQueue.writeBuffer` per frame. The load benchmark reports encoded resource sizes and cumulative WebGPU allocation requests through the first four frames. Driver memory and browser overhead are excluded. Compare runs on the same hardware at the same render size.

The [ride benchmark](../scripts/rideBench.ts) enters through the live menu in mobile WebKit. It cycles five styles on every mountain and varies weather, time, rider, wind, camera, zoom, steering and movement. Use `--desktop` for Chromium or `--retina` for desktop WebKit. Add `--webgl` or `--lite` to check lower tiers. The standard run holds 175 scenarios for 1.6 seconds each. The `--all-presets` stress run visits all 3,675 mountain, style, weather, rider and lighting combinations for 80 ms each. This tests rapid changes. Use `--ms=5000` for longer samples.

Each JSON line reports animation frame intervals, frames over 25 ms and stalls of at least 50 ms. Style preparation runs while riding and gets separate timing fields on the following row. Include `--frames` for paired interval and speed arrays. Compare total frames divided by total seconds and inspect the worst intervals. A browser viewport simulates layout and touch capabilities, not a phone’s GPU or thermal limits.

### Reference measurements

Compared with [89dd4e0](https://github.com/michael-baker-us/snowshift/commit/89dd4e0) on one Apple M3 Mac. These are local production previews. GitHub Pages compresses some binary assets in transit.

| Test | Before | After |
| --- | ---: | ---: |
| Frostline Pass cold resources, mobile WebKit | 6.6 MiB | 4.9 MiB |
| Frostline Pass cold load, throttled Chrome WebGL 2 | 8.39 s | 6.55 s |
| Average triangles per frame across five WebGPU runs | 1,013,789 | 744,332 |
| Frostline Pass 99th percentile buffer writes per frame | 2,211 KiB | 510 KiB |
| Cinder Chute 99th percentile buffer writes per frame | 2,195 KiB | 2,199 KiB |

For the cold load, alternate builds with a fresh browser context on each visit to `?standalone&level=pass&rider=skier&webgl`. Use a 440 × 956 mobile viewport at 3×, 4× CPU slowdown, 70 ms latency and 10 Mbps download. Measure from navigation through four animation frames after the start button appears. The table shows the median of three visits per build. On WebGPU, both builds rendered at 502 × 1055 with a 17 ms median frame interval. The repeated wide turns on Cinder Chute still require full snow uploads.

To use an installed copy of Chrome, set `CHROME_CHANNEL=chrome`. Mobile WebKit uses the iPhone 16 Pro Max user agent to exercise iOS scheduling. Emulation helps compare builds on the same machine. Check sustained performance on an iPhone separately.

| Benchmark | What it measures |
| --- | --- |
| `--load` | Startup on every mountain at 440 × 956 CSS pixels and 3× density. Includes asset sizes, time through four frames and estimated WebGPU allocations, excluding browser and driver overhead. |
| `--menu` | Decoded preview and live scene latency by mountain, then frame gaps, network requests and 3D loads while changing mountains, opening Gear and changing colors. Also checks the handoff from preview to ride. |
| `--live` | Frame gaps, WebGPU writes and synchronous pipeline requests during drop-in, cruising, individual controls, mixed taps and two full style cycles. Reports the next frame and visible style change separately. Add `--park` for the jump course. |
| `--live --park --jumps --mobile` | Ride Summit Park in touch WebKit at 440 × 956 and 3×. Trigger each style change while airborne, repeat the cycle and tap all five in a burst. Compare `airborneSwaps`, swap delay and frame gaps. Add `--webgl` for the fallback. |
| `--live --sustained` | Hold forward through the drop, 8.5 seconds of cruising, 3.3 seconds per style and a five-tap burst with rider, camera and conditions changing too. Compare 95th and 99th percentile frame times, frames over 33 ms and triangles submitted. Add `--park` for Summit Park and `--retina` to isolate desktop WebKit at 1512 × 891 and 2× density. |
| `--garage` | Time to first model draw, paint changes and reopening Gear. |

## Troubleshooting

- **Blank page or missing assets.** Serve a fresh build with `npm run preview`. Opening `dist/index.html` directly bypasses HTTP module loading. On a subpath, serve the whole directory, including `assets/`.
- **Renderer stalls.** Start with `?home=pass&webgl&lite`. Compare `?level=pass&stats` on the same browser and record the backend and frame rate. Include the selected mountain, style and device in reports. See [browser data](../SECURITY.md#browser-data) before clearing storage.
- **Missing Playwright executable.** Install both browsers after upgrading Playwright. To use a local Edge installation for the Chromium leg, run `CHROME_CHANNEL=msedge npm run smoke`. WebKit is still required. Only the optional iOS simulator benchmark uses `SNOWSHIFT_SIM` to select an existing simulator by ID.
- **Stale license inventory.** Follow [Update notices](releasing.md#update-notices) after intentional dependency changes. A normal build checks the recorded files offline.

## Art styles and mountain scenery

Use `?level=pass&style=painterly` to try a look without changing the saved preference. Other values are `original`, `pixel`, `miniature` and `poly`. Change `defaultStyle` in [src/shared/art.ts](../src/shared/art.ts) to set the default for new players. See [scenery art and preview generation](../art/style-prompts.md) for the texture sources and menu capture workflow.

### Testing mobile switches

Run `npm run build` and then `npm run bench:ios -- --all` on a Mac with Xcode and a compatible iOS simulator runtime. The [Safari benchmark](../scripts/iosBench.ts) creates a disposable iPhone 16 Pro Max simulator, starts a loopback preview and opens Safari. The default run allows first-boot services to settle before launching Safari, without visiting the game or populating its caches. Add `--cold-boot` to launch immediately after the simulator boots and stress the game during OS setup. Both modes use the same hitch limits. The command shuts down and removes its simulator when finished. To target one mountain use `npm run bench:ios -- --level=park`. Add `--webgl` to force WebGL 2. To reuse a running test simulator, set `SNOWSHIFT_SIM` to its UDID.

Use `npm run bench:ios -- --webview --level=park` to repeat the test in a [temporary WKWebView app](../scripts/iosWebView.swift). It uses a fresh website data store, phone browser insets and a Chrome iOS user agent. [Chrome for iOS uses WebKit](https://github.com/chromium/chromium/tree/main/ios/web). This fixture exercises the embedded engine and the site's browser detection. It cannot simulate Chrome's own UI, extensions or resource limits. The test removes its app on exit. To exercise the same browser identifier against the public deployment, run `npm run bench -- --pages --chrome-ios --live --jumps --level=park` in Playwright WebKit.

The probe requests a run immediately, accelerates, triggers jumps and cycles the dial twice. It logs preview and launch times separately. It records style handoff time, the backend actually used, frame intervals, and pipeline creation counts. On WebGPU it measures completion of queue submissions that acquired a canvas texture. On WebGL it counts draws submitted to the screen. Neither measure can guarantee when a frame reached the physical display. A gap above 250 ms, a switch above one second or missing frames fails the check. These are regression limits for freezes, not a 60 FPS target. The local server injects the probe only during this test. No player telemetry is sent.

Run `npm run bench -- --pages --mobile --live --jumps --level=crown` to check the deployed build with [Playwright’s mobile profile](https://playwright.dev/docs/emulation). Compare both types of tests on the same machine. [Apple documents the limits of Simulator](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices). A real phone is still needed for thermal throttling, GPU throughput and process memory limits.

### Switching during a ride

The [style dial](../src/snow/ui/settings.ts) and **3** follow the [picker order](../src/shared/art.ts). Each tap advances the dial. Desktop shows each step. On phones, another tap during a switch supersedes the pending look. A full lap can return to the visible style without building the intermediate scenes. Only a successful swap changes the saved choice. Pausing clears pending steps. The home picker previews the latest selection and can reuse the loaded mountain when changing styles.

On iOS, a settled live summit starts preparing the remaining styles after 850 ms. An early **Drop in** joins that work in the existing cancellable wait. The [scheduler](../src/snow/rendering/phone.ts) fetches one look ahead and renders one scene at a time into its offscreen target. This covers the expensive first draw that [can persist after asynchronous compilation in Safari](https://bugs.webkit.org/show_bug.cgi?id=324043). Each optional download has a five-second timeout. Genuine progress during setup resets the separate stall watchdog. Explicit Lite, Data Saver and recovery skip this step. Skipped looks remain available on demand.

The hosted preview can fetch the next style's assets while the starting shaders compile. [One standby slot](../src/snow/rendering/styleSlot.ts) lets a tap join that work. On desktop WebGPU, the first prediction starts after the summit has rendered. Subsequent predictions wait for six frames at 48 FPS or faster with at most 6 ms of main-thread work each. Lite, recovery and Data Saver skip speculative downloads.

Each mountain keeps one renderer and one visible canvas throughout the run. Each visited look retains its own materials and compiled pipelines. Full-size looks share one HDR colour and depth pass. Pixel uses a small separate pass. Only the current and incoming looks stream snow tiles. They share immutable geometry except around Miniature chalets, where a sparse list of height changes restores the different snowdrifts without resampling the terrain. Both snow profiles and their per-style meshes stay available until the last view releases that tile. The four standard styles share a track grid and GPU texture. Miniature samples both track channels at higher density. Spare frames before a change in density [transfer the next grid in slices](../src/snow/rendering/uploads.ts) of up to 768 KiB. This uses a version-checked Three r188 attribute hook. The active draw handles any remaining ranges and is the fallback if the hook is unavailable. The standby scene writes only to offscreen targets. Changing styles leaves the canvas size and adaptive resolution history intact.

The [mountain loader](../src/snow/rendering/assets.ts) reuses decoded models. Preparation [yields between tasks](https://web.dev/articles/optimize-long-tasks) and [compiles shaders asynchronously](https://threejs.org/docs/pages/Renderer.html#compileAsync). Shadow and colour warmup restore the active renderer before yielding. A live switch uses the next scheduled draw and carries forward the rider pose, tracks, cloud motion and obstacle state.

On iOS, the ride targets 60 draws per second. WebGPU allows two outstanding ride frames. The [phone scheduler](../src/snow/rendering/phone.ts) prepares incoming materials in small batches and defers unused snowmobile shaders until requested. The previous rider stays visible while the new equipment warms. On iOS WebGL 2, startup also compiles the five final color shaders so WebKit can finish linking them before the run begins. The physics clock still runs at 120 Hz.

After building, run `npm run bench -- --live --cold --level=park` to press the dial immediately after drop-in and compare the first cycle with a second one. The check fails if a switch replaces the canvas.

Run `npm run bench -- --styles` for Chrome and touch WebKit. It allows 2.6 seconds of riding between presses and reports the time to display the style, the next animation frame, requests and frame gaps during preparation. The frame measurement excludes display scanout. Add `--quick` to shorten the interval to 175 ms after each switch or `--lite` to measure on-demand switches.

### Preparing artwork

With NumPy and Pillow installed, run `.venv/bin/python art/ranges.py` for Original and `.venv/bin/python art/illustrated_ranges.py` for Painterly, Miniature and Pixel. [Landscape selection](../src/snow/atmosphere/landscape.ts) picks the art for each mountain. Poly builds its ridges from geometry at runtime. [The sky shader](../src/snow/atmosphere/sky.ts) lights the terrain at runtime. [Sky effects](../src/snow/atmosphere/ranges.ts) animate the aurora and valley clouds.

Run `npm run build` before taking captures and again to include them in the site. Use `npm run bake:styles -- aurora` for comparison shots, tiles and standalone loading screens. Use `npm run bake:summits -- aurora` for the carousel. Both scripts accept optional mountain, style and camera filters. Omit them to capture everything or use `all` to skip a filter.

[The carousel](../src/menu/summitPreview.ts) uses real start poses for each mountain, rider, style, camera and orientation. It preloads one shot, then decodes its two neighbours at low priority unless Data Saver is on. The captures use the default gear and dawn lighting. The single live mountain takes over with the selected conditions and colors. Drop in reuses it immediately or bypasses the swipe delay and shows a cancellable wait after 300 ms.

The layout follows [W3C carousel controls](https://www.w3.org/WAI/tutorials/carousels/controls/) and [Apple’s game interface guidance](https://developer.apple.com/design/human-interface-guidelines/designing-for-games). Keep the preview edge to edge, [decode the next image before replacing the current one](https://developer.mozilla.org/en-US/docs/Web/API/HTMLImageElement/decode), and [avoid blocking navigation on loading](https://developer.apple.com/design/human-interface-guidelines/loading).

## Rider sound and art

See the [recording credits and asset guide](foley.md) for the seven snow and engine clips, audio rebuild instructions, and open tools and gear models for new variants.

## Rebuild the models

After changing the Blender vehicle exports or the base rider in `art/rider.py`, run `npm run pack:kits` and then `npm run bake:garage` to regenerate the three checked-in meshes under `src/assets/garage/`. This uses the game's Three.js assemblies and rider poses, simplifies the triangles, bakes ambient occlusion and packs the geometry with meshoptimizer. The normal build uses the checked-in files. Run `npm run bake:garage -- --check` to compare a fresh bake with those files without writing changes.

The [Miniature rider](../art/figurine.py) uses the shared rider script to build `src/assets/figurine.glb`. Run it again after changes to the shared shapes. The [Miniature clothing and rig](../art/style-prompts.md#miniature-rider) are specific to this style. Changes confined to the figurine do not require a Gear bake.

The browser loads `src/assets/alpine.glb` or its compact counterpart in `src/assets/mobile/`. The editable Blender scene is [art/Alpine.blend](../art/Alpine.blend). To regenerate both files from the procedural model definitions, run `blender -b -P art/model.py` from the repository root using Blender 4.3, or use Blender's Python package.

```sh
python3.11 -m venv .venv
.venv/bin/pip install bpy==4.3.0 'numpy<2' Pillow
.venv/bin/python art/model.py
.venv/bin/python art/rider.py
.venv/bin/python art/figurine.py
.venv/bin/python art/park.py
npm run pack:kits
npm run bake:garage
.venv/bin/python art/spindrift.py
.venv/bin/python art/clouds.py
```

[The park generator](../art/park.py) builds [Summit.blend](../art/Summit.blend) and `src/assets/summit.glb`. Keep the Floodlight and Gallery mesh origins, vertex colours and UVs when editing. The shader reads the material ID and spectator animation phase from UV.x and the movement weight from UV.y. [The venue renderer](../src/snow/scenery/venue.ts) uses the jump dimensions to place the flags, paint and tracks. The [floodlight shader](../src/snow/scenery/stands.ts) uses the same tower locations as the mesh instances. Each pair lights the snow, rider and vehicle without extra shadow maps. To see the effect, select Summit Park and set Start time to Moonlight.

The model script replaces the scene and export. It loads [art/scenery.py](../art/scenery.py) to build the lodge, lift, trees, rocks, and course markers. Most scenery carries baked occlusion in the vertex colors and a surface ID in the first UV coordinate. Rocks use the original UVs from the simplified [boulder mesh](../art/boulder.glb). The generator stores snow cover, height and ridge variation in the red, green and blue channels. Keep these attributes when editing the scenery. The bark, timber and stone maps in `src/assets/surfaces/` ship with the build.

The rider script builds both outfits and their equipment in `src/assets/rider.glb`, baking occlusion into vertex colors. At runtime, the [rider rig](../src/snow/rider/rider.ts) bends the clothing around the hips, knees, and elbows and keeps the boots aligned with the bindings.

The spindrift script separately rebuilds the snow clump and powder atlas in `src/assets/aggregate.glb` and `src/assets/spindrift.png`. Keep hand-edited variants in separate files.

For the two trials use `.venv/bin/python art/clouds.py prism` and `.venv/bin/python art/clouds.py crown` with the Blender wheel and Pillow. Each writes a dedicated pair of density fields at both resolutions. Run `.venv/bin/python art/alpine.py` to rebuild the illustrated cloud decks. The two trial panoramas and firs are independent artwork. See [the art notes](../art/style-prompts.md) for export settings. Rebuild the game before baking previews for either course.

The [cloud generator](../art/clouds.py) bakes the local density maps `src/assets/clouds.bin` and `src/assets/cirrus.bin`. The sky renderer projects the moving layers above a distant mountain panorama. The snow texture and evergreen atlas are generated raster assets. Snow, runner marks, contact shading, weather, suspension response, collisions, and ambient sound run locally. Third-party asset, font and Three.js notices ship in [licenses.txt](../public/licenses.txt).
