# WILDLINE

**[Play Wildline](https://michael-baker-us.github.io/wildline/)** · [Riding guide](docs/riding.md) · [Development](docs/development.md)

Explore five mountains on skis, a snowboard or a snowmobile. Ride anywhere, from open powder to the jumps at Summit Park.

![The same turn on Cinder Chute in Original, Painterly, Pixel art, Miniature and Poly, from left to right](docs/runs/styles.jpg)

Tap any clip to ride with the same settings.

[![Pixel art on Cinder Chute. A skier carves through powder and crosses sunlit ice at sunset.](docs/runs/cinder.gif)][cinder]
[![Painterly on Cloudbreak. A skier spins over a ridge above the clouds.](docs/runs/cloudbreak.gif)][cloudbreak]
[![Miniature on Aurora Vale. A snowboarder weaves between snow-covered cabins in the evening sun.](docs/runs/aurora.gif)][aurora]
[![Original on Frostline Pass. A skier cuts twin tracks through the trees in golden light.](docs/runs/pass.gif)][pass]
[![Poly at Summit Park. A snowboarder lands a 360 with a grab and carves toward the next jump.](docs/runs/park.gif)][park]

## How to ride

Swipe to pick a mountain. Preview your rider, weather, time and art style, then tap **Drop in**.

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

[cinder]: https://michael-baker-us.github.io/wildline/?level=cinder&rider=skier&style=pixel&lighting=sunset&weather=clear&camera=chase
[cloudbreak]: https://michael-baker-us.github.io/wildline/?level=cloudbreak&rider=skier&style=painterly&lighting=day&weather=clear&camera=chase
[aurora]: https://michael-baker-us.github.io/wildline/?level=aurora&rider=snowboarder&style=miniature&lighting=sunset&weather=clear&camera=chase
[pass]: https://michael-baker-us.github.io/wildline/?level=pass&rider=skier&style=original&lighting=golden&weather=clear&camera=chase
[park]: https://michael-baker-us.github.io/wildline/?level=park&rider=snowboarder&style=poly&lighting=day&weather=clear&camera=chase
