# WILDLINE

**[Play Wildline](https://michael-baker-us.github.io/wildline/)** · [Riding guide](docs/riding.md) · [Development](docs/development.md)

Explore five mountains on skis, a snowboard or a snowmobile. Ride anywhere, from open powder to the jumps at Summit Park.

![The same sunset turn on Cinder Chute in Original, Painterly, Pixel art, Miniature and Poly, from left to right](docs/runs/styles.jpg)

**[Painterly · Cinder Chute][cinder]** — Tap any clip to ride.

[![A skier links deep turns and sprays powder in the sunset light](docs/runs/cinder.gif)][cinder]

| [Original][pass]<br>Frostline Pass | [Miniature][cloudbreak]<br>Cloudbreak |
| :---: | :---: |
| [![A skier cuts twin tracks through the trees](docs/runs/pass.gif)][pass] | [![A snowboarder changes edges and throws powder past a spruce](docs/runs/cloudbreak.gif)][cloudbreak] |
| **[Pixel art][aurora]<br>Aurora Vale** | **[Poly][park]<br>Summit Park** |
| [![A snowmobile weaves between trees under the northern lights](docs/runs/aurora.gif)][aurora] | [![A snowboarder lands a 360 with a grab and carves toward the next jump](docs/runs/park.gif)][park] |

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

[cinder]: https://michael-baker-us.github.io/wildline/?level=cinder&rider=skier&style=painterly&lighting=sunset&weather=flurry&camera=chase
[pass]: https://michael-baker-us.github.io/wildline/?level=pass&rider=skier&style=original&lighting=golden&weather=clear&camera=chase
[cloudbreak]: https://michael-baker-us.github.io/wildline/?level=cloudbreak&rider=snowboarder&style=miniature&lighting=day&weather=clear&camera=chase
[aurora]: https://michael-baker-us.github.io/wildline/?level=aurora&rider=snowmobile&style=pixel&lighting=night&weather=clear&camera=chase
[park]: https://michael-baker-us.github.io/wildline/?level=park&rider=snowboarder&style=poly&lighting=golden&weather=clear&camera=chase
