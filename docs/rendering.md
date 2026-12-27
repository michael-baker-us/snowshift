# Frostline Pass rendering study

[Initial WebGL prototype](first-pass.jpg) · [Revised WebGPU render](frostline.jpg) · [iPhone simulator fallback](iphone-simulator.jpg)

## What changed the picture

The [Thunder Passage showcase](https://www.reddit.com/r/vibecoding/comments/1yq3ahs/thunder_passage_threejs_webgpu_gpt_63_astra/) establishes an atmospheric target. It doesn't establish the author's exact lighting techniques, performance on phones, or how much of the result comes from the graphics API. The comparisons above include changes to art, materials, camera, and rendering. For a closer comparison of the APIs alone, load the same build with `?lite&stats` and `?webgl&stats` on the same device.

The most visible gains came from getting snow, forest silhouettes, glass, and distant terrain to agree on the direction and colour of the light. A red brake lamp against a cold sky, footprints of the runners, and powder that changes with grip also help communicate mass. WebGPU makes the extra image processing available in this build.

## Snowmobile

[The snowmobile](snowmobile.jpg) replaces the [earlier racing pod](chalet.jpg). The [Blender model](../art/model.py) exports the chassis, steering yoke, ski, track lug and wheel spokes separately. The [vehicle rig](../src/snowmobile.js) moves both hand targets with the handlebar pivot. Belt travel drives the repeating paddles, wheel spokes and paired tread marks. The chassis follows a single ground constraint, with independent height sampling at each front ski.

Throttle applies power during ground contact. Powder and slip reduce traction. The brake overrides motor thrust. The two front skis and rear belt stamp the snow separately. The particle launch buffer alternates between the skis and the rear idler to stay within the existing mobile particle budget. Earlier clips and [the previous WebGL 2 capture](sled-mobile.jpg) show the retired vehicle.

## Scenery and surface detail

[Under the lift on WebGPU](lift.jpg) · [Snowmobile in WebKit on WebGL 2](snowmobile-mobile.jpg) · [Snowboard spray on WebGPU](board-turn.jpg)

The lift runs on two cables with a 38 m span and 52 cm of sag at midspan. Each moving hanger follows the same curve used to build the cable. The cabins pivot in the wind. On the lodge, the windows emit light and chimney smoke follows the wind field that drives the flags and drifting powder.

[Blender scenery](../art/scenery.py) bakes short-range occlusion into vertex colors. Surface IDs select timber, packed snow, metal, glazing, lights, paint, granite, and fabric. This keeps a multi-material cabin in a single instanced draw. The [material shaders](../src/materials.js) reuse one seeded 256 × 256 detail texture for fine relief, grain, and weathering. The canopy and lift glazing approximate reflections with the mountain panorama and tree atlas. The nearby branches combine solid wood with layered, curved needle textures. Distant trees use a single curved sheet.

The piste accumulates snow at the feet of trees and boulders. Packed tracks reduce the fine relief and sparkle. Filtering the distant ripple normals helps avoid shimmer during turns. Short splinters, broken planks and snow clumps settle against the tracked snow surface.

## Renderer decisions and implementation

1. **Share the scene across backends.** [Three.js's renderer guide](https://threejs.org/manual/pages/webgpurenderer) explains the incompatibility of GLSL shader hooks with the new renderer. We replaced all such hooks with TSL materials. The same nodes compile for WebGPU and WebGL 2. Await renderer initialization and inspect the active backend before enabling the heavier effects. [WebKit shipped WebGPU in Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/). [WebGPU requires a secure context](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API), so a LAN test over plain HTTP will usually take the fallback path. Both paths also require a working graphics adapter.
2. **Build for the chase camera.** The editable Blender scene uses metre-scale geometry. It includes beveled runner mounts, helical springs, ski spindles, tail light segments, a rubber track, gable framing, and displaced granite. Static scenery uses vertex colours. The [Blender glTF exporter](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html) produces the binary file consumed by [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html). Light and material tuning happens in the browser. [Instanced meshes](https://threejs.org/docs/pages/InstancedMesh.html) reuse geometry for trees, markers, lodges, lift cabins, and debris. Three tree silhouettes use curved intersecting surfaces up close with solid trunks, then fewer surfaces in the distance.
3. **Use different surface responses.** [Physical node materials](https://threejs.org/docs/pages/MeshPhysicalNodeMaterial.html) let the bodywork, windshield, and suspension respond differently to light. Snow buildup raises roughness and reduces the metallic contribution. The finish samples the sky for reflections with an approximate moving treeline on glass. The slope combines world-space grain at several scales with grooved packed snow, rougher banks, sparkle, contact darkening, and tracks. See [finish.js](../src/finish.js) and [snow.js](../src/snow.js).
4. **Give light depth.** The render uses a directional sun, blue hemispheric fill, filtered shadows, directional haze, and ACES filmic tone mapping. On mobile WebGL 2, explicit depth comparisons and bilinear filtering fixed a fully shadowed piste seen in the simulator. The [WebGPU render pipeline](https://threejs.org/manual/pages/webgpu-postprocessing.html) adds highlight bloom at [reduced resolution](https://threejs.org/docs/pages/BloomNode.html) and a subtle vignette. Desktop WebGPU also reconstructs normals from scene depth for [half-resolution ground-truth ambient occlusion](https://threejs.org/docs/pages/GTAONode.html).
5. **Spend mobile bandwidth selectively.** Apple's [GPU architecture talk](https://developer.apple.com/videos/play/wwdc2020/10602/) explains why storing and sampling intermediate targets is expensive. Mobile uses a 1536² shadow map, a 1.75 pixel ratio ceiling, 28% linear resolution for bloom, and skips screen-space AO. It preserves contact shading, snow effects, and shadows. Frame time controls internal resolution independently of pointer coordinates and simulation steps. `?lite` disables the extra screen-space pipeline for comparison.
6. **Tie effects to motion.** [The simulation](../src/pass.js) samples the same major slope geometry used by the mesh. Fixed 120 Hz steps resolve projected gravity, drag, limited grip, braking, ballistic motion, and lateral collision corrections. The runners push loose snow aside, adding resistance as they move fresh material. Small surface ripples and tree drifts are visual detail. The snowmobile gets a low-speed assist over uphill lips. Launches and impacts change the camera and spray. Each 72 m section is reproducible and sections behind the camera are released.

## Snow interaction update

[Glide](glide.jpg) · [Reversing a turn](carve.jpg) · [Braking on mobile WebKit](braking.jpg)

- **Handling.** Steering changes the runners’ heading. A capped lateral force turns the actual velocity. Relative slip, braking and powder depth take energy out of the slide. Snow near the banks and windblown patches on the trail share the same depth function in the terrain and the grip calculation. When the snowmobile changes direction, the outside runner carries more load. Two surface samples move the front skis and deform the springs visually. The body still uses a single ground constraint.
- **Depth and drag.** The piste carries roughly 9–20 cm of snow on a firm base. Each 120 Hz step sweeps the contact areas for the selected ride through a [24 × 20 m moving field](../src/wake.js). One channel records the pressed depth and the other records loose snow along the edges. The ski pushes some material aside, with lateral slip favouring one side. A second pass can move that ridge again. The displaced volume per metre increases drag and changes the runner hiss. Going over a packed groove encounters less resistance. Marks stop in the air.
- **Surface shape.** A [moving section of finer geometry](../src/surface.js) replaces the closest 18 m of ground. In the centre of the piste the vertex spacing drops from 36 × 50 cm to about 7 × 8 cm. The snow shader raises the banks, lowers the grooves and samples the neighbouring heights to light the slopes. Compression changes the tint and roughness of the snow. A separate shadow plane is no longer needed.
- **Fragments and spray.** [Small pieces of snow](../src/clumps.js) roll off the skis, fall under gravity and settle on the displaced surface. Each ski also throws its own stream of grains and slower drifting powder. A glide sheds sparse crystals. A skid throws a wider fan to the outside.
- **Limits.** The field moves with the snowmobile and discards distant tracks. The powder model approximates compression and lateral transport. Runner spray is visual. Clumps released from the trees can add loose snow to the active field.
- **Light.** [Moving cloud shadows](../src/weather.js) travel in world coordinates. The same wind drives the flags, treetops and blowing snow. The brake lamp colours nearby powder. The full WebGPU pipeline samples scene depth along rays toward the projected sun, so trees and moving gondolas interrupt the light shafts. WebGL 2 retains the cloud shadows and brake reflection.

## Powder and particle research

[Watch the run](powder-run.mp4) in a portrait Chrome viewport. The silent capture advances the game at fixed time intervals to show the motion. The performance numbers below come from separate real-time runs.

### Where the spray goes

[Komissarov’s work on side-slipping](https://link.springer.com/article/10.1007/s12283-021-00340-7) describes the cutting action of an edge moving across snow. Here each runner reports its own load, slip, displaced cross-section and local powder depth. The [launch model](../src/spray.js) uses them to set the speed, direction and quantity of spray. This is an approximation for the snowmobile. The coefficients are tuned for the camera and have not been calibrated against physical measurements.

[Optical Properties of Blowing Snow](https://www.cambridge.org/core/journals/journal-of-glaciology/article/optical-properties-of-blowing-snow/AA274EC9138CD78CE33480E56A234C8E) distinguishes bouncing grains near the ground from material that stays in suspension. [Disney’s material point research](https://www.disneyanimation.com/publications/a-material-point-method-for-snow-simulation/) shows the importance of cohesion and compression. The game approximates these behaviours with three separate effects.

- Dense clumps tumble, can rebound once, and settle against the grooves. The [Blender generator](../art/spindrift.py) fuses 19 overlapping grains, roughens their surface, then reduces the mesh for instancing.
- [Fine grains](../src/crystals.js) follow short arcs. A local height texture sampled from the piste plus the changing wake gives the landing height under each grain. The shader estimates the time of the descending intersection at the current horizontal location. A brief second hop, drag, speed-dependent streaks and highlights break up the fan.
- [Suspended powder](../src/mist.js) starts as a low sheet and a longer-lived layer. Smaller eddies and the shared wind pull it across the trail while denser material falls back. The Blender script integrates 16 procedural density fields using [Blender noise](https://docs.blender.org/api/current/mathutils.noise.html). The renderer animates these projections and shades them with the sun, tree shadows and brake lamp. A full three-dimensional material point solve and multiple scattering remain outside this model.

### Cost on a phone

The launch history is a 16 KiB circular texture. A WebGPU compute pass writes two [Three.js storage buffers](https://threejs.org/docs/pages/StorageBufferNode.html) that the sprite renderer consumes directly. The upper limits are 12,288 grain slots on touch devices and 20,480 on desktop. WebGL 2 evaluates the same trajectory in the vertex stage across 6,144 slots. Speed and slip determine how many are visible.

The full WebGPU path uses [depth-faded off-screen particles](https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-23-high-speed-screen-particles). Fine grains stay at scene resolution. Only the wide, translucent dust layer runs at reduced resolution, 61% on each axis for phones and 75% for desktop. The shader samples scene depth to soften intersections with the snowmobile and trees. The WebGL 2 and lite paths use a surface-clearance fade with normal depth testing. This split keeps the extra render target off the fallback path and limits bandwidth on [tile-based GPUs](https://developer.apple.com/documentation/metal/tailor-your-apps-for-apple-gpus-and-tile-based-deferred-rendering).

## Wind and tree contact

[Watch a branch brush](wind-run.mp4) on the opening traverse. This silent clip uses a fixed frame interval in a portrait Chrome viewport. The handoff between the low branches, the powder cloud and the old sled is easiest to see around four seconds.

The Wind setting controls the [wind field](../src/wind.js) across the pass. Variable keeps the original moving gusts. Steady left and Steady right apply a 6.5 m/s crosswind in the open. Trees still shelter the leeward side. Calm removes ambient wind while the snowmobile can still kick up snow. On a 2 m grid around the snowmobile, each spruce reduces near-ground wind over a wider region on its downwind side. The shelter weakens with height. Exposed crowns bend with spring damping, outer branches flex more than the trunk, and a strong gust can shake stored snow loose. Each tree has a finite supply that recovers slowly.

[Windblown snow](../src/flurries.js), falling flakes, the runner plume, flags and wind sound use the local wind speed. Loose snow on ridges moves downwind at 12 Hz. The compressed part of the track stays in place. A small lateral force moves the snowmobile more in the air than on the snow.

A glancing pass gives a short rustle, shakes the lower crown and brushes powder onto the near side of the chassis. A trunk impact can shake a higher tier and changes the snowmobile’s direction. While suspended powder drifts away, larger clumps tumble to the ground. Those in the active snow window can refill part of a groove. The canopy contact area, stored snow and chassis coverage are approximations. Individual needles do not participate in collision detection.

## Measured browser runs

Built with Three.js 0.188.0. Run `npm run build` and `CHROME_CHANNEL=chrome npm run bench -- --carve` on a Mac with Chrome and Playwright WebKit. This sample ran on an Apple M3. Each browser ran for 10 seconds with seven alternating steering inputs and a brake application. The script excludes the first 1.5 seconds and measures requestAnimationFrame intervals.

| Browser on Mac | Backend | Drawing buffer | Median | 95th percentile |
| --- | --- | --- | --- | --- |
| Chrome | WebGPU | 1440 × 900 | 16.7 ms | 16.7 ms |
| WebKit, touch viewport | WebGPU | 703 × 1365 | 17 ms | 17 ms |
| WebKit, touch viewport | Forced WebGL 2 | 703 × 1365 | 17 ms | 18 ms |

The internal resolution did not drop on these runs. These are short browser frame intervals, with no direct measurement of GPU execution time, sustained heat, battery consumption, or physical iPhone frame rate. Safari in the iPhone 17 simulator selected WebGL 2. Both automated browser interaction tests passed under a project subpath. Thirty-eight tests cover snowmobile power and steering, scenery exports, cable alignment, texture generation, rider poses, handling, landings, breakage, continuous collision response, load transfer, drag, snow displacement, spray asymmetry, wind drift, particle lifetime, wind shelter, branch contact, loose snow transport, reset and wake continuity.

The production folder is about 6.8 MB before HTTP compression. The generated JS bundle is about 1,014 kB minified and 286 kB gzipped. It triggers Vite's chunk-size warning. The application opens directly into the 3D scene, so splitting code should be evaluated against first visible frame time.

## Next decisions for the iPhone app

- **Establish a physical baseline first.** On a recent and an older supported iPhone, test HTTPS Safari in portrait and landscape. Compare the default, lite, and forced fallback URLs over the same ten-minute sequence. Log cold start, 95th percentile frame intervals, drops in drawing-buffer size, and temperature changes. Repeat after screen lock, backgrounding, and audio interruption. Use 16.7 ms as a 60 fps target and 33.3 ms for a steady 30 fps tier.
- **Evaluate a native shell with the same build.** Start a separate [WKWebView](https://developer.apple.com/documentation/webkit/wkwebview) experiment. Check the actual adapter, secure origin, texture loading, safe areas, input, audio resumption, and device loss for each intended distribution model. Safari results alone cannot guarantee embedded behavior. Profile an actual device with [Apple's Metal performance tools](https://developer.apple.com/documentation/xcode/analyzing-the-performance-of-your-metal-app) before committing to a renderer rewrite.
- **Increase realism where the camera exposes shortcuts.** The skyline is a static panorama. Close branches can reveal the cutout technique, reflections use an approximate environment, and the snowmobile uses a single ground constraint with articulated visual suspension. The next high-value experiments are near-field branch clusters, a separate parallax ridge, and independent contact forces at the four runner probes with measured spring and damper rates. Compare the same corners, stops, and jumps before adding game modes.
- **Measure memory before enlarging the forest.** Compressed download size understates decoded texture memory. If profiling shows texture pressure, test [KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html) with an alpha-preserving texture and compare needle detail, transcode cost, and resident memory. If performance degrades with fill rate, reduce bloom and internal resolution before reducing steering or physics frequency.
