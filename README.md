# Downhill · Frostline Pass

A single, continuous mountain pass for skiing, snowboarding, and snowmobiling. Take the clean line through the trees or break through flags and fences. There are no scores, timers, or unlocks.

![Snowmobile at the top of Frostline Pass on WebGPU](docs/pass-launch.jpg)

[Watch the longer view downhill](docs/draw-distance.mp4) · [Watch the clouds cross the pass](docs/sky-run.mp4) · [Portrait view](docs/sky-portrait.jpg) · [Under the lift](docs/pass-lift.jpg) · [Birches and spruces](docs/mixed-woods.jpg) · [Rendering research and measurements](docs/rendering.md)

Earlier builds · [Watch a branch brush](docs/wind-run.mp4) · [Watch a powder run](docs/powder-run.mp4) · [See the iPhone simulator](docs/iphone-simulator.jpg) · [First visual pass](docs/first-pass.jpg)

## Ride

Choose **Snowmobile**, **Skier**, or **Snowboarder** and tap **Drop in**. To switch during a run, pause and change **Ride**. You keep your momentum and distance. The browser remembers your choice when local storage is available.

The [skier](docs/skier.jpg) cuts two narrow tracks, changes direction quickly, and brakes by pushing the ski tails apart. The [snowboarder](docs/snowboarder.jpg) leans into longer turns, presses one track, and swings the board across the slope to brake on the heel edge.

Put a thumb anywhere on the slope and drag sideways to steer. On the snowmobile, drag up to open the throttle and drag diagonally to steer under power. On skis or a snowboard, drag up and hold to tuck for speed. The farther you drag, the lower the rider crouches. Drag diagonally to steer while tucked. Pull down to brake. Lift to release. Tap pause to adjust steering, camera distance, wind, and units. Sound starts off.

On the snowmobile, try coasting to the lift, then accelerate and turn. The front skis cut two thin grooves. The rear track presses a wider tread between them and throws a plume of powder as you add power. Pull down to brake and watch the tail light reflect on the snow.

Under **Ride settings → Wind**, choose Calm, Light breeze, Variable (the default), Strong gusts, Steady left, or Steady right. Left and right describe where the wind blows as you face downhill. You can change it while paused. Your browser remembers the choice when local storage is available.

To test the wind, watch the flags and low sheets of blowing snow as a gust crosses the pass. Around 14 m, steer gently right toward the spruce by the lodge. Aim to pass just left of its trunk. A brush shakes snow onto the right side of the snowmobile. A direct trunk hit knocks the snowmobile sideways.

| Desktop | Action |
| --- | --- |
| Enter or Space | Start |
| Hold W or ↑ | Accelerate the snowmobile or tuck on skis or a snowboard |
| A and D, left and right arrows, or pointer drag | Steer |
| Space, S, or down arrow | Brake |
| P or Escape | Pause |
| R | Return to the launch |
| M | Toggle sound |

## Run locally

Use Node 22.13 or a newer compatible release.

```sh
npm ci
npm run dev -- --host 0.0.0.0
```

Open the network URL shown by Vite on an iPhone connected to the same Wi-Fi. An ordinary HTTP LAN URL exercises the WebGL 2 path. Use localhost on the development machine or an HTTPS deployment to test WebGPU with a supporting browser. Append `?stats` to display the backend and frame rate. Try `?webgl&stats` to force fallback or `?lite&stats` to skip the WebGPU post-processing pipeline.

## Publish on GitHub Pages

The [workflow](.github/workflows/pages.yml) tests and builds on pushes to main or a manual run. Select **GitHub Actions** in the repository's **Settings → Pages → Build and deployment** before running it. The workflow publishes only `dist/`. Relative asset URLs allow the same build to work at a site root or at `/downhill/`. See [GitHub's Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Verify

```sh
npm test
npm run build
npm run preview
```

For automated browser tests, run the following separately after building. Both scripts start their own temporary preview server.

```sh
npx playwright install chromium webkit
npm run smoke
npm run bench
npm run bench -- --carve
```

Set `CHROME_CHANNEL=chrome` to use a locally installed Chrome instead of Playwright's downloaded Chromium. The benchmark prints frame intervals for short runs. It does not measure sustained iPhone performance.

## Rebuild the models

The browser loads the checked-in `src/alpine.glb`. The editable Blender scene is [art/Alpine.blend](art/Alpine.blend). To regenerate both files from the procedural model definitions, run `blender -b -P art/model.py` from the repository root using Blender 4.3, or use Blender's Python package.

```sh
python3.11 -m venv .venv
.venv/bin/pip install bpy==4.3.0 'numpy<2'
.venv/bin/python art/model.py
.venv/bin/python art/rider.py
.venv/bin/python art/spindrift.py
.venv/bin/python art/clouds.py
```

The model script replaces the scene and export. It loads [art/scenery.py](art/scenery.py) to build the lodge, lift, trees, rocks, and course markers. Most scenery carries baked occlusion in the vertex colors and a surface ID in the first UV coordinate. Rocks use the original UVs from the simplified [boulder mesh](art/boulder.glb). The generator stores snow cover, height and ridge variation in the red, green and blue channels. Keep these attributes when editing the scenery. The bark, timber and stone maps in `src/surfaces/` ship with the build. The rider script builds both outfits and their equipment in `src/rider.glb`, baking occlusion into vertex colors. At runtime, `src/rider.js` bends the clothing around the hips, knees, and elbows and keeps the boots aligned with the bindings. The spindrift script separately rebuilds the snow clump and powder atlas in `src/aggregate.glb` and `src/spindrift.png`. Keep hand-edited variants in separate files. The [cloud generator](art/clouds.py) bakes the local density maps `src/clouds.bin` and `src/cirrus.bin`. The sky renderer projects the moving layers above a distant mountain panorama. The snow texture and evergreen atlas are generated raster assets. Snow, runner marks, contact shading, weather, suspension response, collisions, and ambient sound run locally. Third-party asset, font and Three.js notices ship in [licenses.txt](public/licenses.txt).
