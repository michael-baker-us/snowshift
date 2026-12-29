# WILDLINE rendering study

## Shared WebGPU effects

[Anderson Mancini’s starter](https://github.com/ektogamat/r3f-webgpu-starter/blob/main/src/components/WebGPUPostProcessing.js) separates emissive light, normals and metalness into multiple targets and composites reflection, bloom and antialiasing. WILDLINE keeps its native Three.js render loop. [The shared pipeline](../src/snow/camera/optics.ts) reads the existing HDR color and depth targets.

- **Glow and color.** The [Three.js emissive bloom example](https://threejs.org/examples/webgpu_postprocessing_bloom_emissive.html) isolates emitters. Here a custom [bloom high-pass function](https://threejs.org/docs/pages/BloomNode.html) weighs both luminance and peak channel energy during downsampling. Bright colored lamps can bloom without making the whole snow surface glow. This approximation also admits specular glints. Three.js applies the ACES output transform once.
- **Contact.** On desktop, half-resolution [GTAO](https://threejs.org/docs/pages/GTAONode.html) reconstructs normals from depth. Its contribution fades on distant or bright surfaces. On all backends, the contact shadow rotates with the rider.
- **Motion.** The [Three.js motion blur example](https://threejs.org/examples/webgpu_postprocessing_motion_blur.html) uses a velocity buffer. Snow courses use the camera’s projected travel and inverse scene depth to approximate motion at the edge of the frame. The center stays sharp. Tap spacing is limited in physical pixels to avoid repeated silhouettes. This approximation does not model every object's motion or camera rotation. Reduced motion disables the speed effect.
- **Phone budget.** Coarse-pointer devices use five motion samples and skip screen-space ambient occlusion. Desktop uses nine motion samples. WebGL 2 and `&lite` bypass the shared post-processing pipeline. To compare, open `?level=pass` and `?level=pass&lite`. Lite also reduces other scene detail.

## What changed the picture

The [Thunder Passage showcase](https://www.reddit.com/r/vibecoding/comments/1yq3ahs/thunder_passage_threejs_webgpu_gpt_63_astra/) establishes an atmospheric target. It doesn't establish the author's exact lighting techniques, performance on phones, or how much of the result comes from the graphics API. For a closer comparison of the APIs alone, load the same build with `?lite&stats` and `?webgl&stats` on the same device.

The most visible gains came from getting snow, forest silhouettes, glass, and distant terrain to agree on the direction and colour of the light. Runner tracks and powder that changes with grip help communicate mass. WebGPU makes the extra image processing available in this build.

## Sky and moving weather

[Compare the weather presets](weather.mp4) at the same frozen time of day. The portrait WebGPU clip goes from Clear to Flurries, Snowfall, Fog, Blizzard and Thunderstorm. It includes a lightning flash and the game’s Web Audio mix.

[Weather](../src/snow/atmosphere/conditions.ts) blends cloud cover, snowfall, gust intensity and haze in simulation time. The default Variable wind strengthens in storms, with shelter still computed around trees. An explicit wind setting takes precedence. The [snow system](../src/snow/particles/flurries.ts) draws an active subset of a preallocated particle pool. Blizzard can draw up to 5,320 sprites on touch devices, with longer streaks in a crosswind. Clear leaves ski tracks and contact spray intact.

The wind carries bands of precipitation across the course. Fog collects in low terrain, and gusts lift snow along the current trail. In the isometric view, distance along the ground controls the valley fog so raising the camera keeps the rider visible. Changing art styles preserves the cloud position, velocity and light adaptation.

[Lightning](../src/snow/atmosphere/lightning.ts) uses four procedurally generated branching patterns. Each strike lights the clouds, fog and slope. Distance sets the delay of the [filtered noise](../src/snow/audio/audio.ts) used for thunder. Reduced motion suppresses the visual pulse while preserving the audio. Changing the weather cancels pending strikes and thunder.

[Watch the day cycle](day-cycle.mp4) · [Earlier lighting presets](alpine-light.mp4) · [Alpenglow on the descent](alpenglow.jpg) · [Earlier cloud study](sky-run.mp4)

The portrait clip follows the clock continuously from dawn back to dawn with a light breeze. Chrome rendered it on WebGPU at the 30-second day setting. The video plays at twice that speed.

The [clock](../src/snow/atmosphere/day.ts) uses simulation time and keeps running at the launch. Opening ride settings pauses the clock. The sun traces a low winter arc across the downhill camera, with a narrower path in portrait. Its path is composed for this view and does not predict the sky at a particular location. The sky and ground interpolate between nine colour palettes. A rose dawn gives way to warmer morning light. Sunset casts copper highlights across violet shadows. The moon lights the snow against a deeper blue at midnight. The shadow camera moves to the rising moon while both disks are below the peaks. Stars drift behind the clouds, and the porch lamps brighten as daylight fades.

The [Blender script](../art/clouds.py) bakes periodic noise into a 72³ density field and a separate 768² high cloud map. Both ship with the game. The [sky shader](../src/snow/atmosphere/sky.ts) traces 15 samples through the lower cloud layer on desktop WebGPU and nine in touch or lite mode on WebGPU. WebGL 2 projects five horizontal slices of the same volume at different heights, which avoids repeated 3D texture filtering. Each step estimates the light reaching the cloud from the sun and accumulates scattered light from front to back. The higher clouds drift at a different speed. Mist passes in front of the lower slopes. Calm stops the wind drift while camera motion still changes the viewing angle.

The low layer starts about 517 m above the mean grade. The high layer sits about 1,692 m above it. Both follow the mean slope on the downhill runs. Each mountain starts at a different position in the cloud field. [Wind aloft](../src/snow/atmosphere/weather.ts) responds gradually to gusts, and the layers drift on different headings. At 1× the lower and upper cloud textures drift 71% and 73% more slowly than in the earlier study under the same steady wind. The cloud speed slider multiplies the distance traveled each frame. It leaves the powder, flags and treetops alone.

One direction controls the active disk, directional light, cast shadows, powder scattering and shafts. The renderer projects light along that direction every frame. It blends two 96 × 96 shadow maps from adjacent half-hours, packed into a single two-channel texture. Each map integrates 12 samples per column through the Blender volume. The next map is built a few rows per frame and cached for later cycles. The row budget increases at high clock speeds. Clear skies and completely opaque cloud cover skip the shadow bake. Rotating the view invalidates this cache, which holds at most 432 KiB of pixel data. The snow, trees and spray project toward the sun and sample that texture and the upper cloud field. A matching camera probe controls glare and haze. The low cloud shadow is a filtered approximation. The finest wisps of the high layer appear only in the sky.

The distant peaks and base environment for glossy materials still use a photograph. A traced skyline blends the peaks into the sky. The frozen lakes, windshield, cabin and gondola windows also reflect the moving high clouds and sun with a single cloud lookup. Lodge lighting and its spill on the snow dim in daylight.

## Handling and frame pacing

[Two-thumb run](handling.mp4) · [Controls](../src/snow/input/controls.ts) · [Contact physics](../src/snow/physics/sled.ts)

[Compare the chase cameras on the same Summit Park run](speed-comparison.mp4). Both views use the same forward input and fixed 30 Hz playback. Watch the blue markers near the edges as the rider picks up speed.

The [chase camera](../src/snow/camera/chase.ts) moves lower and closer as ground speed rises. The field of view widens with speed and opens a little farther under throttle or in a tuck. The camera pulls back in flight so the rider has room to rotate. The full WebGPU renderer uses scene depth and travel direction to blur the edges of the frame while keeping the center sharp. Reduce Motion disables the speed-dependent camera changes, peripheral blur and extra stretching of snowflakes.

In a [projection test](../test/chase.test.ts) at 16 m/s on a 31.5% grade, a patch of snow starting 90% down a 402 × 780 screen moved about 65 pixels in 1/60 second with the updated ski camera, up from 41 pixels with the previous camera. The snowmobile went from 25 to 40 pixels. These measurements use a steady tuck or full throttle, default camera distance and a flat, constant slope.

At 120 Hz the simulation compares the old and new slopes along the current velocity. When gravity cannot keep up with a falling slope, the remaining difference in vertical speed accumulates. Up to 1.45 m/s the rider or suspension absorbs it, with progressively lighter edge grip. Beyond that threshold the rider leaves the ground. On landing, the normal impulse removes motion into the slope and preserves motion along it. The camera follows the resulting travel direction, including during a heel stop.

The near snow mesh changes once per three metres. Its 3.91 MB vertex buffer now uploads only on those changes. Scenery and snowfall update only active entries in pooled instance buffers. Wind above the trees and sheltered wind near the ground share a sampled grid. In dense fog, scenery fades after light transmission falls below 0.1%. Terrain streaming continues to the normal horizon.

The renderer checks average frame intervals every 1.2 seconds during play. Above 24 ms it reduces pixel density. Three consecutive intervals below 18 ms allow a small increase. The contact simulation and touch coordinates stay independent of render resolution.

## Edges, ice and grabs

[Downhill’s simulation](https://github.com/ethanplusai/downhill/blob/16659cf39d66a906a7ee157b0d0cfb60c72664c5/src/Sim.h) and [rider rig](https://github.com/ethanplusai/downhill/blob/16659cf39d66a906a7ee157b0d0cfb60c72664c5/src/Rider.h) inspired the knee response, toe and heel poses, edge grabs and surface feedback. Wildline keeps its own 120 Hz contact model, original meshes and Three.js rendering.

[The rig](../src/snow/rider/rider.ts) positions each ski or board before solving the limbs. A wrist target in equipment coordinates travels with the edge through spins, flips and switch landings. The knee pole follows the deck normal so lifting the toe edge keeps both knees clear. A damped spring follows changes in vertical speed and takes one impulse on touchdown. This moves the rider without adding energy to the jump. [Rig tests](../test/pose.test.ts) measure wrists, knees and boots in the moving equipment frame.

[The terrain](../src/snow/terrain/heightfield.ts) samples exposure and loose snow at fixed world coordinates. The same icy patches change the lateral force limit, stopping distance, penetration, particle emission and edge sound. The near grid interpolates the streamed ice attribute. Miniature packs that attribute beside collision height in the existing local texture to suppress snow fibres over ice.

## Snowmobile

[The snowmobile](snowmobile.jpg) replaces the [earlier racing pod](chalet.jpg). The [Blender model](../art/model.py) exports the chassis, steering yoke, ski, track lug and wheel spokes separately. The [vehicle rig](../src/snow/rider/snowmobile.ts) moves both hand targets with the handlebar pivot. Belt travel drives the repeating paddles, wheel spokes and paired tread marks. The chassis follows a single ground constraint, with independent height sampling at each front ski.

Throttle applies power during ground contact. Powder and slip reduce traction. The brake overrides motor thrust. The two front skis and rear belt stamp the snow separately. The particle launch buffer alternates between the skis and the rear idler to stay within the existing mobile particle budget. Earlier clips and [the previous WebGL 2 capture](sled-mobile.jpg) show the retired vehicle.

## Scenery and surface detail

[Opening view](pass-launch.jpg) · [First gate in portrait](pass-portrait.jpg) · [Under the lift](pass-lift.jpg)

The [lift](../src/snow/scenery/lift.ts) runs on two cables with a 38 m span and 52 cm of sag at midspan. When a crossing loads, the game samples the terrain under both lanes to set the tower heights and the grade on each bank. The wire shader and moving hangers share the same three spans, with clearance for cabin sway and snowdrifts. Each hanger samples the wind at its own position. The gondolas have seats, door rails and ski baskets. A separate transparent pass draws the tinted windows. The mountain panorama and tree atlas supply approximate reflections.

At the lodge, log ends, braces, stacked firewood and a snow-covered bench give the porch depth. The lamp casts warm light on nearby snow. [Chimney smoke and windblown powder](../src/snow/scenery/hearth.ts) from roofs and trees share a pool of 144 sprites. Each puff retains some momentum when a gust changes direction. The [gate flags](../src/snow/scenery/gates.ts) swivel on their poles and take time to tighten in a gust. In calm air the cloth hangs in folds. The first pair sits 9.6 m down the run to frame the opening in portrait.

[Birches and spruces beyond the first lift](mixed-woods.jpg)

[Forest placement](../src/snow/terrain/woodland.ts) uses the same growing conditions on either side of each section boundary. A second random sequence varies the trees without changing the order of the course obstacles. Gaps open in the outer forest. Forked birches grow in groups, broken conifers stand among the spruces and clusters of young trees line the banks. Bare birches shelter less snow from the wind than dense spruces. Their thin branches flex while the broken trunks stay rigid.

[Nearby spruces](../src/snow/scenery/crowns.ts) have solid trunks, overlapping crowns and layers of curved branches with drooping tips. The branches lift as they shed snow. The renderer combines three evergreen images with per-tree changes to crown width, taper, branch height, lean, tip direction, needle colour and frost. The same profile shapes the distant curved sheet and the nearby branches that fade in over a 21 m approach. When the chase camera swings to the side, a narrow fade follows the sight line to the rider through branches, trunks and boulders.

The [Blender generator](../art/scenery.py) bakes contact shading and material IDs into most props. For rocks it welds vertices along texture seams, shapes three variants and displaces the snow cap according to slope and exposure. The [Three.js materials](../src/snow/scenery/materials.ts) combine these masks with surface textures and fine procedural grain. Rock and bark normal maps add relief under changing light.

The local mesh and texture files come from Poly Haven’s [Boulder 01](https://polyhaven.com/a/boulder_01) by Rico Cilliers, [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) by Rob Tuytel and [Wood Table 001](https://polyhaven.com/a/wood_table_001) by Dimitrios Savva and Rico Cilliers. All three are [CC0](https://polyhaven.com/license). The game loads the simplified geometry and resized maps from the same site as the code.

The piste accumulates snow at the feet of trees and boulders. Packed tracks reduce the fine relief and sparkle. Filtering the distant ripple normals helps avoid shimmer during turns. Short splinters, broken planks and snow clumps settle against the tracked snow surface.

## Draw distance and streaming

[Watch the downhill run](draw-distance.mp4) at 24 frames per second. The clip uses two fixed simulation updates per recorded frame and a short right turn beyond the first lift.

The [course streamer](../src/snow/scenery/visibility.ts) starts building 72 m sections 360 m ahead and keeps 24 m behind the rider for camera clearance. A normal frame builds ten rows of the next mesh. A restart or a large jump completes any sections inside the visible range immediately. Adjacent sections use the same obstacle placements to compute snow heights and contact shading along their common edge.

| Scenery | Fade begins | Fade ends |
| --- | ---: | ---: |
| Terrain | 234 m | 300 m |
| Mature spruces, lift, lodges and course markers | 221 m | 280 m |
| Birches and broken trunks | 132 m | 205 m |
| Main rocks | 106 m | 178 m |
| Low spruces beneath the lift | 85 m | 152 m |

Distances are measured along the course. Bends, intervening slopes, trees and haze limit what the camera can see. The near and distant spruce meshes use the same crown vertices and texture coordinates. Extra boughs emerge along the needle texture between 48 and 27 m on a direct approach. Side passes also account for lateral separation.

[Compare shadows before and after the fix](shadow-pass.mp4). The two clips start at 82 m and 162 m. Each pair uses the same skier, steering inputs, clear sky and fixed golden-hour sun. Watch the snow to the left of the skier near the fence, then the lift crossing by the lodge.

The [shadow camera](../src/snow/rendering/shadows.ts) follows the mean slope 26 m ahead. It moves in whole shadow texels along the light’s two image axes. The primary spruce silhouette casts at both detail levels, and camera cutaways leave the shadow intact. Scenery can cast across the piste from 100 m ahead of the rider, tapering off by 134 m. On the snow, shadows fade between 45 and 78 m from the camera and near the map edges. This extra coverage keeps the low sun from clipping long shadows under the lift.

## Renderer decisions and implementation

1. **Share the scene across backends.** [Three.js's renderer guide](https://threejs.org/manual/pages/webgpurenderer) explains the incompatibility of GLSL shader hooks with the new renderer. We replaced all such hooks with TSL materials. The same nodes compile for WebGPU and WebGL 2. Await renderer initialization and inspect the active backend before enabling the heavier effects. [WebKit shipped WebGPU in Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/). [WebGPU requires a secure context](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API), so a LAN test over plain HTTP will usually take the fallback path. Both paths also require a working graphics adapter.
2. **Build for the chase camera.** The editable Blender scene uses metre-scale geometry. It includes beveled runner mounts, helical springs, ski spindles, tail light segments, a rubber track, gable framing, and displaced granite. Static scenery uses vertex colours. The [Blender glTF exporter](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html) produces the binary file consumed by [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html). Light and material tuning happens in the browser. [Instanced meshes](https://threejs.org/docs/pages/InstancedMesh.html) reuse geometry for trees, markers, lodges, lift cabins, and debris. Three tree silhouettes use curved intersecting surfaces up close with solid trunks, then fewer surfaces in the distance.
3. **Use different surface responses.** [Physical node materials](https://threejs.org/docs/pages/MeshPhysicalNodeMaterial.html) let the bodywork, windshield, and suspension respond differently to light. Snow buildup raises roughness and reduces the metallic contribution. The finish samples the sky for reflections with an approximate moving treeline on glass. The slope combines world-space grain at several scales with grooved packed snow, rougher banks, sparkle, contact darkening, and tracks. See [finish.ts](../src/snow/rider/finish.ts) and [snowMaterial.ts](../src/snow/surface/snowMaterial.ts).
4. **Give light depth.** The render uses a directional sun, blue hemispheric fill, filtered shadows, directional haze, and ACES filmic tone mapping. On mobile WebGL 2, explicit depth comparisons and bilinear filtering fixed a fully shadowed piste seen in the simulator. The [WebGPU render pipeline](https://threejs.org/manual/pages/webgpu-postprocessing.html) adds highlight bloom at [reduced resolution](https://threejs.org/docs/pages/BloomNode.html) and a subtle vignette. Desktop WebGPU also reconstructs normals from scene depth for [half-resolution ground-truth ambient occlusion](https://threejs.org/docs/pages/GTAONode.html).
5. **Spend mobile bandwidth selectively.** Apple's [GPU architecture talk](https://developer.apple.com/videos/play/wwdc2020/10602/) explains why storing and sampling intermediate targets is expensive. Mobile uses a 1536² shadow map, a 1.75 pixel ratio ceiling, 26% linear resolution for bloom, and skips screen-space AO. It preserves contact shading, snow effects, and shadows. Frame time controls internal resolution independently of pointer coordinates and simulation steps. `?lite` disables the extra screen-space pipeline for comparison.
6. **Tie effects to motion.** [The simulation](../src/snow/physics/sled.ts) samples the same major slope geometry used by the mesh. Fixed 120 Hz steps resolve projected gravity, drag, limited grip, braking, ballistic motion, and lateral collision corrections. The runners push loose snow aside, adding resistance as they move fresh material. Small surface ripples and tree drifts are visual detail. The snowmobile gets a low-speed assist over uphill lips. Launches and impacts change the camera and spray. Each 72 m section is reproducible and sections behind the camera are released.

## Snow interaction update

[Glide](glide.jpg) · [Reversing a turn](carve.jpg) · [Braking on mobile WebKit](braking.jpg)

- **Handling.** Steering changes the runners’ heading. A capped lateral force turns the actual velocity. Relative slip, braking and powder depth take energy out of the slide. Snow near the banks and windblown patches on the trail share the same depth function in the terrain and the grip calculation. When the snowmobile changes direction, the outside runner carries more load. Two surface samples move the front skis and deform the springs visually. The body still uses a single ground constraint.
- **Depth and drag.** The piste carries roughly 9–20 cm of snow on a firm base. Each 120 Hz step sweeps the contact areas for the selected ride through a [24 × 20 m moving field](../src/snow/surface/wake.ts). One channel records the pressed depth and the other records loose snow along the edges. The ski pushes some material aside, with lateral slip favouring one side. A second pass can move that ridge again. The displaced volume per metre increases drag and changes the runner hiss. Going over a packed groove encounters less resistance. Marks stop in the air.
- **Surface shape.** A [moving section of finer geometry](../src/snow/surface/surface.ts) replaces the closest 18 m of ground. In the centre of the piste the vertex spacing drops from 36 × 50 cm to about 7 × 8 cm. The snow shader raises the banks, lowers the grooves and samples the neighbouring heights to light the slopes. Compression changes the tint and roughness of the snow. A separate shadow plane is no longer needed.
- **Fragments and spray.** [Small pieces of snow](../src/snow/particles/clumps.ts) roll off the skis, fall under gravity and settle on the displaced surface. Each ski also throws its own stream of grains and slower drifting powder. A glide sheds sparse crystals. A skid throws a wider fan to the outside.
- **Limits.** The field moves with the snowmobile and discards distant tracks. The powder model approximates compression and lateral transport. Runner spray is visual. Clumps released from the trees can add loose snow to the active field.
- **Light.** [Moving cloud shadows](../src/snow/atmosphere/cloudShadows.ts) travel in world coordinates. The same wind drives the flags, treetops and blowing snow. The brake lamp colours nearby powder. The full WebGPU pipeline samples scene depth along rays toward the projected sun, so trees and moving gondolas interrupt the light shafts. WebGL 2 retains the cloud shadows and brake reflection.

## Powder and particle research

[Watch the run](powder-run.mp4) in a portrait Chrome viewport. The silent capture advances the game at fixed time intervals to show the motion. The performance numbers below come from separate real-time runs.

### Where the spray goes

[Komissarov’s work on side-slipping](https://link.springer.com/article/10.1007/s12283-021-00340-7) describes the cutting action of an edge moving across snow. Here each runner reports its own load, slip, displaced cross-section and local powder depth. The [launch model](../src/snow/particles/spray.ts) uses them to set the speed, direction and quantity of spray. This is an approximation for the snowmobile. The coefficients are tuned for the camera and have not been calibrated against physical measurements.

[Optical Properties of Blowing Snow](https://www.cambridge.org/core/journals/journal-of-glaciology/article/optical-properties-of-blowing-snow/AA274EC9138CD78CE33480E56A234C8E) distinguishes bouncing grains near the ground from material that stays in suspension. [Disney’s material point research](https://www.disneyanimation.com/publications/a-material-point-method-for-snow-simulation/) shows the importance of cohesion and compression. The game approximates these behaviours with three separate effects.

- Dense clumps tumble, can rebound once, and settle against the grooves. The [Blender generator](../art/spindrift.py) fuses 19 overlapping grains, roughens their surface, then reduces the mesh for instancing.
- [Fine grains](../src/snow/particles/crystals.ts) follow short arcs. A local height texture sampled from the piste plus the changing wake gives the landing height under each grain. The shader estimates the time of the descending intersection at the current horizontal location. A brief second hop, drag, speed-dependent streaks and highlights break up the fan.
- [Suspended powder](../src/snow/particles/mist.ts) starts as a low sheet and a longer-lived layer. Smaller eddies and the shared wind pull it across the trail while denser material falls back. The Blender script integrates 16 procedural density fields using [Blender noise](https://docs.blender.org/api/current/mathutils.noise.html). The renderer animates these projections and shades them with the sun, tree shadows and brake lamp. A full three-dimensional material point solve and multiple scattering remain outside this model.

### Cost on a phone

The launch history is a 16 KiB circular texture. A WebGPU compute pass writes two [Three.js storage buffers](https://threejs.org/docs/pages/StorageBufferNode.html) that the sprite renderer consumes directly. The upper limits are 12,288 grain slots on touch devices and 20,480 on desktop. WebGL 2 evaluates the same trajectory in the vertex stage across 6,144 slots. Speed and slip determine how many are visible.

The full WebGPU path uses [depth-faded off-screen particles](https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-23-high-speed-screen-particles). Fine grains stay at scene resolution. Only the wide, translucent dust layer runs at reduced resolution, 61% on each axis for phones and 75% for desktop. The shader samples scene depth to soften intersections with the snowmobile and trees. The WebGL 2 and lite paths use a surface-clearance fade with normal depth testing. This split keeps the extra render target off the fallback path and limits bandwidth on [tile-based GPUs](https://developer.apple.com/documentation/metal/tailor-your-apps-for-apple-gpus-and-tile-based-deferred-rendering).

## Wind and tree contact

[Watch a branch brush](wind-run.mp4) on the opening traverse. This silent clip uses a fixed frame interval in a portrait Chrome viewport. The handoff between the low branches, the powder cloud and the old sled is easiest to see around four seconds.

The Wind setting controls the [wind field](../src/snow/atmosphere/wind.ts) across the pass. Variable keeps the original moving gusts. Steady left and Steady right apply a 6.5 m/s crosswind in the open. Trees still shelter the leeward side. Calm removes ambient wind while the snowmobile can still kick up snow. On a 2 m grid around the snowmobile, each spruce reduces near-ground wind over a wider region on its downwind side. The shelter weakens with height. Exposed crowns bend with spring damping, outer branches flex more than the trunk, and a strong gust can shake stored snow loose. Each tree has a finite supply that recovers slowly.

[Windblown snow](../src/snow/particles/flurries.ts), falling flakes, the runner plume, flags and wind sound use the local wind speed. Loose snow on ridges moves downwind at 12 Hz. The compressed part of the track stays in place. A small lateral force moves the snowmobile more in the air than on the snow.

A glancing pass gives a short rustle, shakes the lower crown and brushes powder onto the near side of the chassis. A trunk impact can shake a higher tier and changes the snowmobile’s direction. While suspended powder drifts away, larger clumps tumble to the ground. Those in the active snow window can refill part of a groove. The canopy contact area, stored snow and chassis coverage are approximations. Individual needles do not participate in collision detection.

## Measured browser runs

Built with Three.js 0.188.0. Run `npm run build` and `CHROME_CHANNEL=chrome npm run bench -- --carve --blizzard` on a Mac with Chrome and Playwright WebKit. This sample ran on an Apple M3 in Blizzard with Variable wind and the default day cycle. Each browser ran for 10 seconds with seven alternating steering inputs and a brake application. The script excludes the first 1.5 seconds and measures requestAnimationFrame intervals.

| Browser on Mac | Backend | Drawing buffer | Median | 95th percentile |
| --- | --- | --- | --- | --- |
| Chrome | WebGPU | 1440 × 900 | 16.7 ms | 16.8 ms |
| WebKit, touch viewport | WebGPU | 703 × 1365 | 17 ms | 17 ms |
| WebKit, touch viewport | Forced WebGL 2 | 703 × 1365 | 17 ms | 20 ms |

All three runs held their starting resolution. In earlier runs, both WebKit backends have sometimes reduced the drawing buffer during turns. These are short browser frame intervals, with no direct measurement of GPU execution time, sustained heat, battery consumption, or physical iPhone frame rate. Safari in the iPhone 17 simulator selected WebGL 2. Both automated browser interaction tests passed under a project subpath. Fifty-eight tests cover weather transitions, wind overrides, lightning timing, clock speed and rollover, sun and moon movement, snowmobile power and steering, scenery exports, cable alignment, flag response, forest variation, lift clearance, distance transitions, streaming, cloud transport and lighting, texture generation, rider poses, handling, landings, breakage, continuous collision response, load transfer, drag, snow displacement, spray asymmetry, wind drift, particle lifetime, wind shelter, branch contact, loose snow transport, reset and wake continuity.

The production folder is about 10.1 MB before HTTP compression. The generated JS bundle is about 1,040 kB minified and 297 kB gzipped. It triggers Vite's chunk-size warning. The application opens directly into the 3D scene, so splitting code should be evaluated against first visible frame time.

## Next decisions for the iPhone app

- **Establish a physical baseline first.** On a recent and an older supported iPhone, test HTTPS Safari in portrait and landscape. Compare the default, lite, and forced fallback URLs over the same ten-minute sequence. Log cold start, 95th percentile frame intervals, drops in drawing-buffer size, and temperature changes. Repeat after screen lock, backgrounding, and audio interruption. Use 16.7 ms as a 60 fps target and 33.3 ms for a steady 30 fps tier.
- **Evaluate a native shell with the same build.** Start a separate [WKWebView](https://developer.apple.com/documentation/webkit/wkwebview) experiment. Check the actual adapter, secure origin, texture loading, safe areas, input, audio resumption, and device loss for each intended distribution model. Safari results alone cannot guarantee embedded behavior. Profile an actual device with [Apple's Metal performance tools](https://developer.apple.com/documentation/xcode/analyzing-the-performance-of-your-metal-app) before committing to a renderer rewrite.
- **Increase realism where the camera exposes shortcuts.** The distant peaks still use a panorama. Close branches can reveal the cutout technique, reflections use an approximate environment, and the snowmobile uses a single ground constraint with articulated visual suspension. The next high-value experiments are a separate parallax ridge and independent contact forces at the four runner probes with measured spring and damper rates. Compare the same corners, stops, and jumps before adding game modes.
- **Measure memory before enlarging the forest.** Compressed download size understates decoded texture memory. If profiling shows texture pressure, test [KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html) with an alpha-preserving texture and compare needle detail, transcode cost, and resident memory. If performance degrades with fill rate, reduce bloom and internal resolution before reducing steering or physics frequency.
