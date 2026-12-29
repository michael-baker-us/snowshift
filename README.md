# WILDLINE

*Ski under the northern lights, carve a sunset couloir or drop into powder above the clouds.*

[Play Wildline](https://michael-baker-us.github.io/wildline/) · [Snow Cup](https://michael-baker-us.github.io/wildline/?tab=cup) · [Start Miniature Slalom](https://michael-baker-us.github.io/wildline/?level=pass&event=slalom&style=miniature) · [Extras](https://michael-baker-us.github.io/wildline/?home=extras)

![Wildline home screen with Frostline Pass selected](docs/wildline.jpg)

Start on **Frostline Pass** with skis, swipe to **Summit Park** for freestyle or race a snowmobile on **Glacier Run**. The **Ride** screen shows the starting time and weather for each mountain. Choose a mode, then swipe or use the arrows to change course. Tap the counter for the mountain list. The orange button starts the featured run. Tap the Wildline logo in a run to return.

| Ride mode | Snow |
| --- | --- |
| [All](https://michael-baker-us.github.io/wildline/) | Pick a mountain. The featured event follows your ride. |
| [Races](https://michael-baker-us.github.io/wildline/?mode=races) | Take on three snowmobiles in the 5.4 km Glacier Grand Prix. |
| [Downhill Rush](https://michael-baker-us.github.io/wildline/?mode=downhill) | Race the clock on Frostline Pass, Aurora Vale, Cinder Chute or Cloudbreak. |
| [Escape](https://michael-baker-us.github.io/wildline/?mode=escape) | Stay ahead of the avalanche and reach the green flares. |
| [Free Roam](https://michael-baker-us.github.io/wildline/?mode=free) | Explore all six snow courses at your own pace. |
| [Survival](https://michael-baker-us.github.io/wildline/?mode=survival) | Chase checkpoints with shrinking time bonuses. One crash or a missed deadline ends your run. |

**Extras** opens a folder with seven more courses. Surf [Reef Break](https://michael-baker-us.github.io/wildline/?home=surf), take a boat to North Sound, Tsunami or Breaker Strait, or drive Copper Ridge, Timberline or Granite Plunge. Choosing a course switches Events, Garage and records to Extras. Tap **← Snow** to return. Existing links open the right collection automatically. Both collections share XP, credits, team colors and control preferences.

**Touch controls** default to **Swipes**. Pick **Swipes** or **Joystick** on the event briefing or in Pause. The browser saves your choice across all thirteen courses. In Free Roam, use Pause or the course settings.

- Flick sideways anywhere on the course and lift. A short flick trims your line. Swipe farther for a stronger turn, keep your thumb down to sustain it, or tap to end the turn early. You can also swipe back the other way without lifting.
- On downhill snow runs, lift to glide along your new line. Tap to point downhill again. Swipe up once to tuck or apply throttle. Swipe down to brake. In the air, a fresh swipe spins or flips without changing power.
- Cars and the Glacier Run snowmobile cruise automatically. Swipe up for full power or down to brake. On Glacier Run, hold down after stopping to reverse.
- On a surfboard, swipe left to climb the face and right to drop back down. Swipe up to pump or down to stall.
- In a boat, each vertical swipe moves the throttle one step. It stops at neutral before changing direction. The slider still gives fine control.
- **Joystick** keeps continuous drag steering, the rally steering pad and the two-thumb controls for snow and surfing. Each sport has its own **Steering sensitivity** for both modes.

**Art style** shows five views of your course on **Ride**. Hover to preview the full scene. Tap or click **Original**, **Painterly**, **Pixel art**, **Miniature** or **Poly** to select it. With a style focused, use the left and right arrow keys to switch. Your choice is saved on this device for all thirteen courses. The garage keeps its neutral lighting. A reduced-graphics recovery launch uses Original and preserves the saved preference.

Choose **Compare** to see two styles full screen. Drag the divider or use the arrow keys to reveal more of either side. The selected style stays on the left. Use the preview arrows to change the right side, then apply it or close without changing your selection.

For the reference view, start Slalom on Frostline Pass in portrait and hold forward through the first red gate. Pixel art clusters the crust into blocks, Painterly follows the slope with brush marks, and Miniature builds a layer of soft, fibrous snow. Watch the tufts around the gate and behind the bindings. The skis flatten the pile in two grooves and lift it along the edges. Loose snow rolls back into steep cuts, and a second pass meets less resistance. Carving, braking and landing change the powder fan. Nearby gate cloth ripples in the slipstream and struck poles spring back.

**Camera** is independent of art style. Choose **Chase** (the default) or **Isometric** on **Ride**. The menu remembers your starting view and shows both sides of Compare from that angle. In a run, tap the camera button or press **C** to cycle views without changing your saved starting camera. Rally also has Hood. Boat courses have Deck and Orbit.

Try [Poly in Chase](https://michael-baker-us.github.io/wildline/?home=pass&style=poly&camera=chase) or [Miniature in Isometric](https://michael-baker-us.github.io/wildline/?home=pass&style=miniature&camera=isometric). Poly has faceted spruce trees, blue ski tracks, banded grass and white glints on the water. The Isometric view follows the course from a high diagonal angle and leaves room for touch controls in portrait.

Use `?level=pass&event=slalom&style=painterly` to try a look without changing the saved preference. Other values are `original`, `pixel`, `miniature` and `poly`. Change `defaultStyle` in [src/shared/art.ts](src/shared/art.ts) to set the default for new players. See [scenery art and preview generation](art/style-prompts.md) for the texture sources and menu capture workflow.

**Career** gives you a time trial, a 45-second score attack and a longer clean run at each destination. Earn bronze or better to open the next event at that location. A crash ends a clean run.

**Adrenaline** rewards drifts, carving, landed tricks, close calls, clean passes and sustained speed. Chain actions within three seconds to build a multiplier up to 5×. A break banks the chain. A crash wipes the unbanked points. The score attack also banks the final chain when the timer expires.

**Progression** awards a level every 500 XP. Each new medal tier pays 150 CR. The daily challenge rotates between the six snow courses at midnight UTC and adds 250 CR for earning a medal on the featured sprint. Open **Gear** on snow or **Garage** in Extras to choose your ride or equip a team color. The 3D turntable shows the three snow riders on the mountain and seven more rides in Extras. Tap a swatch to preview it for free, even before you own it. The outline marks the preview and the checkmark marks the equipped color. Drag the model or use the slider to rotate it. Colors are cosmetic.

Tap your level and credits to open **Profile**. It lists the five best results per event on this browser. Use the course selector to browse your records. Progress, ski race ghosts and rally ghosts for timed events are saved in local storage. Clearing site data removes them. Car courses offer a slow-motion replay of the last five seconds. Escape runs have no ghosts or replay. **Photo mode** in the pause menu hides the controls for a screenshot. Tap to return.

Direct links such as `?level=pass`, `?level=park`, `?level=glacier`, `?level=sea`, `?level=wave`, `?level=surf`, `?level=rally`, `?level=timber`, `?level=strait` and `?level=plunge` start Free Roam. Add `&event=sprint` or `&event=survival` for a competitive run.

## Discipline events

Open [Events](https://michael-baker-us.github.io/wildline/?tab=events) for the activity list. Use the selector to browse by activity or course. Snow opens with ski racing and freestyle. Open [Extras events](https://michael-baker-us.github.io/wildline/?home=sea&tab=events) for driving, boat racing, fishing and surfing. The following events are available from the start. The game equips the right ride for the event and preserves your Garage selection for Free Roam.

| Destination | Event links | How to play |
| --- | --- | --- |
| Frostline Pass | `?level=pass&event=slalom` · `giant` · `superg` · `downhill` · `backcountry` | Ski between the paired panels. The arrow points to the next opening. A missed gate adds 5 seconds and a crash adds 2. Race your personal best ghost on later attempts. In Free Roam, cut through the trees to find four side runs across the roughly 220 m face. |
| Summit Park | `?level=park&event=slopestyle` · `freeski` | Score for 45 seconds. Steer in the air to rotate. Hold Trick or J in flight to grab. Approach the side rails and boxes straight on and steer against the balance drift. Vary your moves for more points. A wipeout loses the pending combo. |
| Summit Park | `?level=park&event=pipe` | Build speed along the flat bottom. Ride up one wall, spin or grab above the lip, then cut across to the opposite wall. |
| Glacier Run | `?level=glacier&event=race` | Chase three computer riders over 5.4 km. Swipe up or hold W for power. Steer with a sideways swipe or A/D. Hold down or S to brake, then reverse. Ease off before the bends and three icy lake crossings. Position shows the running order on the track. Medals use time including penalties. |
| Timberline | [Timberline Grand Prix](https://michael-baker-us.github.io/wildline/?level=timber&event=race) | Race three cars through 40 gates over 4.4 km of gravel. Brake before each bend and follow the orange flags. Touch uses auto throttle. On a keyboard use W, A, S and D. |
| Breaker Strait | [Breaker Grand Prix](https://michael-baker-us.github.io/wildline/?level=strait&event=race) | Race three boats over 3 km. Start at full power, then steer between 25 buoy pairs. The yellow pair and the bearing arrow indicate the next gate. |
| North Sound | `?level=sea&event=pots` | Haul eight pots and get back to port in five minutes. The plot points bow-up. Follow the yellow target, come within 14 m and slow to about 7 knots. Tap Winch or press E. Let the line pull for three seconds. Heavy throttle, drifting away or hitting rocks interrupts the haul. Return to the cyan marker at low speed. |

Choose **Escape** for a downhill chase on snow or in Extras. The slide accelerates even when you brake. The HUD shows your lead in metres and warns which side debris is coming from. Hold **Look back** or **V** to glance uphill. Impacts cost momentum without adding time penalties. If your lead reaches zero, you're caught. Only escapes count toward your best times.

- [Avalanche](https://michael-baker-us.github.io/wildline/?level=pass&event=avalanche&mode=escape) starts 34 m ahead of the snow. Ski, snowboard or take the snowmobile down a 960 m chute. Steer around the falling ice or jump it. Beat 44, 42 and 40 seconds for bronze, silver and gold.
- [Rockslide](https://michael-baker-us.github.io/wildline/?level=plunge&event=rockslide&mode=escape) gives you a 52 m head start on a 1.44 km quarry descent. Pick any rally car and time your turns between bouncing boulders. The medal times are 44, 40 and 36 seconds.

Choose **Races** to enter a Grand Prix. The field runs without contact, as on Glacier Run. Position tracks crossing order. Missed gates add five seconds to your medal time and impacts add two. Choose a car or boat in the Garage. Breaker Strait defaults to the Marlin 24 if you have no boat selected.

**Snow Cup** takes you through Slalom, Giant slalom, Board slopestyle, Superpipe, Avalanche and the Glacier Grand Prix. You can earn every tier entirely on snow.

In Extras, the original [Wildline Cup](https://michael-baker-us.github.io/wildline/?home=rally&tab=cup) combines Shakedown, Giant Slalom, Board Slopestyle, Deadliest Waters, Over the Edge and Glacier Grand Prix. Both Cups use your existing event records. Your lowest medal across the six rounds sets the tier for that Cup. Each new tier pays 500 CR once per Cup.

## Gear and ride selection

Tap the rider name above the orange button to open **Gear**. Choosing a model saves it immediately. The game remembers your snow rider and your choices of boat and car in the Extras garage. Return to **Ride** and choose Free Roam to try your gear.

On snow, **All** matches the featured event to your rider. Try [Board slopestyle](https://michael-baker-us.github.io/wildline/?level=park&event=slopestyle), [Glacier Grand Prix](https://michael-baker-us.github.io/wildline/?level=glacier&event=race) or [a snowboard descent on Frostline Pass](https://michael-baker-us.github.io/wildline/?level=pass&rider=snowboarder). On Frostline Pass and Summit Park, use `rider=skier`, `rider=snowboarder` or `rider=snowmobile` in a Free Roam link to try a different ride without changing your preference. Glacier Run always supplies a snowmobile.

| Boat | Handling | Calm water at full throttle |
| --- | --- | --- |
| [Kestrel 07](https://michael-baker-us.github.io/wildline/?level=sea&boat=kestrel) | Rescue cutter with a winch and a steady ride | 41 kn |
| [Marlin 24](https://michael-baker-us.github.io/wildline/?level=sea&boat=marlin) | Short offshore racer with the quickest turn | 53 kn |
| [Orca 88](https://michael-baker-us.github.io/wildline/?level=wave&boat=orca) | Twin hulls, strong acceleration and a wider turn | 65 kn |

These are approximate speeds in the simulation. Tsunami adds gravity down the face. On North Sound, **All** opens Channel Dash with a racer and Deadliest Waters with Kestrel. The fishing event always supplies the winch boat and preserves your selection.

On gravel, **Apex 17** is the balanced hatchback. The [Strada 05 coupe](https://michael-baker-us.github.io/wildline/?level=rally&car=strada) has faster turn-in and more grip on the racing line. The [Bison 64 trophy truck](https://michael-baker-us.github.io/wildline/?level=rally&car=bison) has larger tyres, more suspension travel and less drag on the shoulder.

## Snow courses

Choose one of six courses on the Free Roam start screen. The four open mountains have 430 m of rideable width. Take skis, a snowboard or a snowmobile and steer directly onto any trail. You can leave the marked snow at any time.

| Mountain | Starting conditions | Line to try |
| --- | --- | --- |
| [Frostline Pass](https://michael-baker-us.github.io/wildline/?level=pass) | Sunrise and flurries | Head left past the lift to explore the glades on Aspen Way. |
| [Aurora Vale](https://michael-baker-us.github.io/wildline/?level=aurora) | Clear moonlight and moving northern lights | Follow Lantern Way left, then turn left again for the long route past the village on Hearthside. |
| [Cinder Chute](https://michael-baker-us.github.io/wildline/?level=cinder) | Gusts and snow flurries at sunset | Follow the banked chute between the spires or take Hot Ash right to Inferno. |
| [Cloudbreak](https://michael-baker-us.github.io/wildline/?level=cloudbreak) | Midday sun above a moving cloud layer | Ride Cirrus for gentler powder or head far right to launch off the wind lips on Freefall. |

**Planning a run** · On any of the four open mountains, tap **Trail map** on the Ride screen. Pick one of five named trails to enter Free Roam with an orange line and a direction arrow. Try [Hearthside in Aurora Vale](https://michael-baker-us.github.io/wildline/?level=aurora&mode=free&trail=1). You steer the entire way and can leave the line anywhere.

**Reading the mountain** · Tap the small map during a run to pause and see the current section. Choose a different trail to change the guidance, or tap the active trail again to clear it. The orange dot marks your position. Green circles mark easier trails, blue squares mark intermediate trails and black diamonds mark expert terrain. The thin lines are connecting traverses. The five runs meet about every 1.15 km in Free Roam. Gated ski events and Avalanche use their own routes.

**Ride settings** · Aurora Vale, Cinder Chute and Cloudbreak each remember their own weather, light and wind choices on this browser.

**Summit Park** has numbered takeoffs, covered spectator stands, floodlights and groomed landing zones. **Glacier Run** uses a dedicated snowmobile for the circuit through mountain passes and frozen lakes.

[Watch Summit Park at sunrise and under the lights](docs/summit-park.mp4) · [Opening jump](docs/summit-dawn.jpg) · [Night run](docs/summit-night.jpg)

![Snowmobile at the top of Frostline Pass on WebGPU](docs/pass-launch.jpg)

[Compare all six weather settings](docs/weather.mp4) · [Watch a full day on the pass](docs/day-cycle.mp4) · [Alpenglow in portrait](docs/alpenglow.jpg) · [Watch the longer view downhill](docs/draw-distance.mp4) · [Under the lift](docs/pass-lift.jpg) · [Birches and spruces](docs/mixed-woods.jpg) · [Rendering research and measurements](docs/rendering.md)

Earlier builds · [Watch a branch brush](docs/wind-run.mp4) · [Watch a powder run](docs/powder-run.mp4) · [See the iPhone simulator](docs/iphone-simulator.jpg) · [First visual pass](docs/first-pass.jpg)

## Jumps and tricks

In Summit Park, aim between the blue lines and hold forward to build speed. The ramps launch you automatically. Each 288 m stretch has an opening tabletop, a ramp with a lower right side, two quick jumps and a big-air finale. Choose the side lanes for rails and boxes, or skirt them to bypass a jump. Restart to choose a different course, or add `?level=park` to the game URL to open Summit Park directly.

[Watch the same jump with three different inputs](docs/freeride.mp4) · [Watch the updated jump physics](docs/jump-physics.mp4)

Tap **Jump** for a short hop on either course. For more height, hold **Jump** to bend your knees or load the suspension, then release near the blue lip. The ring fills in about 0.4 seconds. If you ride off the lip while holding, the jump uses that stored energy automatically. You can steer with your other thumb.

In **Swipes**, flick sideways to spin, up to frontflip or down to backflip as you leave the snow. Approaching the lip, you can release Jump and swipe immediately. To combine a spin and a flip, lift your finger and swipe again. Your approach speed setting carries through the jump.

With **Joystick** or the keyboard, hold a turn through takeoff or flick sideways just before or after the lip to spin. For a flip, push up or down as you leave the snow. If you're already holding forward for speed, ease off and push again. A diagonal input combines both moves when the jump is big enough.

| Move | iPhone | Keyboard |
| --- | --- | --- |
| Jump | Hold and release Jump | Hold and release J |
| Spin left or right | Steer left or right | ← / → or A / D |
| Frontflip | Push up | ↑ or W |
| Backflip | Pull down | ↓ or S |
| Try a 180 on skis or a board | Start a spin, then swipe the other way early | Tap ← then →, or → then ← |
| Try a 720 or double flip | Repeat the first swipe | Tap the same direction twice |
| Open up to slow rotation | In Joystick mode, pull down late unless repeating a backflip | Space |
| Recover from a fall | Tap **Get up** | Tap J when **Get up** appears |

You can still swipe from Jump, tap Trick for a backflip, or use Q / E to spin and F / B to flip.

Set the rotation at takeoff or in the first 0.4 seconds of flight. On a big jump you can combine a spin and a flip by entering both directions early. The rider tucks to rotate faster and extends to meet the landing slope. Opening up too soon can leave you short of a full turn. A hard or sideways landing costs speed.

Once a rotation is underway, a second input can change it until the last 0.22 seconds of flight. On skis or a board you can land a half turn or a 540 and ride away **switch**. Another half turn puts you back in your original stance. The snowmobile needs more airtime and must land facing forward.

On a short hop, a sideways swipe turns your feet across the slope and back for a shifty. Try a double on a bigger jump. Landing sideways can catch an edge and an unfinished flip can send you sliding.

## Ride

Choose **Snowmobile**, **Skier**, or **Snowboarder** and tap **Drop in**. To switch during a run, pause and change **Ride**. You keep your momentum and distance. The browser remembers your choice when local storage is available.

Flick to adjust your line or hold a turn to traverse the slope. Release to glide along the new line. Ease your thumb toward its starting point to relax the turn, then move past it to change edges. To face downhill again, tap the slope in either touch mode or press **X** on the keyboard. A new turn cancels the correction. You can keep steering over short ripples without starting a trick. Directional tricks work on deliberate jumps and longer flights. On Frostline Pass you can go past the gates and weave through the trees. On Summit Park the safety nets mark the boundary.

Glancing blows scrub speed. Hit a trunk, rock, lodge or safety net hard enough and you'll wipe out. Tap **Get up** to recover early or wait for the rider to stand up. You resume where you fell.

Push forward from a slow glide on skis to plant the poles, then settle into a tuck. The rider looks into the turn and bends ahead of a bump. Crossing a bank of powder slows one ski before the other. A snowboarder reaches out for balance in a skid, while the snowmobile rider lifts off the seat to absorb a rise. Brush a snow-covered spruce to see the near arm react and powder cling to that shoulder. Holding an edge or tucking reduces the effect of a gust.

The [skier](docs/skier.jpg) cuts two narrow tracks, changes direction quickly, and brakes by pushing the ski tails apart. The [snowboarder](docs/snowboarder.jpg) leans into longer turns, presses one track, and swings the board across the slope to brake on the heel edge.

**Joystick with one thumb** — Drag anywhere on the slope. Steer sideways, slide up to apply throttle or tuck, and pull down to brake. A short pull feathers the brake. A longer pull brings you to a stop. Drag diagonally to combine steering and speed. The control follows long swipes so you can reverse direction without going back across the screen.

**Joystick with two thumbs** — Touch down first with your steering thumb. Put the other thumb down to carry over your current tuck or throttle. The control splits into horizontal steering and vertical speed. Slide the speed thumb down to brake. Lift either thumb to release its control. [Watch a two-thumb run](docs/handling.mp4).

Pause to adjust steering sensitivity, camera distance, wind, and units. Lower sensitivity gives keyboard taps a gentler response while held keys still reach a full turn. Higher sensitivity brings the edges in sooner. On touch, sensitivity changes how far to swipe or drag for a full turn. The browser remembers the setting. Sound starts off.

[Compare the chase cameras](docs/speed-comparison.mp4) on the same run. The camera moves closer to the snow as you accelerate and eases back for jumps. Enable Reduce Motion on your device to keep the field of view steady.

On the snowmobile, try coasting to the lift, then accelerate and turn. The front skis cut two thin grooves. The rear track presses a wider tread between them and throws a plume of powder as you add power. Pull down to brake and watch the tail light reflect on the snow.

Choose **Ride settings → Weather** at the launch or while paused. Frostline Pass starts with flurries. Clear opens the sky, Snowfall adds larger flakes, Fog limits visibility, and Blizzard sends sheets of snow across the trail. Thunderstorm brings snow, lightning over the ridge and delayed thunder. Tap the speaker for audio. The system’s Reduce Motion preference disables lightning flashes. The [weather preview](docs/weather.mp4) includes one flash.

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
| C | Switch between Chase and Isometric |
| P or Escape | Pause |
| R | Return to the launch |
| M | Toggle sound |

## Granite Plunge · Mountain descent

[Drop into Free Roam](https://michael-baker-us.github.io/wildline/?level=plunge) or [choose a car and art style](https://michael-baker-us.github.io/wildline/?home=plunge). The mountain continues past each crest. Orange posts follow the main trail. Take a narrower fork or cut across the open slope to avoid rocks and trees. Tall pennants mark the jump crests. Straighten before takeoff and brake early for a shorter landing.

The car rolls downhill under gravity. Hold W or ↑ to accelerate. On touch, swipe sideways to steer and down to brake. The drop meter shows how far you have descended. Race the 880 m **Fall line** sprint, bank jumps and drifts in **Air time**, or drive 2.2 km clean in **Rock garden**. [Survival](https://michael-baker-us.github.io/wildline/?level=plunge&event=survival) gives you a new checkpoint every 440 m.

## Copper Ridge · Dirt Rally

[Watch the opening turns and bridge crossing](docs/copper-ridge.mp4) · [See the gravel spray](docs/copper-ridge.jpg) · [Before and after](docs/rendering.md#asset-review) · [Road and lighting notes](docs/rendering.md#copper-ridge)

Choose **Dirt Rally** or open `?level=rally`. Race your car down a 2.64 km gravel stage through 20 turns. Follow the arrow and watch the distance to each bend. A 2 is tight and a 6 is fast. Brake before a sharp corner, turn in and briefly pull the handbrake to rotate the rear. Loose shoulders slow the car and reduce grip.

| Control | iPhone | Keyboard |
| --- | --- | --- |
| Accelerate | Automatic, swipe up for full power | W or ↑ |
| Steer | Swipe sideways, or use the steering pad in Joystick mode | Tap A / D or ← / → to correct, hold to turn harder |
| Brake | Swipe down or hold Brake | S or ↓ |
| Handbrake | Hold Drift | Space |
| Chase, Hood or Isometric | Camera button | C |
| Sound | Speaker button | M |
| Pause or resume | Pause or Resume | Esc or P |
| Recover or restart | Pause menu | F or R |

Adjust **Steering sensitivity** in Pause. This setting is saved separately from the snow controls. The front wheels steer more gradually at speed. The handbrake locks the rear wheels, so release it and countersteer as the car rotates.

Impacts add two seconds. Returning to the road adds four. The finish panel shows four sector times and the total including penalties. Your best time is saved in this browser when local storage is available.

The [Blender source](art/Apex.blend) and runtime glTF are generated by `.venv/bin/python art/rally.py` using the Blender setup below. The built stage runs from static files with local [CC0 materials](public/licenses.txt).

## Reef Break · Surfing

[Surf in Free Roam](https://michael-baker-us.github.io/wildline/?level=surf&mode=free) or [start Ride the reef](https://michael-baker-us.github.io/wildline/?level=surf&event=sprint). Ride a shortboard along a continuous breaking wave. Swipe up once or hold W to pump. Carve left up the face, then cut right to carry speed down the wave. Short turns help you stay high under the curling lip. Turn too far out into the flats and you lose the wave.

Hold **Jump** or J and release to pop. Swipe or press a direction in the air to spin or flip, just as on snow. Ride the lip at speed for an automatic launch. Chain bottom turns, cutbacks, barrel rides and aerials for points. Earn bronze in the 480 m trial to open **Surf jam**, then medal in that 45-second score attack to unlock **Unbroken**, a 1,060 m clean run.

## Tsunami

[Watch the descent](docs/tsunami.mp4) · [View the drop from the chase camera](docs/tsunami.jpg)

Choose **Tsunami** or open `?level=wave`. Take your boat over the crest and down an endless wall of water in a thunderstorm. Steer around flashing buoys and wrecked freighters. A warning shows the distance to obstacles in your path. Thread consecutive gaps to build a streak. Hits break it and cost speed, especially if you clip a wreck. **M DROP** shows your cumulative descent in meters.

Swipe sideways or use **A / D**. Swipe up or press **W** to add power, and swipe down or press **S** to slow down. Gravity still pulls the boat downhill in neutral. Tap **Chase** or press **C** for the view over the bow. All three sea courses share the controls below. Switch between them from the pause menu.

The wave is fictional. Long rolling swells travel over a continuous slope, so you can cross each ridge and keep descending. The water shader, hull probes and floating obstacles sample the same shape. Rebuild the [Blender wreck and buoy](art/Adrift.blend) and their runtime mesh with `.venv/bin/python art/adrift.py` using the Blender setup below.

## North Sound

[Watch afternoon turn to moonlight](docs/north-sound-sky.mp4) · [Golden hour](docs/north-sound-sunset.jpg) · [Moonlight](docs/north-sound-moon.jpg)

[See the cliffs from the water](docs/north-sound-cliffs.jpg) · [Watch the channel in clear and stormy weather](docs/north-sound-coast.mp4)

[Compare the updated sea with the original](docs/north-sound-comparison.mp4) · [Ocean rendering notes](docs/rendering.md#north-sound)

Choose **North Sound** on the course selector or add `?level=sea` to the game URL. You start underway in your selected boat. The default is Kestrel, a 22 m rescue cutter. Try running past the lighthouse, turning across the swell, then cutting back through your wake. The channel opens into unrestricted water beyond the islands.

| Control | iPhone | Keyboard |
| --- | --- | --- |
| Steer | Swipe sideways. Tap to center the rudder. | A / D or ← / → |
| Set power | Swipe vertically or use the right slider. Below the white line is reverse. | W / S or ↑ / ↓, Space for neutral |
| Change view | Tap Chase, Deck, Orbit or Isometric | C |
| Look around | Drag in Orbit. Steer on the small horizontal scale. | Shift-drag or right-drag |
| Lightning | Tap the bolt | T |
| Sound | Tap the speaker | M |
| Pause or reset | Tap pause, then Resume or Reset boat | P / R |

In Joystick mode, drag to steer and slide up or down to change power. Releasing the helm centers the rudder and keeps the throttle set. **Steering sensitivity** in Sea conditions is shared by all boat courses and saved independently of rally and snow.

Open **Sea conditions** to change swell, rain, time of day and camera distance while sailing. Clear, Fog and Storm each set a starting time. Use **Time of day** to move the sun or moon and **Day cycle** to set the speed. Frozen holds the lighting while the clouds and waves keep moving. Try Clear at 16:30 with a 30-second day to see sunset and moonrise. The pause button opens the same panel with simulation time stopped. The course name returns to the home screen.

The [Blender cutter and lighthouse](art/Kestrel.blend) and the runtime glTF can be rebuilt with `.venv/bin/python art/cutter.py` using Blender's bpy 4.3 package. With NumPy installed, run `.venv/bin/python art/chop.py` for the ripple and foam texture and `.venv/bin/python art/windsea.py` for the WebGL 2 and Lite wind-wave volume. WebGPU computes wind waves at runtime. The built game uses local assets and requires no server beyond static hosting.

## Run locally

Use Node 22.13 or a newer compatible release. The game, tests and browser tools use strict TypeScript. Vite bundles the game for browsers, and Node runs the tests and scripts with type stripping. Keep local imports explicit, such as `./physics.ts`, and use `import type` for type-only imports. The Blender generators remain Python scripts.

```sh
npm ci
npm run dev -- --host 0.0.0.0
```

Open the network URL shown by Vite on an iPhone connected to the same Wi-Fi. An ordinary HTTP LAN URL exercises the WebGL 2 path. Use localhost on the development machine or an HTTPS deployment to test WebGPU with a supporting browser. Open `?level=pass&stats` to display the backend and frame rate. Try `?level=pass&webgl&stats` to force fallback or `?level=pass&lite&stats` to test the reduced graphics settings on desktop.

Phones start with smaller baked textures and no multisampling. Original has a 680,000-pixel ceiling and skips post-processing. Painterly, Miniature and Poly start at up to 520,000 pixels and hold that resolution at a steady 30 fps. High-density WebGPU phones can rise to 1.02 million pixels after sustained performance at 51 fps or higher. Lite and WebGL 2 launches stay within the startup budget. Pixel art uses a lower resolution with a 380-pixel cap on the long edge. WebGPU stays enabled where available. The ocean uses the baked wind field, rally skips its reflection camera and snow uses a smaller shadow map. After a mobile tab reopens an interrupted level load within two minutes, the game tries WebGL 2 at up to 400,000 pixels if the browser retained tab storage. A second interruption offers Retry and Home. Use `?level=pass&webgl&lite` to request this recovery profile directly.

Run `python3 art/mobile.py` with Pillow installed after changing source textures. The smaller copies in `src/assets/mobile/` ship with the site so phones can request them directly without decoding the originals.

## Source layout

[The entry point](src/entry.ts) loads the home screen or one simulation based on the `level` URL parameter. Each sandbox owns its markup, styles, input handling, settings and HUD.

| Change | Start here |
| --- | --- |
| Game | [Home](src/game/home.ts) uses portrait and landscape captures from the game. The [Garage](src/game/showroom.ts) prepares one compact mesh and a [WebGL 2 turntable](src/game/turntable.ts) on entry. It releases the GPU context on exit. [Career](src/game/career.ts) defines the schedule, scoring and profile format. Each simulation feeds its own physics samples into the shared [session](src/game/session.ts). |
| Handling | [Steering](src/shared/steering.ts) tracks keyboard holds and missed taps. [Touch controls](src/game/touch.ts) connect the mode picker and canvas gestures to [Swipes](src/shared/swipes.ts). [PhysicsClock](src/shared/physicsClock.ts) runs snow, surfing and rally at 120 Hz and boats at 90 Hz. Tune response curves and touch gestures in [snow controls](src/snow/controls.ts), [rally controls](src/rally/controls.ts) and the [helm](src/sea/helm.ts). |
| Vehicles | [Vehicles](src/game/vehicles.ts) defines selectable rides and car and boat tuning. [Vehicle assets](src/game/vehicleAssets.ts) maps these IDs to Blender exports for both the renderer and the Garage bake. [Chassis](src/rally/chassis.ts) attaches the wheels at the same mounts used by the suspension. |
| Rally | [Drive](src/rally/drive.ts) handles vehicle dynamics. [Recording](src/rally/recording.ts) stores and interpolates poses for ghosts and replays. |
| Snow simulation | [Physics](src/snow/physics.ts) advances the rider at 120 Hz. [Terrain](src/snow/terrain.ts) supplies height and powder depth. [Rider motion](src/snow/riderMotion.ts) samples the approach to a bump and the load under each foot to drive the [rig](src/snow/rider.ts). [Course](src/snow/course.ts) places obstacles. The [trail network](src/snow/trails.ts) drives the terrain, [signs](src/snow/scenery/wayfinding.ts) and [live map](src/snow/trailMap.ts). |
| Snow rendering | [World](src/snow/world.ts) connects the [camera](src/snow/chase.ts), [lighting](src/snow/atmosphere/lighting.ts), [render passes](src/snow/passes.ts), [scenery](src/snow/scenery/) and [particles](src/snow/particles/). The [local surface](src/snow/surface.ts) follows the rider across the face. [Distant tiles](src/snow/pisteGrid.ts) keep the same seams with fewer rows, and the [shadow pass](src/snow/scenery/shadowBatch.ts) draws only the instances inside the light volume. |
| Reef Break | The [wave surface](src/surf/wave.ts) drives both the [board physics](src/surf/physics.ts) and the [water mesh](src/surf/water.ts). Surfing and snow share [controls](src/game/rideInputs.ts) and [aerials](src/snow/aerial.ts). |
| North Sound | [Navigation](src/sea/navigation.ts) advances the cutter. The [chart](src/sea/chart.ts) supplies the shoreline for both collisions and [rendering](src/sea/render.ts). |
| Common code | [Shared modules](src/shared/) handle renderer setup, cloud textures, model lookup, math and DOM updates. They have no dependencies on either sandbox. |
| Models and textures | [Art scripts](art/) write runtime files into [src/assets](src/assets/). See the rebuild instructions below. |

## Publish on GitHub Pages

The [workflow](.github/workflows/pages.yml) tests and builds on pushes to main or a manual run. Select **GitHub Actions** in the repository's **Settings → Pages → Build and deployment** before running it. The workflow publishes only `dist/`. Relative asset URLs allow the same build to work at a site root or at `/wildline/`. See [GitHub's Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

After deployment, run `npm run smoke -- --pages` to check the public site in fresh WebKit and Chromium sessions. This exercises the menu, garage, all thirteen courses and a Miniature slalom start.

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

Set `CHROME_CHANNEL=chrome` to use a locally installed Chrome instead of Playwright's downloaded Chromium. The benchmark prints frame intervals for short runs. The load benchmark opens all thirteen event briefings at 440 × 956 CSS pixels and 3× density in mobile WebKit. It reports asset sizes, time through four animation frames and approximate WebGPU texture and buffer requests. These totals include temporary allocations and exclude driver and browser overhead. The menu benchmark switches destinations, opens each tab and selects two paint colors. It reports the longest frame gap, gaps above 50 ms, network requests and 3D preview loads during those interactions. The Garage benchmark measures from tab selection through the first model draw and a paint opportunity. It also times a color change and a return visit. These browser tests do not measure sustained iPhone performance.

## Rebuild mountain scenery

Run `.venv/bin/python art/ranges.py` with NumPy and Pillow to generate the desktop and mobile mountain panoramas. [The sky shader](src/snow/atmosphere/sky.ts) lights the terrain at runtime. [Sky effects](src/snow/atmosphere/ranges.ts) animate the aurora and valley clouds.

Run `npm run build`, then `npm run bake:styles -- aurora` to capture the Play previews in all five styles and both camera views. Use `cinder` or `cloudbreak` for the other mountains. Build again to include the new previews.

## Rebuild the models

Run `.venv/bin/python art/fleet.py` after generating Apex to rebuild [the two offshore racers, coupe and trophy truck](art/Fleet.blend) and their runtime assets.

After changing the Blender vehicle exports or the base rider in `art/rider.py`, run `npm run bake:garage` to regenerate the ten checked-in meshes under `src/assets/garage/`. This uses the game's Three.js assemblies and rider poses, simplifies the triangles, bakes ambient occlusion and packs the geometry with meshoptimizer. The normal build uses the checked-in files. Run `npm run bake:garage -- --check` to compare a fresh bake with those files without writing changes.

The [Miniature rider](art/figurine.py) uses the shared rider script to build `src/assets/figurine.glb`. Run it again after changes to the shared shapes. The [Miniature clothing and rig](art/style-prompts.md#miniature-rider) are specific to snow events in this style. Changes confined to the figurine do not require a Garage bake.

The browser loads the checked-in `src/assets/alpine.glb`. The editable Blender scene is [art/Alpine.blend](art/Alpine.blend). To regenerate both files from the procedural model definitions, run `blender -b -P art/model.py` from the repository root using Blender 4.3, or use Blender's Python package.

```sh
python3.11 -m venv .venv
.venv/bin/pip install bpy==4.3.0 'numpy<2'
.venv/bin/python art/model.py
.venv/bin/python art/rider.py
.venv/bin/python art/surf.py
.venv/bin/python art/figurine.py
.venv/bin/python art/park.py
.venv/bin/python art/spindrift.py
.venv/bin/python art/clouds.py
```

[The park generator](art/park.py) builds [Summit.blend](art/Summit.blend) and `src/assets/summit.glb`. Keep the Floodlight and Gallery mesh origins, vertex colours and UVs when editing. The shader reads the material ID and spectator animation phase from UV.x and the movement weight from UV.y. [The venue renderer](src/snow/scenery/venue.ts) uses the jump dimensions to place the flags, paint and tracks. The [floodlight shader](src/snow/scenery/stands.ts) uses the same tower locations as the mesh instances. Each pair lights the snow, rider and vehicle without extra shadow maps. To see the effect, select Summit Park and set Start time to Moonlight.

The model script replaces the scene and export. It loads [art/scenery.py](art/scenery.py) to build the lodge, lift, trees, rocks, and course markers. Most scenery carries baked occlusion in the vertex colors and a surface ID in the first UV coordinate. Rocks use the original UVs from the simplified [boulder mesh](art/boulder.glb). The generator stores snow cover, height and ridge variation in the red, green and blue channels. Keep these attributes when editing the scenery. The bark, timber and stone maps in `src/assets/surfaces/` ship with the build. The rider script builds both outfits and their equipment in `src/assets/rider.glb`, baking occlusion into vertex colors. At runtime, `src/snow/rider.ts` bends the clothing around the hips, knees, and elbows and keeps the boots aligned with the bindings. The spindrift script separately rebuilds the snow clump and powder atlas in `src/assets/aggregate.glb` and `src/assets/spindrift.png`. Keep hand-edited variants in separate files. The [cloud generator](art/clouds.py) bakes the local density maps `src/assets/clouds.bin` and `src/assets/cirrus.bin`. The sky renderer projects the moving layers above a distant mountain panorama. The snow texture and evergreen atlas are generated raster assets. Snow, runner marks, contact shading, weather, suspension response, collisions, and ambient sound run locally. Third-party asset, font and Three.js notices ship in [licenses.txt](public/licenses.txt).
