# <img src="public/snowshift.svg" width="34" alt=""> Snowshift

**One run. Five art styles.** Snowshift is a browser tech demo that lets you change how the mountain looks while you ride. Tap the **style dial** or press **3** mid-turn to switch styles without losing your line.

**[Try the demo](https://michael-baker-us.github.io/snowshift/)** · [Lite demo](https://michael-baker-us.github.io/snowshift/?lite) · [Riding guide](docs/riding.md) · [Development](docs/development.md)

<img src="docs/runs/styles.jpg" width="760" alt="A skier in red carves beneath a gondola in Original, past a blue peak in Painterly, into a Pixel art sunset, beside a glowing cabin in Miniature and through sunlit peaks in Poly.">

Free roam on skis, a snowboard or a snowmobile, or race [Prism Plunge](https://michael-baker-us.github.io/snowshift/?home=prism) and [Hollow Crown](https://michael-baker-us.github.io/snowshift/?home=crown). Tap a clip to start with the same rider, art style, weather and light.

[![Original. A skier links sweeping turns beneath the gondolas in light flurries.](docs/runs/original.gif)][original]
[![Painterly. A skier grabs a ski over a ridge and carves the other way on landing.](docs/runs/painterly.gif)][painterly]
[![Pixel art. A skier carves across sunset-lit ice and throws up powder in a hockey stop.](docs/runs/pixel.gif)][pixel]
[![Miniature. A snowboarder pivots 180 degrees by the cabins and rides away switch.](docs/runs/miniature.gif)][miniature]
[![Poly. A snowboarder lands a 360 with an Indy grab and carves into the next jump.](docs/runs/poly.gif)][poly]

## How to ride

Swipe to pick a mountain. Use **Style → Compare** to see two styles side by side, then tap **Drop in**.

| Action | Touch | Keys |
| --- | --- | --- |
| Turn | Swipe sideways | A / D |
| Speed up | Swipe up | W |
| Brake | Swipe down | S |
| Jump | Hold still, then swipe up | Hold and release J |
| Spin or flip | Swipe and hold in the air | Hold A/D or W/S |
| Switch stance | Double-tap the snow | Z |

Tap the slope or press **X** to point downhill. Prefer a joystick? Choose **Pause → Controls**.

Tap the **equipment** icon or press **4** to switch between skis, snowboard and snowmobile mid-run. You can also cycle the camera (**C**), weather (**1**), time of day (**2**) and art style (**3**).

## ♦♦ Prism Plunge

Choose **Prism Plunge → Race** for a 1.24-mile alpine time trial. The clock starts at the first arch. Follow blue or red flags around six ravines, or carry speed between the yellow double diamonds to jump them. Green poles mark two lower trails that cross beneath the jumps. You can leave the marked runs anywhere.

Your best time and splits are saved on this device for each rider. Change riders during a race to set a mixed time.

## ♦♦ Hollow Crown

Start on the left to cross Crown Gate, stay in the middle to ride under it, or drop right into the ice gully. To link all four jumps, follow the double gold flags down the middle, cut right after landing, then bank left under the ice bridge. For the longer route, take the right exit at the X. Stay high on the left, cross the last bridge and carve right around the spire to pass beneath the same bridge. Only the start and finish count.

## Run locally

Use Node.js 22.13 or newer.

```sh
npm ci
npm run dev
```

[Source layout](docs/development.md#source-layout) · [Testing](docs/development.md#verify) · [Rendering](docs/rendering.md) · [Artwork](art/style-prompts.md) · [Sound credits](docs/foley.md) · [Wildline Extras](https://github.com/michael-baker-us/wildline-extras)

[original]: https://michael-baker-us.github.io/snowshift/?level=pass&rider=skier&style=original&lighting=golden&weather=flurry&camera=chase
[painterly]: https://michael-baker-us.github.io/snowshift/?level=cloudbreak&rider=skier&style=painterly&lighting=day&weather=flurry&camera=chase
[pixel]: https://michael-baker-us.github.io/snowshift/?level=cinder&rider=skier&style=pixel&lighting=sunset&weather=clear&camera=chase
[miniature]: https://michael-baker-us.github.io/snowshift/?level=aurora&rider=snowboarder&style=miniature&lighting=sunset&weather=clear&camera=chase
[poly]: https://michael-baker-us.github.io/snowshift/?level=park&rider=snowboarder&style=poly&lighting=golden&weather=clear&camera=chase
