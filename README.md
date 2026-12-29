# WILDLINE

**[Play Wildline](https://michael-baker-us.github.io/wildline/)** · [Riding guide](docs/riding.md) · [Development](docs/development.md)

Explore five mountains on skis, a snowboard or a snowmobile. Ride anywhere, from open powder to the jumps at Summit Park.

[![A skier throws a fan of powder across the slope at sunset in Painterly mode](docs/runs/cinder.gif)][cinder]

**[Painterly · Cinder Chute][cinder]** — Tap any clip to ride.

| [Original][pass]<br>Frostline Pass | [Miniature][cloudbreak]<br>Cloudbreak |
| :---: | :---: |
| [![Skis cut twin tracks beneath the gondola](docs/runs/pass.gif)][pass] | [![A snowboard pushes up soft snow above the clouds](docs/runs/cloudbreak.gif)][cloudbreak] |
| **[Pixel art][aurora]<br>Aurora Vale** | **[Poly][park]<br>Summit Park** |
| [![A snowmobile drifts under the northern lights](docs/runs/aurora.gif)][aurora] | [![A snowboarder spins and grabs the board over a jump](docs/runs/park.gif)][park] |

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
