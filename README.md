# WILDLINE

**[Play Wildline](https://michael-baker-us.github.io/wildline/)** · [Riding guide](docs/riding.md) · [Development](docs/development.md)

Free roam on skis, a snowboard or a snowmobile. Switch between five art styles on any mountain.

<img src="docs/runs/styles.jpg" width="760" alt="A skier in red carves beneath a gondola in Original, past a blue peak in Painterly, into a Pixel art sunset, beside a glowing cabin in Miniature and through sunlit peaks in Poly.">

Tap a clip to try that style with the same rider, weather and light.

[![Original. A skier cuts twin tracks through sunlit trees in light flurries.](docs/runs/original.gif)][original]
[![Painterly. A skier grabs a ski over a ridge and glides into a wide turn.](docs/runs/painterly.gif)][painterly]
[![Pixel art. A skier carves through powder and crosses ice that reflects the sunset.](docs/runs/pixel.gif)][pixel]
[![Miniature. A snowboarder glides past snow-covered cabins in the evening sun.](docs/runs/miniature.gif)][miniature]
[![Poly. A snowboarder lands a 360 with a grab and carves into the next jump.](docs/runs/poly.gif)][poly]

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
