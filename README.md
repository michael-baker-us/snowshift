# WILDLINE

*Ski under the northern lights, carve a sunset couloir or drop into powder above the clouds.*

[Explore Wildline](https://michael-baker-us.github.io/wildline/) · [Frostline Pass in Miniature](https://michael-baker-us.github.io/wildline/?level=pass&style=miniature) · [Aurora Vale at night](https://michael-baker-us.github.io/wildline/?level=aurora)

![Free roam on Frostline Pass](docs/wildline.jpg)

Wildline is a free-roam snow sandbox. Pick a mountain, choose a rider and explore. There are no timers, opponents, or scoring targets. Old event links open the same mountain in free roam.

**Swipe up or tap Drop in** to ride the mountain in the preview. Swipe sideways to change mountains, use the arrows or tap the mountain name for the full list. The Wildline logo, **Mountains** in Pause and browser Back return you to the mountain picker. Restart takes you straight back to the top.

**Rider**, **Weather**, **Time** and **Style** change what sideways swipes and the arrows select. Changes take effect immediately. Tap the active button again or the mountain name above the selection to return to browsing. You can drop in from any of these views. The camera and sound buttons are at the top right.

**Rider** lets you switch between **Skier**, **Snowboarder** and **Snowmobile**. Drag **Rotate** to inspect the equipment. Open **Gear** beside Drop in to change the color.

**Weather and time of day** · Swipe through six weather presets under **Weather**. Choose **Time** to swipe through seven starting times or use the slider. The live view uses the selected mountain, camera, rider and art style. It holds the sun in place while snow and clouds move.

**Gear** lets you try skis, a snowboard or a snowmobile and change the color on the 3D model. All five colors are available. Your selection applies to free roam without using credits or changing your career equipment. Glacier Run is snowmobile-only.

**Touch controls** default to **Swipes**. Choose **Swipes** or **Joystick** in **Pause → Controls**. The browser saves your choice across all six mountains.

- Flick sideways anywhere on the course and lift. A short flick trims your line. Swipe farther for a stronger turn, keep your thumb down to sustain it, or tap to end the turn early. You can also swipe back the other way without lifting.
- On downhill snow runs, lift to glide along your new line. Tap to point downhill again. Swipe up immediately to tuck or apply throttle. Hold still briefly, then swipe up to jump. Swipe down to brake. In the air, a fresh swipe spins or flips without changing power. On skis or a board, tap once in the air to change your landing stance.
- Look for polished blue ice on exposed trails. Start turning and braking earlier there. A firmly set edge has more bite than a flat base. Deep drifts and the groomed park stay free of these patches.
- The Glacier Run snowmobile cruises automatically. Swipe up for full power or down to brake. On Glacier Run, hold down after stopping to reverse.
- **Joystick** keeps continuous drag steering, including two-thumb steering and speed control. Adjust **Steering sensitivity** in either mode.

**Style** shows five views of your selected mountain. Hover to preview the full scene. Tap or click **Original**, **Painterly**, **Pixel art**, **Miniature** or **Poly** to select it. With a style focused, use the left and right arrow keys to switch. To change the look mid-run, open **Pause → Ride → Art style**. The run stays paused while the graphics load. Tap **Resume** to continue from the same spot. Your choice is saved on this device for all six courses. The Gear screen keeps its neutral lighting. A reduced-graphics recovery launch uses Original and preserves the saved preference.

Choose **Compare** to see two styles full screen. Drag the divider or use the arrow keys to reveal more of either side. The selected style stays on the left. Use the preview arrows to change the right side, then apply it or close without changing your selection.

For the reference view, open Frostline Pass on skis in portrait and hold forward for the first 20 m. Pixel art clusters the crust into blocks, Painterly follows the slope with brush marks, and Miniature builds a layer of soft, fibrous snow. Watch the tufts around the gate and behind the bindings. The skis flatten the pile in two grooves and lift it along the edges. Loose snow rolls back into steep cuts, and a second pass meets less resistance. Carving, braking and landing change the powder fan. Nearby gate cloth ripples in the slipstream and struck poles spring back.

**Camera** is independent of art style. Tap the camera icon or press **C** to switch between **Chase** (the default) and **Isometric**. The menu remembers your starting view and shows both sides of Compare from that angle. In a run, tap the camera button or press **C** to cycle views without changing your saved starting camera.

Try [Poly in Chase](https://michael-baker-us.github.io/wildline/?home=pass&style=poly&camera=chase) or [Miniature in Isometric](https://michael-baker-us.github.io/wildline/?home=pass&style=miniature&camera=isometric). Poly pairs folded fir branches and angular snow spray with a layered mountain skyline that changes color as the sun moves. The Isometric view follows the direction you’re moving through turns and keeps its angle when you spin. Adjust **Camera distance** in Ride settings for a wider view.

Use `?level=pass&style=painterly` to try a look without changing the saved preference. Other values are `original`, `pixel`, `miniature` and `poly`. Change `defaultStyle` in [src/shared/art.ts](src/shared/art.ts) to set the default for new players. See [scenery art and preview generation](art/style-prompts.md) for the texture sources and menu capture workflow.

**Photo mode** in Pause hides the controls for a screenshot. Choose **Look back** when paused to see your last turns from below. Tap either view to return.

Rally, boating and surfing live in [Wildline Extras](https://github.com/michael-baker-us/wildline-extras).

## Snow courses

Choose one of six courses on the mountain picker. The four open mountains have 430 m of rideable width. Take skis, a snowboard or a snowmobile and steer directly onto any trail. You can leave the marked snow at any time.

| Mountain | Starting conditions | Line to try |
| --- | --- | --- |
| [Frostline Pass](https://michael-baker-us.github.io/wildline/?level=pass) | Sunrise and flurries | Head left past the lift to explore the glades on Aspen Way. |
| [Aurora Vale](https://michael-baker-us.github.io/wildline/?level=aurora) | Clear moonlight and moving northern lights | Follow Lantern Way left, then turn left again for the long route past the village on Hearthside. |
| [Cinder Chute](https://michael-baker-us.github.io/wildline/?level=cinder) | Gusts and snow flurries at sunset | Follow the banked chute between the spires or take Hot Ash right to Inferno. |
| [Cloudbreak](https://michael-baker-us.github.io/wildline/?level=cloudbreak) | Midday sun above a moving cloud layer | Ride Cirrus for gentler powder or head far right to launch off the wind lips on Freefall. |
| [Summit Park](https://michael-baker-us.github.io/wildline/?level=park) | Groomed snow and floodlights | Link five jumps or take the side rail and box lines. |
| [Glacier Run](https://michael-baker-us.github.io/wildline/?level=glacier) | Mountain circuit with ice crossings | Ride a snowmobile through the bends and across the lake. |

**Planning a run** · On any of the four open mountains, tap **Trails** beside **Drop in**. Pick one of five named trails to enter Free Roam with an orange line and a direction arrow. Try [Hearthside in Aurora Vale](https://michael-baker-us.github.io/wildline/?level=aurora&mode=free&trail=1). You steer the entire way and can leave the line anywhere.

**Reading the mountain** · Tap the small map during a run to pause and see the current section. Choose a different trail to change the guidance, or tap the active trail again to clear it. The orange dot marks your position. Green circles mark easier trails, blue squares mark intermediate trails and black diamonds mark expert terrain. The thin lines are connecting traverses. The five runs meet about every 1.15 km in Free Roam.

**Ride settings** · Your rider, art style and weather follow you across mountains. Glacier Run uses a snowmobile for the circuit and restores your preferred rider when you leave. Each mountain keeps its own start time. Changes from Pause carry over too. Wind is independent for Aurora Vale, Cinder Chute and Cloudbreak. Frostline Pass, Summit Park and Glacier Run share a wind setting.

**Summit Park** has numbered takeoffs, covered spectator stands, floodlights and groomed landing zones. **Glacier Run** uses a dedicated snowmobile for the circuit through mountain passes and frozen lakes.

[Watch a full Summit Park run with sound](docs/park-line.mp4) · [Earlier park at sunrise and under the lights](docs/summit-park.mp4)

![Snowmobile at the top of Frostline Pass on WebGPU](docs/pass-launch.jpg)

[Compare all six weather settings](docs/weather.mp4) · [Watch a full day on the pass](docs/day-cycle.mp4) · [Alpenglow in portrait](docs/alpenglow.jpg) · [Watch the longer view downhill](docs/draw-distance.mp4) · [Under the lift](docs/pass-lift.jpg) · [Birches and spruces](docs/mixed-woods.jpg) · [Rendering research and measurements](docs/rendering.md)

Earlier builds · [Watch a branch brush](docs/wind-run.mp4) · [Watch a powder run](docs/powder-run.mp4) · [See the iPhone simulator](docs/iphone-simulator.jpg) · [First visual pass](docs/first-pass.jpg)

## Jumps and tricks

[Summit Park](https://michael-baker-us.github.io/wildline/?level=park) starts with a rolling drop-in. Swipe up immediately or hold forward to tuck. Aim between the blue lines. The lips launch you automatically. The numbered lines down the landing hill are metres from takeoff. After a big jump the HUD reports your horizontal distance in your selected units.

The 432 m course repeats downhill. On Split and Step Up, stay left of the divider for the high takeoff or steer right for the lower lip. The outside lanes have rails and boxes. Ease off before a ramp to shorten the flight. Speed and the takeoff angle determine whether you reach the landing, clear the steepest section or overshoot.

| Feature | Lip along course | Table | Landing hill |
| --- | ---: | ---: | ---: |
| Kicker | 30 m | 12 m | 46 m |
| Split | 105 m | 16 m | 42 m |
| Roller | 183 m | 17 m | 43 m |
| Step Up | 266 m | 20 m | 48 m |
| Big Air | 363 m | 23 m | 53 m |

These are horizontal coordinates. The odometer follows the rider in three dimensions. A straight, tucked snowboard run in still air now clears about 55 m in 3.0 s on the finale, up from 27 m in 2.05 s in the previous layout. The [park tests](test/park.test.ts) cover a second lap, charged jumps, crosswind and overshoots.

The [Aspen park crew interview](https://www.snowboarder.com/snowboarders/building-behemoth-behind-scenes-x-games-2015-course) informed the variation between takeoffs and the separate rail lines. [Terrain park jump research](https://d-nb.info/1150473444/34) helped guide the landing curves. The simulation measures impact perpendicular to the snow. The dimensions above are for the game.

The chase view draws on [SuperTuxKart’s speed and skid camera](https://github.com/supertuxkart/stk-code/blob/master/src/graphics/camera/camera_normal.cpp) and [Tux Racer JS’s slope and velocity tracking](https://github.com/ebbejan/tux-racer-js/blob/main/src/game/camera/camera.ts). The camera moves closer to the snow with speed, then looks down toward the landing as the rider rises. A close pass also produces a short burst of wind on the side of the obstacle. Reduced motion disables the added camera movement.

[Watch the same jump with three different inputs](docs/freeride.mp4) · [Watch the updated jump physics](docs/jump-physics.mp4)

In either touch mode, **hold still, then swipe up** on the slope to jump. Swipe as soon as **Charging** appears for a short hop. For more height, wait for **Jump ready**. Lift without swiping to cancel. On a keyboard, tap **J** to hop or hold it and release to jump higher. Riding off a lip uses your stored energy automatically.

In **Swipes**, lift after jumping and make a fresh swipe as you leave the snow. Flick sideways to spin, up to frontflip or down to backflip. Swipe again to combine a spin and a flip. Your approach speed setting carries through the jump.

For a **grab**, keep your thumb down at the end of a trick swipe or hold still in the air. On a keyboard, hold **Shift** or **J** in flight. A left spin on a snowboard reaches the heel edge for a **Melon**. A right spin or a straight jump reaches the toe edge for an **Indy**. Skiers reach behind one binding for a **Safety**. Hold contact to earn the name on landing. The rider lets go before touchdown.

**Choose your landing** on skis or a snowboard. Tap the slope once in the air or press **Z** to start a 180. During a spin the trick label shows the stance you're aiming for. If it reads **Right 360 → Regular**, tap or press **Z** early to trim it to **Right 180 → Switch**. Change your mind? Use the same control again while the hint is visible. If you've gone past 180, a long jump may still have room for a 540.

**Control the spin** by holding the direction to turn faster, then releasing to ease into the landing. To slow down and cut a half turn, steer the other way. In Swipes mode you can pull your thumb back without lifting it. Steer into the spin again to add rotation. A second push into a 360 aims for a 720 when there's room, or a 540 on a shorter flight.

With **Joystick** or the keyboard, hold a turn through takeoff or flick sideways just before or after the lip to spin. For a flip, push up or down as you leave the snow. If you're already holding forward for speed, ease off and push again. A diagonal input combines both moves when the jump is big enough.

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
| Recover from a wipeout | Tap when **Tap to rise** appears | Tap J when prompted |

You can also use Q / E to spin and F / B to flip.

Set the rotation at takeoff or in the first 0.4 seconds of flight. The first input window grows to 0.67 seconds on the longest jumps. On a big jump you can combine a spin and a flip by entering both directions early. The rider tucks to rotate faster and extends to meet the landing slope. Opening up too soon can leave you short of a full turn. A hard or sideways landing costs speed.

You can adjust the target more than once. The hint disappears when momentum and remaining airtime rule out the other stance. The rider still has to line up with the snow. A 180 or 540 changes your stance, while a 360 or 720 keeps the stance you started in. The snowmobile needs more airtime and must land facing forward.

On a short hop, a sideways swipe turns your feet across the slope and back for a shifty. Try a double on a bigger jump. Landing sideways can catch an edge and an unfinished flip can send you sliding.

## Ride

Choose **Snowmobile**, **Skier**, or **Snowboarder** and tap **Drop in**. To switch during a run, pause and change **Ride**. You keep your momentum and distance. The browser remembers your choice when local storage is available.

Flick to adjust your line or hold a turn to traverse the slope. Release to glide along the new line. Ease your thumb toward its starting point to relax the turn, then move past it to change edges. To face downhill again, tap the slope in either touch mode or press **X** on the keyboard. A new turn cancels the correction. You can keep steering over short ripples without starting a trick. Directional tricks work on deliberate jumps and longer flights. On Frostline Pass you can leave the trail and weave through the trees. On Summit Park the safety nets mark the boundary.

[Watch both riders switch on snow and after a 180](docs/switch.mp4). **Double-tap the slope** in either touch mode or press **Z** while riding to pivot on the snow. Repeat to ride forward again. The bases slide across the run and scrub a little speed while the camera follows your line. A single tap still points you downhill.

On a snowboard, the [new leading knee and shoulder](https://yangvincent.com/assets/images/snowboarding/SBINZ_Manual_2017.pdf#page=174) guide the turn. Look over the right shoulder with your right foot leading. On skis, the rider [staggers the feet and opens the hips](https://www.ussportscamps.com/tips/ski-tip-how-to-ski-switch), looking back over the shoulder on the side of the ski pulled back. Steering stays relative to the screen.

For a **slash**, steer sideways and hook down without lifting, or hold **Shift** as you turn. On the snowmobile this starts a drift. A deeper hook swings the tail farther out and scrubs more speed. Lift to glide on the new line. In Swipes, your previous tuck or throttle resumes. Start a separate downward stroke to brake.

[Watch the skier and snowboarder turn, land a trick and recover from a fall](docs/rider-motion.mp4). Change edges and the rider rises a little before settling into the next turn. A quick brake checks your speed. In the air, the shoulders lead a spin and the legs draw in to speed it up. Leave time to open up for the landing.

Glancing blows scrub speed. Hit a trunk, rock, lodge or safety net hard enough and you'll wipe out. On skis or a board the rider rolls onto a shoulder, slides, then plants a hand and pushes up. Tap the slope or press **J** when prompted to recover early, or wait for the rider to get up. You can steer again from a crouch before the legs fully straighten.

[Watch both riders start and stop](docs/push-off.mp4). At low speed the skier steps from ski to ski and plants the opposite pole. The snowboarder shifts weight between the bindings to lift the nose and tail in turn. Release the brake to start again. Swipe up immediately or hold **W** to push harder and settle into a tuck as speed builds.

The rider looks into the turn and bends ahead of a bump. Crossing a bank of powder slows one ski before the other. A snowboarder reaches out for balance in a skid, while the snowmobile rider lifts off the seat to absorb a rise. Brush a snow-covered spruce to see the near arm react and powder cling to that shoulder. Holding an edge or tucking reduces the effect of a gust.

[Compare the stops side by side](docs/braking.mp4). To pick a side, swipe mostly down and angle the stroke left or right. On a joystick pull down and across. On a keyboard press **Space** with **←** or **→**. Once the edges bite, the rider holds that side until you ease off.

- **Skis.** A light brake or a slow straight stop spreads the tails into a wedge (“pizza”). Brake firmly at speed or steer into the brake while moving to slide both skis across the slope. The legs turn beneath the shoulders and the downhill ski takes more weight. These poses draw on [REI’s wedge guide](https://www.rei.com/learn/expert-advice/how-to-ski.html) and [PSIA’s hockey stop](https://psia-c.org/education/alpine/alpine-resources/hockey-stops/).
- **Snowboard.** From the starting stance, brake left to sit back on the heels or right to flex the knees over the toe edge. The directions swap when riding switch. Brake straight down from a glide to favour the heels. The rider shifts the hips onto the working edge, following [REI’s heel and toe traverses](https://www.rei.com/learn/expert-advice/how-to-snowboard.html).

**Joystick with one thumb** — Drag anywhere on the slope. Steer sideways, slide up to apply throttle or tuck, and pull down to brake. A short pull feathers the brake. A longer pull brings you to a stop. Drag diagonally to combine steering and speed. The control follows long swipes so you can reverse direction without going back across the screen.

**Joystick with two thumbs** — Touch down first with your steering thumb. Put the other thumb down to carry over your current tuck or throttle. The control splits into horizontal steering and vertical speed. Slide the speed thumb down to brake. Lift either thumb to release its control. [Watch a two-thumb run](docs/handling.mp4).

Speed defaults to **mph** and distance to **feet and miles**. To use kilometres per hour and metres, choose **Pause → Controls → Units → Metric**. The game remembers your choice across mountains and visits.

Pause to adjust steering sensitivity, camera distance and wind. Lower sensitivity gives keyboard taps a gentler response while held keys still reach a full turn. Higher sensitivity brings the edges in sooner. On touch, sensitivity changes how far to swipe or drag for a full turn. The browser remembers the setting. Sound starts on drop-in. Tap the speaker or press **M** to mute. The game remembers this choice across visits. Listen for the edge scrape as the tail slides, the wind on a jump, and a second thump when your shoulder hits the snow.

[Compare the chase cameras](docs/speed-comparison.mp4) on the same run. The camera moves closer to the snow as you accelerate and eases back for jumps. Enable Reduce Motion on your device to keep the field of view steady.

On the snowmobile, try coasting to the lift, then accelerate and turn. The front skis cut two thin grooves. The rear track presses a wider tread between them and throws a plume of powder as you add power. Pull down to brake and watch the tail light reflect on the snow.

You can also change **Ride settings → Weather** at the start or while paused. Frostline Pass starts with flurries. Clear opens the sky, Snowfall adds larger flakes, Fog limits visibility, and Blizzard sends sheets of snow across the trail. Thunderstorm brings snow, lightning over the ridge and delayed thunder. Snowfall and visibility vary as you cross weather fronts and ride through hollows. Your selected weather stays in effect throughout the run. The system’s Reduce Motion preference disables lightning flashes. The [weather preview](docs/weather.mp4) includes one flash.

[Watch the isometric camera before and after](docs/isometric.mp4) on skis, a snowboard and a snowmobile. The camera moves closer at speed, looks into turns and opens up for landings. A [second snow map](src/snow/trackHistory.ts) preserves the grooves and banks behind you as they leave the detailed simulation. Fresh snow still fills them in.

Carve across the slope at golden hour and watch the sunlight catch the loose snow beside your tracks. High banks settle into the grooves. Fresh snowfall gradually fills them in, especially behind a ridge in a crosswind. Switch to **Clear** to keep the packed lines visible while nearby powder still moves. The settling and lighting were inspired by [wobble FX’s snow lab](https://github.com/dxu/wobble-fx/tree/main/snow).

Try a hard stop, then let the wind carry the cloud away. Powder rolls up from the loaded edge and folds back over the spray. Look for little dust trails behind the larger clumps. Inspired by the [wobble FX powder experiment](https://github.com/dxu/wobble-fx/blob/main/snow/docs/powder/flow.mjs), Wildline models up to twelve short-lived vortices and lights the moving puffs using the Blender powder atlas. The trails share the same 320 puffs on mobile or 480 on desktop.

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
| Shift | Slash or drift while turning, grab in the air on skis or a board |
| Z | Switch stance on skis or a snowboard |
| C | Switch between Chase and Isometric |
| P or Escape | Pause |
| R | Return to the launch |
| M | Toggle sound |

## Run locally

Use Node 22.13 or a newer compatible release. The game, tests and browser tools use strict TypeScript. Vite bundles the game for browsers, and Node runs the tests and scripts with type stripping. Keep local imports explicit, such as `./physics.ts`, and use `import type` for type-only imports. The Blender generators remain Python scripts.

```sh
npm ci
npm run dev -- --host 0.0.0.0
```

Open the network URL shown by Vite on an iPhone connected to the same Wi-Fi. An ordinary HTTP LAN URL exercises the WebGL 2 path. Use localhost on the development machine or an HTTPS deployment to test WebGPU with a supporting browser. Open `?level=pass&stats` to display the backend and frame rate. Try `?level=pass&webgl&stats` to force fallback or `?level=pass&lite&stats` to test the reduced graphics settings on desktop.

Phones start with smaller baked textures and no multisampling. Original has a 680,000-pixel ceiling and skips post-processing. Painterly, Miniature and Poly start at up to 520,000 pixels and hold that resolution at a steady 30 fps. High-density WebGPU phones can rise to 1.02 million pixels after sustained performance at 51 fps or higher. Lite and WebGL 2 launches stay within the startup budget. Pixel art uses a lower resolution with a 380-pixel cap on the long edge. WebGPU stays enabled where available. Mobile runs use a smaller shadow map. After a mobile tab reopens an interrupted level load within two minutes, the game tries WebGL 2 at up to 400,000 pixels if the browser retained tab storage. A second interruption offers Retry and Home. Use `?level=pass&webgl&lite` to request this recovery profile directly.

Run `python3 art/mobile.py` with Pillow installed after changing source textures. The smaller copies in `src/assets/mobile/` ship with the site so phones can request them directly without decoding the originals.

## Development builds

Both `npm run dev` and `npm run build` default to free roam. The [experience setting](src/game/experience.ts) keeps event links, timers, and progression screens out of the public game. The career and Snow Cup remain available for development with `npm run dev -- --mode competition`. Use `npm run build -- --mode competition` followed by `npm run smoke -- --competition` to test that version locally. Rebuild with `npm run build` to restore the free-roam preview.

## Source layout

[The entry point](src/entry.ts) loads the menu or the [snow simulation](src/snow/main.ts). The [course list](src/snow/levels.ts) defines the level IDs, names and display order. Event calendars, medals and the Snow Cup live in [career.ts](src/game/career.ts).

| Change | Start here |
| --- | --- |
| Game | [Home](src/game/home.ts) shows a cached image while [one mountain](src/game/liveMountain.ts) prepares in a same-origin frame. The menu hands control to that running scene. Fast swipes defer new scene creation, and opening Gear releases the mountain. Direct level links still have a manual start. [Gear](src/game/showroom.ts) prepares one compact mesh and a [WebGL 2 turntable](src/game/turntable.ts) on entry. It releases the GPU context on exit. [Career](src/game/career.ts) defines the schedule, scoring and profile format. Race progress and scoring flow through the [session](src/game/session.ts). |
| Conditions | The [home carousel](src/game/homeCarousel.ts) routes [swipes](src/game/carousel.ts) to the selected category. The [mountain preview](src/game/mountainPreview.ts) and [ride settings](src/snow/settings.ts) share [weather and time presets](src/snow/climate.ts). Opening the editor starts one compact [live preview](src/snow/forecastPreview.ts). Apply requests a single frame for the home screen and closes the renderer. |
| Handling | [Input bindings](src/game/rideInputs.ts) feed [gesture recognition](src/shared/swipes.ts) and [ride controls](src/snow/controls.ts). [PhysicsClock](src/shared/physicsClock.ts) advances turns and contact at 120 Hz. |
| Gear | [Rider selection](src/game/riders.ts) saves the preferred ride. [Model URLs](src/snow/models.ts) feed the game and the [turntable bake](scripts/garage.ts). |
| Snow simulation | [Physics](src/snow/physics.ts) advances the rider at 120 Hz. [Terrain](src/snow/terrain.ts) supplies height and powder depth. [Rider motion](src/snow/riderMotion.ts) samples the approach to a bump and the load under each foot to drive the [rig](src/snow/rider.ts). [Course](src/snow/course.ts) places obstacles. The [trail network](src/snow/trails.ts) drives the terrain, [signs](src/snow/scenery/wayfinding.ts) and [live map](src/snow/trailMap.ts). |
| Snow rendering | [World](src/snow/world.ts) connects the [camera](src/snow/chase.ts), [lighting](src/snow/atmosphere/lighting.ts), [render passes](src/snow/passes.ts), [scenery](src/snow/scenery/) and [particles](src/snow/particles/). The [local surface](src/snow/surface.ts) follows the rider across the face. [Distant tiles](src/snow/pisteGrid.ts) keep the same seams with fewer rows, and the [shadow pass](src/snow/scenery/shadowBatch.ts) draws only the instances inside the light volume. |
| Common code | [Shared modules](src/shared/) handle renderer setup, cloud textures, model lookup, math and DOM updates. |
| Models and textures | [Art scripts](art/) write runtime files into [src/assets](src/assets/). See the rebuild instructions below. |

## Maintaining a mountain

1. Keep the level ID consistent across [course types](src/snow/levels.ts), [career](src/game/career.ts), [climate](src/snow/climate.ts) and [trails](src/snow/trails.ts).
2. Check the course in Free Roam with both cameras. Use [the capture script](scripts/styles.ts) to update its wide, tall and tile images. Rebuild before running the browser tests.
3. Run the [snow benchmark](scripts/snowBench.ts) after changing terrain, weather, materials or draw distance. Run the garage bake check when models or poses change.

## Publish on GitHub Pages

The [workflow](.github/workflows/pages.yml) tests and builds on pushes to main or a manual run. Select **GitHub Actions** in the repository's **Settings → Pages → Build and deployment** before running it. The workflow publishes only `dist/`. Relative asset URLs allow the same build to work at a site root or at `/wildline/`. See [GitHub's Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

After deployment, run `npm run smoke -- --pages` to check the public site in fresh WebKit and Chromium sessions. This exercises the menu, live rider and weather preview, Gear, all six courses and a Miniature free-roam start.

## Verify

Run `npm run typecheck` for a standalone check of the game, tests and tools. The development server and `npm test` strip types for speed. The production build runs the full check before bundling, including during GitHub Pages deployment.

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
npm run bench -- --snow
npm run bench -- --load
npm run bench -- --menu
npm run bench -- --garage
npm run bench -- --carve --blizzard
npm run bench -- --park
```

The snow benchmark rides all six courses in mobile WebKit at 402 × 844 CSS pixels with 3× device scale. Each run accelerates, makes three turns and records the median and 95th-percentile frame interval after warmup. It also logs the render size, distance and, on WebGPU, the average draw calls and estimated triangles submitted per frame across all passes. Compare runs on the same hardware at the same render size.

Set `CHROME_CHANNEL=chrome` to use a locally installed Chrome instead of Playwright's downloaded Chromium. The benchmark prints frame intervals for short runs. The menu benchmark counts requests, world loads and long frames, then checks that a prepared scene starts in the click handler and reports the time through two animation frames. The load benchmark opens the start screen of every mountain at 440 × 956 CSS pixels and 3× density in mobile WebKit. It reports asset sizes, time through four animation frames and approximate WebGPU texture and buffer requests. These totals include temporary allocations and exclude driver and browser overhead. The menu benchmark switches mountains, opens the mountain list and Gear and selects two paint colors. It reports the longest frame gap, gaps above 50 ms, network requests and 3D preview loads during those interactions. The Gear benchmark measures from tab selection through the first model draw and a paint opportunity. It also times a color change and a return visit. These browser tests do not measure sustained iPhone performance.

## Rebuild mountain scenery

With NumPy and Pillow installed, run `.venv/bin/python art/ranges.py` for Original and `.venv/bin/python art/illustrated_ranges.py` for Painterly, Miniature and Pixel art. [Landscape selection](src/snow/landscape.ts) picks the art for each mountain. Poly builds its ridges from geometry at runtime. [The sky shader](src/snow/atmosphere/sky.ts) lights the terrain at runtime. [Sky effects](src/snow/atmosphere/ranges.ts) animate the aurora and valley clouds.

Run `npm run build`, then `npm run bake:styles -- aurora` to capture the mountain previews in all five styles and both camera views. Use `cinder` or `cloudbreak` for the other mountains. Run `npm run bake:styles -- vista` to capture rider-free trail views for the mountain carousel. Build again to include the new previews.

## Rider sound and art

See the [recording credits and asset guide](docs/foley.md) for the seven snow and engine clips, audio rebuild instructions, and open tools and gear models for new variants.

## Rebuild the models

After changing the Blender vehicle exports or the base rider in `art/rider.py`, run `npm run pack:kits` and then `npm run bake:garage` to regenerate the three checked-in meshes under `src/assets/garage/`. This uses the game's Three.js assemblies and rider poses, simplifies the triangles, bakes ambient occlusion and packs the geometry with meshoptimizer. The normal build uses the checked-in files. Run `npm run bake:garage -- --check` to compare a fresh bake with those files without writing changes.

The [Miniature rider](art/figurine.py) uses the shared rider script to build `src/assets/figurine.glb`. Run it again after changes to the shared shapes. The [Miniature clothing and rig](art/style-prompts.md#miniature-rider) are specific to this style. Changes confined to the figurine do not require a Gear bake.

The browser loads the checked-in `src/assets/alpine.glb`. The editable Blender scene is [art/Alpine.blend](art/Alpine.blend). To regenerate both files from the procedural model definitions, run `blender -b -P art/model.py` from the repository root using Blender 4.3, or use Blender's Python package.

```sh
python3.11 -m venv .venv
.venv/bin/pip install bpy==4.3.0 'numpy<2'
.venv/bin/python art/model.py
.venv/bin/python art/rider.py
.venv/bin/python art/figurine.py
npm run pack:kits
npm run bake:garage
.venv/bin/python art/park.py
.venv/bin/python art/spindrift.py
.venv/bin/python art/clouds.py
```

[The park generator](art/park.py) builds [Summit.blend](art/Summit.blend) and `src/assets/summit.glb`. Keep the Floodlight and Gallery mesh origins, vertex colours and UVs when editing. The shader reads the material ID and spectator animation phase from UV.x and the movement weight from UV.y. [The venue renderer](src/snow/scenery/venue.ts) uses the jump dimensions to place the flags, paint and tracks. The [floodlight shader](src/snow/scenery/stands.ts) uses the same tower locations as the mesh instances. Each pair lights the snow, rider and vehicle without extra shadow maps. To see the effect, select Summit Park and set Start time to Moonlight.

The model script replaces the scene and export. It loads [art/scenery.py](art/scenery.py) to build the lodge, lift, trees, rocks, and course markers. Most scenery carries baked occlusion in the vertex colors and a surface ID in the first UV coordinate. Rocks use the original UVs from the simplified [boulder mesh](art/boulder.glb). The generator stores snow cover, height and ridge variation in the red, green and blue channels. Keep these attributes when editing the scenery. The bark, timber and stone maps in `src/assets/surfaces/` ship with the build. The rider script builds both outfits and their equipment in `src/assets/rider.glb`, baking occlusion into vertex colors. At runtime, `src/snow/rider.ts` bends the clothing around the hips, knees, and elbows and keeps the boots aligned with the bindings. The spindrift script separately rebuilds the snow clump and powder atlas in `src/assets/aggregate.glb` and `src/assets/spindrift.png`. Keep hand-edited variants in separate files. The [cloud generator](art/clouds.py) bakes the local density maps `src/assets/clouds.bin` and `src/assets/cirrus.bin`. The sky renderer projects the moving layers above a distant mountain panorama. The snow texture and evergreen atlas are generated raster assets. Snow, runner marks, contact shading, weather, suspension response, collisions, and ambient sound run locally. Third-party asset, font and Three.js notices ship in [licenses.txt](public/licenses.txt).
