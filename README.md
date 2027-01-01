# <img src="public/snowshift.svg" width="34" alt=""> Snowshift

**One run. Five art styles.** Snowshift is a Three.js browser tech demo that lets you change how the mountain looks while you ride. Tap the **style dial** or press **3** mid-turn to switch styles without losing your line.

**[Try the demo](https://michael-baker-us.github.io/snowshift/)** · [Lite demo](https://michael-baker-us.github.io/snowshift/?lite) · [Riding guide](docs/riding.md) · [Development](docs/development.md)

<img src="docs/runs/styles.jpg" width="760" alt="A red-jacketed skier beneath a gondola in Original, beside a glowing cabin in Miniature, below a blue peak in Painterly, among sunlit peaks in Poly and carving at sunset in Pixel.">

Free roam on skis, a snowboard or a snowmobile, or race [Prism Plunge](https://michael-baker-us.github.io/snowshift/?home=prism) and [Hollow Crown](https://michael-baker-us.github.io/snowshift/?home=crown). Tap a clip to start with the same rider, art style, weather and light.

[![Original. A skier links sweeping turns beneath the gondolas in light flurries.](docs/runs/original.gif)][original]
[![Miniature. A snowboarder pivots 180 degrees by the cabins and rides away switch.](docs/runs/miniature.gif)][miniature]
[![Painterly. A skier grabs a ski over a ridge and carves the other way on landing.](docs/runs/painterly.gif)][painterly]
[![Poly. A snowboarder lands a 360 with an Indy grab and carves into the next jump.](docs/runs/poly.gif)][poly]
[![Pixel. A skier carves across sunset-lit ice and throws up powder in a hockey stop.](docs/runs/pixel.gif)][pixel]

## Take a run

Swipe to choose a mountain. Try **Style → Compare**, then **Drop in**. Swipe sideways to steer, up to accelerate or down to brake. On a keyboard, use **A/D**, **W** and **S**. Change camera (**C**), weather (**1**), light (**2**), style (**3**) or equipment (**4**) mid-run.

See [controls and tricks](docs/riding.md#controls) or [take a time trial](docs/riding.md#time-trials).

## Run locally

Use Node.js 22.13 or newer and npm. The models, textures and sounds are included.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. For a production build, run `npm run build` and serve `dist/` with `npm run preview`.

[Contributing](CONTRIBUTING.md) · [Testing](docs/development.md#verify) · [Rendering](docs/rendering.md) · [Artwork](art/style-prompts.md) · [Sound](docs/foley.md) · [Releases](docs/releasing.md) · [Changelog](CHANGELOG.md)

[Security and privacy](SECURITY.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Wildline Extras](https://github.com/michael-baker-us/wildline-extras)

[original]: https://michael-baker-us.github.io/snowshift/?level=pass&rider=skier&style=original&lighting=golden&weather=flurry&camera=chase
[miniature]: https://michael-baker-us.github.io/snowshift/?level=aurora&rider=snowboarder&style=miniature&lighting=sunset&weather=clear&camera=chase
[painterly]: https://michael-baker-us.github.io/snowshift/?level=cloudbreak&rider=skier&style=painterly&lighting=day&weather=flurry&camera=chase
[poly]: https://michael-baker-us.github.io/snowshift/?level=park&rider=snowboarder&style=poly&lighting=golden&weather=clear&camera=chase
[pixel]: https://michael-baker-us.github.io/snowshift/?level=cinder&rider=skier&style=pixel&lighting=sunset&weather=clear&camera=chase
