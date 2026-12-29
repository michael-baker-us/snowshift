# Riding Wildline

[Play](https://michael-baker-us.github.io/wildline/) · [Mountains](#mountains) · [Controls](#controls) · [Jumps and tricks](#jumps-and-tricks) · [Weather](#weather-and-light)

Swipe sideways to browse mountains or tap the mountain name to see all five. Choose a category under **Drop in** to preview a different rider, forecast, time or art style. Tap the category again to browse mountains. Swipe up or tap **Drop in** to start.

- **Gear** lets you rotate a model and change its color.
- **Style → Compare** shows two views of the same mountain. Drag the divider to compare them.
- **Pause → Ride** lets you change rider or art style mid-run. Resume from the same spot.
- **Pause → Mountains** takes you back to the picker. Restart returns to the top of the current run.

## Mountains

Every mountain supports skis, a snowboard and a snowmobile. Your rider, style and weather follow you between mountains. Each mountain remembers its own start time.

| Mountain | Starting conditions | Line to try |
| --- | --- | --- |
| [Frostline Pass](https://michael-baker-us.github.io/wildline/?level=pass) | Sunrise and flurries | Head left past the lift to explore the glades on Aspen Way. |
| [Aurora Vale](https://michael-baker-us.github.io/wildline/?level=aurora) | Clear moonlight and moving northern lights | Follow Lantern Way left, then turn left again for the long route past the village on Hearthside. |
| [Cinder Chute](https://michael-baker-us.github.io/wildline/?level=cinder) | Gusts and snow flurries at sunset | Follow the banked chute between the spires or take Hot Ash right to Inferno. |
| [Cloudbreak](https://michael-baker-us.github.io/wildline/?level=cloudbreak) | Midday sun above a moving cloud layer | Ride Cirrus for gentler powder or head far right to launch off the wind lips on Freefall. |
| [Summit Park](https://michael-baker-us.github.io/wildline/?level=park) | Groomed snow and floodlights | Link five jumps or take the side rail and box lines. |

On the four open mountains, choose **Trails** before dropping in. Follow the orange line or leave it anywhere. Tap the map during a run to pause and pick another route. Tap the active route to clear it. Try [Hearthside in Aurora Vale](https://michael-baker-us.github.io/wildline/?level=aurora&trail=1).

Green circles, blue squares and black diamonds mark easier, intermediate and expert trails. Thin lines connect them. The runs meet about every 1.15 km.

## Controls

| Desktop | Action |
| --- | --- |
| Enter or Space | Start |
| Hold W or ↑ | Accelerate the snowmobile or tuck on skis or a snowboard |
| A and D, left and right arrows, or pointer drag | Steer |
| Space, S, or down arrow | Brake |
| Shift | Slash or drift while turning, grab in the air on skis or a board |
| Z | Switch stance on skis or a snowboard |
| C | Switch between Chase and Isometric |
| P or Escape | Pause |
| R | Return to the launch |
| M | Toggle sound |

**Swipes** are the default. Flick sideways to adjust your line, hold to turn, then lift to glide. Tap the slope or press **X** to point downhill. Swipe up immediately to tuck or accelerate, down to brake. For a slash or drift, swipe sideways and hook down without lifting.

Under **Pause → Controls**, change steering sensitivity, switch to metric units or select **Joystick**. Drag diagonally with one thumb to steer and adjust speed. For separate controls, put your steering thumb down first, then slide a second thumb up or down for speed.

### Snow and braking

A gentle stop spreads the ski tails into a wedge. Brake harder at speed and steer to slide both skis sideways. On a snowboard, angle a downward swipe left to brake on your heels or right to use your toes. These directions reverse when you ride switch.

Start braking earlier on polished blue ice. In deep snow, a turn pushes powder off the loaded edge. On a snowmobile, look for two ski grooves and a tread between them. Brush a spruce to shake snow onto the rider. A hard hit can knock you down.

[Starting and stopping](push-off.mp4) · [Braking side by side](braking.mp4) · [Riding switch](switch.mp4) · [Falls and recovery](rider-motion.mp4)

## Jumps and tricks

[Summit Park](https://michael-baker-us.github.io/wildline/?level=park) repeats every 432 m. Tuck between the blue lines to carry speed. The lips launch you automatically. On Split and Step Up, take the left lip for more height or the right lip for a shorter flight. Rails and boxes run along the sides.

| Move | iPhone | Keyboard |
| --- | --- | --- |
| Switch stance on snow | Double-tap the slope | Z |
| Jump | Hold still, then swipe up | Hold and release J |
| Spin left or right | Steer left or right | ← / → or A / D |
| Frontflip | Push up | ↑ or W |
| Backflip | Pull down | ↓ or S |
| Start a 180 or change landing stance | Tap once in the air | Z in the air |
| Cut a half turn | Pull back against the spin | Press the opposite direction |
| Try a 720 or double flip | Repeat the first swipe | Tap the same direction twice |
| Open up to slow rotation | In Joystick mode, pull down late unless repeating a backflip | Space |
| Grab on skis or a snowboard | Hold in the air or hold the end of a trick swipe | Hold Shift or J in the air |
| Recover from a wipeout | Tap the slope after the initial fall | Press J after the initial fall |

For a short hop, hold still for about a quarter of a second before swiping up. Hold for just over half a second to load a full jump. After takeoff, lift your thumb and swipe again to start a trick. On a keyboard, **Q / E** spin and **F / B** flip.

Start turning as you leave the lip. Hold to spin faster, release to ease off or steer against the spin to slow down. A half turn changes stance. Tap early during a 360 to aim for a 180, then tap again to ask for the full turn. Your speed and remaining airtime determine how much rotation you can finish. A sideways landing can catch an edge.

[Summit Park with sound](park-line.mp4) · [Three approaches to one jump](freeride.mp4) · [Jump physics](jump-physics.mp4)

<details>
<summary>Summit Park dimensions</summary>

| Feature | Lip along course | Table | Landing hill |
| --- | ---: | ---: | ---: |
| Kicker | 30 m | 12 m | 46 m |
| Split | 105 m | 16 m | 42 m |
| Roller | 183 m | 17 m | 43 m |
| Step Up | 266 m | 20 m | 48 m |
| Big Air | 363 m | 23 m | 53 m |

The lip positions measure horizontal distance down the course. The odometer includes vertical and sideways travel. See the [park tests](../test/park.test.ts) for takeoffs, landings and rail behavior.

The [Aspen park crew interview](https://www.snowboarder.com/snowboarders/building-behemoth-behind-scenes-x-games-2015-course) informed the variation between takeoffs and the separate rail lines. [Terrain park jump research](https://d-nb.info/1150473444/34) helped guide the landing curves. The simulation measures impact perpendicular to the snow. The dimensions above are for the game.

</details>

## Weather and light

Use **Pause → Ride** to change the forecast and wind. Set Clear to keep your tracks visible or Snowfall to watch fresh snow fill them. Fog shortens the view, Blizzard blows sheets of snow across the trail and Thunderstorm adds lightning and delayed thunder. Reduce Motion disables lightning flashes.

- **Time speed** ranges from a frozen sky to a 30-second day. The default day takes ten minutes. Restart returns to your chosen time.
- **Cloud speed** sets drift independently from 0× to 3×. Calm wind stops drift.
- **Wind** can vary, gust or blow steadily left or right. Watch the flags and the spray behind each turn.

[Weather comparison, including a lightning flash](weather.mp4) · [Day and night](day-cycle.mp4) · [Wind and tree contact](wind-run.mp4)

## Camera

Tap the camera icon or press **C** to switch between Chase and Isometric. Under Pause, **Photo mode** hides the controls and **Look back** shows the tracks you left behind. Tap to return.

[Isometric views](isometric.mp4) · [Chase camera](speed-comparison.mp4) · [Draw distance](draw-distance.mp4)

## Movement references

The chase view draws on [SuperTuxKart’s speed and skid camera](https://github.com/supertuxkart/stk-code/blob/master/src/graphics/camera/camera_normal.cpp) and [Tux Racer JS’s slope and velocity tracking](https://github.com/ebbejan/tux-racer-js/blob/main/src/game/camera/camera.ts). The camera moves closer to the snow with speed, then looks down toward the landing as the rider rises. A close pass also produces a short burst of wind on the side of the obstacle. Reduced motion disables the added camera movement.

On a snowboard, the [new leading knee and shoulder](https://yangvincent.com/assets/images/snowboarding/SBINZ_Manual_2017.pdf#page=174) guide the turn. Look over the right shoulder with your right foot leading. On skis, the rider [staggers the feet and opens the hips](https://www.ussportscamps.com/tips/ski-tip-how-to-ski-switch), looking back over the shoulder on the side of the ski pulled back. Steering stays relative to the screen.

Try a hard stop, then let the wind carry the cloud away. Powder rolls up from the loaded edge and folds back over the spray. Look for little dust trails behind the larger clumps. Inspired by the [wobble FX powder experiment](https://github.com/dxu/wobble-fx/blob/main/snow/docs/powder/flow.mjs), Wildline models up to twelve short-lived vortices and lights the moving puffs using the Blender powder atlas. The trails share the same 320 puffs on mobile or 480 on desktop.
