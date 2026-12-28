# Downhill · Frostline Pass & Summit Park

Choose a course before you drop in. **Frostline Pass** winds through alpine trees, gates, lodges and lifts. **Summit Park** is a competition-style jump line with painted lips, floodlights and groomed landing zones. Both are endless sandboxes for snowmobiles, skis and snowboards.

[Watch a run through Summit Park](docs/summit-park.mp4)

![Snowmobile at the top of Frostline Pass on WebGPU](docs/pass-launch.jpg)

[Compare all six weather settings](docs/weather.mp4) · [Watch a full day on the pass](docs/day-cycle.mp4) · [Alpenglow in portrait](docs/alpenglow.jpg) · [Watch the longer view downhill](docs/draw-distance.mp4) · [Under the lift](docs/pass-lift.jpg) · [Birches and spruces](docs/mixed-woods.jpg) · [Rendering research and measurements](docs/rendering.md)

Earlier builds · [Watch a branch brush](docs/wind-run.mp4) · [Watch a powder run](docs/powder-run.mp4) · [See the iPhone simulator](docs/iphone-simulator.jpg) · [First visual pass](docs/first-pass.jpg)

## Jumps and tricks

In Summit Park, aim between the blue lines and hold forward to build speed. The ramps launch you automatically. Each 288 m stretch has an opening tabletop, a ramp with a lower right side, two quick jumps and a big-air finale. Use the outside lanes to bypass a jump. Restart to choose a different course, or add `?level=park` to the game URL to open Summit Park directly.

Jump and trick controls work on both courses. On a phone, tap **Jump** to hop or swipe from the button to jump straight into a trick. Once airborne, the button changes to **Flip**. Tap it for a backflip or swipe it to choose a trick. You can keep steering with your other thumb.

| Move | Swipe from Jump or Flip | Keyboard |
| --- | --- | --- |
| Jump | Tap on the ground | J |
| Left or right 360 | Left or right | Q or E |
| Frontflip | Up | F |
| Backflip | Down | B |

Start another trick as the first one finishes to chain rotations. A clean landing keeps your speed. Touching down mid-rotation costs momentum.

## Ride

Choose **Snowmobile**, **Skier**, or **Snowboarder** and tap **Drop in**. To switch during a run, pause and change **Ride**. You keep your momentum and distance. The browser remembers your choice when local storage is available.

The [skier](docs/skier.jpg) cuts two narrow tracks, changes direction quickly, and brakes by pushing the ski tails apart. The [snowboarder](docs/snowboarder.jpg) leans into longer turns, presses one track, and swings the board across the slope to brake on the heel edge.

**One thumb** — Drag anywhere on the slope. Steer sideways, slide up to apply throttle or tuck, and pull down to brake. A short pull feathers the brake. A longer pull brings you to a stop. Drag diagonally to combine steering and speed. The control follows long swipes so you can reverse direction without going back across the screen.

**Two thumbs** — Touch down first with your steering thumb, then slide the other thumb up or down for speed. Lift either thumb to release its control. [Watch a two-thumb run](docs/handling.mp4).

Pause to adjust steering sensitivity, camera distance, wind, and units. The browser remembers steering sensitivity. Sound starts off.

On the snowmobile, try coasting to the lift, then accelerate and turn. The front skis cut two thin grooves. The rear track presses a wider tread between them and throws a plume of powder as you add power. Pull down to brake and watch the tail light reflect on the snow.

Choose **Ride settings → Weather** at the launch or while paused. Flurries is the default. Clear opens the sky, Snowfall adds larger flakes, Fog limits visibility, and Blizzard sends sheets of snow across the trail. Thunderstorm brings snow, lightning over the ridge and delayed thunder. Tap the speaker for audio. The system’s Reduce Motion preference disables lightning flashes. The [weather preview](docs/weather.mp4) includes one flash.

Under **Ride settings → Wind**, choose Calm, Light breeze, Variable (the default), Strong gusts, Steady left, or Steady right. Variable brings stronger gusts in Blizzard and Thunderstorm. Other wind choices override those gusts. Left and right describe where the wind blows as you face downhill. You can change it while paused. The browser remembers both weather and wind when local storage is available.

In **Ride settings**, choose **Start time** to jump to Dawn, Golden hour, Daylight, Sunset, Alpenglow, Moonlight, or Midnight. The clock beside the pass name advances even before you drop in. Restarting returns to the selected time.

**Time speed** defaults to one day in 10 minutes. Slide all the way right for a 30-second day or all the way left to freeze the current light. Real time advances one game second per second. Opening settings holds the clock. Your browser saves the start time and speed when storage is available.

**Cloud speed** independently adjusts drift from 0× to 3×. Set it to 0× to watch the sun move through stationary clouds while the flags and snow keep moving. Calm stops the drift at any speed.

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
npm run bench -- --carve --blizzard
npm run bench -- --park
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
