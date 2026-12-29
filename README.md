# WILDLINE

Wildline is a **snow sports tech demo** that runs in your browser. It explores snow physics, rider animation and real-time lighting across five art styles.

**[Try the demo](https://michael-baker-us.github.io/wildline/)** · [Lite demo](https://michael-baker-us.github.io/wildline/?lite) · [Riding guide](docs/riding.md) · [Development](docs/development.md)

<img src="docs/runs/styles.jpg" width="760" alt="A skier in red carves beneath a gondola in Original, past a blue peak in Painterly, into a Pixel art sunset, beside a glowing cabin in Miniature and through sunlit peaks in Poly.">

The current build is free roam only. Explore on skis, a snowboard or a snowmobile. Tap a clip to start with the same rider, art style, weather and light.

[![Original. A skier links sweeping turns beneath the gondolas in light flurries.](docs/runs/original.gif)][original]
[![Painterly. A skier grabs a ski over a ridge and carves the other way on landing.](docs/runs/painterly.gif)][painterly]
[![Pixel art. A skier carves across sunset-lit ice and throws up powder in a hockey stop.](docs/runs/pixel.gif)][pixel]
[![Miniature. A snowboarder pivots 180 degrees by the cabins and rides away switch.](docs/runs/miniature.gif)][miniature]
[![Poly. A snowboarder lands a 360 with an Indy grab and carves into the next jump.](docs/runs/poly.gif)][poly]

## How to ride

Swipe to pick a mountain. Use **Style → Compare** to see two styles side by side, then tap **Drop in**. To switch mid-run, open **Pause → Ride → Art style**.

| Action | Touch | Keys |
| --- | --- | --- |
| Turn | Swipe sideways | A / D |
| Speed up | Swipe up | W |
| Brake | Swipe down | S |
| Jump | Hold still, then swipe up | Hold and release J |
| Spin or flip | Swipe in the air | A/D or W/S |
| Switch stance | Double-tap the snow | Z |

Tap the slope or press **X** to point downhill. Prefer a joystick? Choose **Pause → Controls**.

Tap weather, time or wind at the top of the screen while riding. Swipe the strip for more [live settings](docs/riding.md#live-settings), or use **1–9**.

## Run locally

Use Node.js 22.13 or newer.

```sh
npm ci
npm run dev
```

[Source layout](docs/development.md#source-layout) · [Testing](docs/development.md#verify) · [Rendering](docs/rendering.md) · [Artwork](art/style-prompts.md) · [Sound credits](docs/foley.md) · [Wildline Extras](https://github.com/michael-baker-us/wildline-extras)

[original]: https://michael-baker-us.github.io/wildline/?level=pass&rider=skier&style=original&lighting=golden&weather=flurry&camera=chase
[painterly]: https://michael-baker-us.github.io/wildline/?level=cloudbreak&rider=skier&style=painterly&lighting=day&weather=flurry&camera=chase
[pixel]: https://michael-baker-us.github.io/wildline/?level=cinder&rider=skier&style=pixel&lighting=sunset&weather=clear&camera=chase
[miniature]: https://michael-baker-us.github.io/wildline/?level=aurora&rider=snowboarder&style=miniature&lighting=sunset&weather=clear&camera=chase
[poly]: https://michael-baker-us.github.io/wildline/?level=park&rider=snowboarder&style=poly&lighting=golden&weather=clear&camera=chase
