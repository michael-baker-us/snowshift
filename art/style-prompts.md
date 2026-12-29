# Wildline scenery artwork

The original illustrations use the Wildline concept boards as ImageGen references. The course panoramas also use procedural terrain. The runtime uses WebP textures with transparency. The illustrated ridgeline sits behind the 3D terrain, and the individual tree crowns wrap around stems and bend with the wind. There is no image generation at runtime.

## Conifer atlas

The two rows are winter and summer. The three columns are Pixel art, Painterly and Miniature. Each 512 × 512 cell was exported individually. The newer village atlas replaces the original Miniature fir on snow courses.

- `src/assets/styles/pixel-fir.webp`
- `src/assets/styles/painterly-fir.webp`
- `src/assets/styles/miniature-fir.webp`

### Generation prompt

Use case: stylized-concept. Production game texture atlas for a 3D outdoor game, ONE TRANSPARENT PNG, landscape 3:2 ratio, with six isolated full-height fir trees in an EXACT evenly spaced 3-column 2-row layout. No ground, no shadows on the floor, no text, no backdrop, true transparent alpha. Each tree fills one equal tall cell centered EXACTLY at 16.67%, 50%, 83.33% horizontally, top row y 2 to 48%, bottom row y 52 to 98%. No tree crosses the half-height line or the vertical third divisions. Isolated silhouettes with breathing space, meticulously cut edges. Every tree is a single mature tall alpine fir with a visible short brown trunk, centered at its base. Natural irregular asymmetrical layers, small holes with transparency, high craftsmanship. Consistent daylight from upper left, saturated midtones and dark shadows. All six trees have similar height and width and each is in full view.
Use the first attached art board as style reference, with the same three columns. Use the second image as extra reference for summer trees. ONLY the tree assets.
TOP ROW: three WINTER evergreens with layered, wind-shaped boughs, irregular bright icy blue snow caps covering the upper sides of branches and deep dark blue-green needle undersides, warm light grazing left edges.
BOTTOM ROW: three SUMMER firs with forest green foliage, dark blue-green shadows and sun-kissed yellow-green canopy edges. No snow at all in bottom row.
LEFT COLUMN both seasons in exquisite low-resolution 16-bit pixel art with clearly stepped square pixels and clusters, deep rich blue shadows. CENTER COLUMN both seasons in premium painterly alpine ski travel poster style like the middle of reference 1: strong crisp hand-painted broad sweeping brush shapes, asymmetrical drooping layers, rough cut angular facets, graphic teal shadowed foliage, beautiful golden rimlight. RIGHT COLUMN both seasons in miniature model railway style, hyper-detailed macro of handmade dark green textured fuzzy flocked pine with a real wooden trunk and tiny branches, snowy in the top cell. Avoid clones and simple cone shapes. Individual trees isolated on alpha. No extra objects.

## Course landscapes

[Landscape selection](../src/snow/landscape.ts) chooses the backdrop, its projection, the tree atlas and the moving cloud deck together. Frostline Pass and Summit Park look across the same valley from different angles. Keep their texture sets identical so a direct level switch can reuse the scene. Glacier Run, Aurora Vale, Cinder Chute and Cloudbreak have their own ridge profiles. The illustrated skies load one panorama at a time.

Run `.venv/bin/python art/ranges.py` to build Original's four angular landscapes and `.venv/bin/python art/illustrated_ranges.py` to build the other thirteen textures. Both use NumPy and Pillow. [The illustrated generator](illustrated_ranges.py) shares the crest locations and angular projection with [the relief generator](ranges.py). Painterly follows the fall line with brush strokes. Miniature rounds the ridges and adds a textured snow mantle. Pixel art uses a seven-colour palette and a native grid for all five valleys. The other styles have separate mobile sizes. Poly uses [mesh ridges](../src/snow/atmosphere/polyRange.ts).

[Scenery shading](../src/snow/scenery/stylizedMaterials.ts) reads the same Blender attributes across styles. Only Original loads rock, timber and bark scans. [Pigment](../src/snow/scenery/pigment.ts) uses model coordinates to keep surface marks attached to moving props. Check the railings, banners and windshield at close range as well as the distant skyline.

## Alpine panorama

Saved as `src/assets/styles/alpine.webp` for Painterly on Frostline Pass and Summit Park. The mobile mip is `src/assets/mobile/styles/alpine.webp`.

### Generation prompt

Use case: stylized-concept. ONE very wide landscape, 3:1 ratio if possible, transparent-background mountain range layer for the distant alps in a 3D skiing game. Image 1 reference is the style guide. Reproduce the style of the middle panel only. Paint a magnificent distant continuous jagged alpine mountain range, in gorgeous vintage screenprinted alpine travel poster style, with many layered ridges sinking into luminous mist. Beautiful broad dry brush strokes, layered planes, vivid deep slate and rich cornflower blue shadow faces, the sun from upper left, pale warm buttery peach light on the snow caps. A bold elegant silhouette of varied scale. Peaks at x=23% and x=68% rising to near the top, serrated diagonally folded mountain slopes on both sides of a distant glacial valley at x=42% receding to pale hazy blue at the horizon. Fill the ENTIRE bottom edge, left and right edges with the continuing range. The bottom quarter fades into a continuous dusty blue foothill ridge. Entirely opaque mountains all the way down to the bottom edge. Make sure the mountains extend clear off the left and right edges, filling the width. Completely empty TRANSPARENT SKY above the jagged peaks, alpha cutout exactly at the summit line. Only the mountain range. NO text, no sun, sky, clouds, snowfield in foreground, buildings, trees, roads, skier, lift or any foreground. Single uninterrupted panoramic illustration. No frames, no borders, no panels.

## Moving cloud layers

The built-in ImageGen tool produced three stacked strips using the original skier board as a reference. The sky shader samples one strip per launch. Wind moves the texture, while sun and storm lighting are evaluated by the game.

- `src/assets/styles/pixel-clouds.webp`
- `src/assets/styles/painterly-clouds.webp`
- `src/assets/styles/miniature-clouds.webp`

### Generation prompt

Use case: game texture production. Reference: this is our original Wildline concept art. Extract and extend the gorgeous skies from the 3 panels into ONE SQUARE texture atlas. Precisely three equal-height panoramic strips STACKED VERTICALLY edge-to-edge, each strip width 3x its height. The top strip is the SKY ONLY from the left-hand pixel art panel, chunky deliberate 6px block steps, elaborate pixel clusters, lavender, blue, pink, peach. Middle strip is the SKY ONLY from the middle painted panel with those magnificent soaring, sweeping expressive warm golden-apricot backlit-cloud streaks across deep denim blue sky, visible hand-painted gouache brush strokes, lively diagonal composition, lots of rich color and texture, hooked clouds. Bottom strip is the SKY ONLY from the right hand photographic panel, cinematic deep blue stormy lavender cumulus and glowing apricot and rose broken clouds, macro diorama photography. Each strip varies in style but shares a deep blue upper atmosphere, glowing orange clouds on the lower left, and light peach horizon along bottom edge. Keep the beautiful contrast and color saturation of the original. Key lighting direction from camera left. Each sky fills its strip completely with down-to-horizon clouds. NO sun discs, NO sun, no glow spots (the engine will add a dynamic sun). Absolutely no land or other objects, no mountains, no trees, no ground, no skiers, no cables, no text, no outlines, no labels, no graphic marks, NO borders or gaps between the three strips. EXACT thirds, horizontal straight cuts at y=1/3 and y=2/3. Square aspect ratio, maximum resolution.

## Miniature snow course

Built-in ImageGen used the Miniature panel of the original Wildline ski concept as the reference for both transparent textures below. The Blender generator in [miniature.py](miniature.py) uses the exact UV layout of this atlas. Run `.venv/bin/python art/miniature.py` with Blender's `bpy` 4.3 module to rebuild `src/assets/miniature.glb`. Keep the image proportions and cell boundaries when re-encoding. The crowns occupy columns 6–529 and 542–945 in the 1536 × 1024 atlas. The upper right contains the chalet and the lower right contains the gondola. Windows, roof, trim and wall pieces use individual regions of these cells.

- The primary atlas is `src/assets/styles/miniature-village.webp` and the mobile version is `src/assets/mobile/styles/miniature-village.webp` (960 px wide).
- The mountain texture is `src/assets/styles/miniature-summits.webp` and the mobile version is `src/assets/mobile/styles/miniature-summits.webp` (1344 px wide).

### Village atlas prompt

Use case: stylized-concept. Asset type: texture atlas with true transparent alpha for a 3D ski game. Image 1 is our Wildline art reference, use this SAME exact handcrafted snowy miniature diorama aesthetic and the same designs of the log cabin, gondola, snow and trees as in the reference. Make ONE WIDE 3:2 landscape PNG divided into THREE equal-width INVISIBLE COLUMNS. 4 isolated objects total. Transparent margins and NO contact or overlapping between objects, no grid, no labels, no ground, no mountains, no background. Every object shown whole in focus, with exterior snowy details and exquisite photorealistic lighting, like studio macro product photographs of highly detailed real scale models under soft amber rim light and neutral ambient fill. Deep green needles under irregular soft puffy clumps of snowy flocking. NO blue cast.
LEFT THIRD (x 1 to 32 percent): one entire very tall densely branched alpine spruce, from tip near y=3% to foot at 97% of image height. Like the large tree to the left behind the cabin in the reference. Rounded snowy boughs dusted with fine glitter snow on top with gaps and a messy natural asymmetric silhouette, visible wood trunk.
MIDDLE THIRD (x 34 to 65 percent): second entire tall alpine fir, same height, narrower sparser with distinct airy broad drooping snowy branches that stand out from a visible trunk.
RIGHT THIRD (x 68 to 98 percent) TOP HALF: the front wall of the rustic chalet in the reference with a simple single peaked gable roof with very thick puffy uneven snow on top and a small frosty chimney to the right, rough brown timbers, a single central square warm glowing golden four pane window. Perfectly front-on orthographic facade facing us straight (for a game model), no perspective, no side visible, NO stairs, NO door, no floor, strictly fitted inside top right sixth.
RIGHT THIRD BOTTOM HALF: straight-on front elevation, centered in bottom right sixth, of the small rounded red gondola car in the reference. Vintage cherry red lower hull, thin dark window frames, dark gray rounded roof with snowy rim and no cable or support, curved transparent warm gray windows with two tiny scale passengers inside the windows like the reference. No logos, no text. Avoid including any sky, people outside the gondola, snow field, shadows on floor, UI or other assets.

### Mountain panorama prompt

Use case: photorealistic-natural. ONE ULTRA-WIDE transparent horizontal panorama cutout for the mountain ridgeline in our 3D winter sports game. Image 1 is the reference for our Wildline game. Recreate ONLY the majestic softly lit blue-violet alpine mountain peaks at the horizon of our reference and extend in both directions as a dramatic continuous Swiss Alps panorama. Long lens realistic photography of the ridges from high in a valley looking towards majestic craggy snowy mountains. Multiple staggered ranges retreating into glowing lavender atmospheric haze below a jagged silhouette of snowy peaks, textured folds of snow, luminous pastel pale rosy alpenglow from upper left, very deep atmospheric perspective. One dramatic and beautiful snowy pyramid peak JUST RIGHT OF CENTER x 53%, its summit at 12% from the top of the image, followed by a small cluster of lower pointed needle peaks x 63%, a valley directly to the left of it at x 46%. Other slightly smaller peaks across the width. Snowy ridgeline occupies upper third of the image. Foothills with dark hazy pine forests disappearing into pale mist in the bottom third. Rich muted violet-blue colors. Transparent empty sky above the mountain range, true alpha, clean cutout, the range CONTINUES OFF LEFT AND RIGHT EDGE of the image with no gaps. All the way down to the bottom edge must be filled, no transparency below the skyline. No foreground, no large trees or buildings, no ground, no people, no sky, no sun, no cables or other objects. Mountains only. Ultra wide 3:1 landscape.

## Surface rendering

The downhill slope uses a two-channel field for compressed and displaced snow. [Pixel art](../src/snow/snowArt.ts) samples a repeating 128 × 128 grid of hard-edged cells. [Painterly snow](../src/snow/paintedSnow.ts) samples a single 256 × 256 brush texture at three scales fixed to the slope. Mipmaps soften the bristle marks first, keeping broad strokes visible farther downhill. Only the selected style is compiled.

Miniature uses a layer of loose fibres over a compressible bed. [Batting](../src/snow/batting.ts) generates a repeating height and slope map, a crystal mask and sixteen clusters with translucent fringes. [The powder shader](../src/snow/miniatureSnow.ts) samples the pile at several scales. The main relief, shading and [raised tufts](../src/snow/flock.ts) share the same world coordinates. Moving the camera changes the highlights while each tuft stays planted.

The skier presses the fibres down in each groove. Snow pushed aside by the skis raises the tufts on both banks. A short lift just behind each edge depends on speed, displaced snow and braking or turning effort. The nearby tufts draw in one instanced batch over a ten-metre patch, with 112 × 112 slots on phones and 190 × 190 elsewhere. The edges fade before wrapping, and painted markings and glacier ice suppress the loose layer.

The powder receives a softened version of the sun shadow, with separate contact shadows for the boots and the gate. The crest of a fresh groove scatters more light than the compressed centre. [Crystals](../src/snow/particles/crystals.ts) leave a ski edge in small groups and separate in flight. The same launch equations run in WebGPU compute and the WebGL vertex fallback.

The chalet apron follows the walls in local space. The roof edge, window frames and gondola trim are part of the Blender meshes.

The implementation draws on the [SIGGRAPH talk on stable procedural sparkle](https://advances.realtimerendering.com/s2015/) and the idea of surface-attached marks in [OverCoat](https://studios.disneyresearch.com/wp-content/uploads/2019/03/OverCoat-An-Implicit-Canvas-for-3D-Painting.pdf). The game's implementation uses texture coordinates on the slope and its own lighting model.

## Poly

The [sky](../src/snow/atmosphere/polySky.ts) and [three mountain ranges](../src/snow/atmosphere/polyRange.ts) share the sun, wind, weather and clock with the slope. The far peaks catch warm light while the near spurs stay cool. All three layers share a single draw, ordered from far to near. Cloudbreak has a separate cloud inversion. Aurora Vale keeps its northern lights.

[Folded firs](../src/shared/polyPine.ts) share their silhouettes across viewing distances. [Stylized materials](../src/snow/scenery/stylizedMaterials.ts) read the Blender part IDs to pick out cabin lights, snow caps and gondola paint. [Snow facets](../src/snow/polySnow.ts) store two components of the face normal from an irregular triangular mesh. Sampling that tile twice in world coordinates keeps the faces in place as the piste streams in. Tilt the light and check that their brightness changes while the grooves and painted course lines stay readable.

The visual approach draws on [Game Developer’s guide to silhouettes and lighting](https://www.gamedeveloper.com/design/how-to-make-low-poly-look-good), [Campo Santo’s use of color to separate depth layers](https://projectfirewatch.com/cdn/FirewatchAudioTour.pdf#page=65) and [Pinwheel Studio’s notes on irregular terrain grids](https://www.pinwheelstud.io/post/low-poly-terrains-in-unity-and-how-to-make-them-look-good).

## Miniature rider

Run `.venv/bin/python art/figurine.py` from the repository root with Blender’s `bpy` 4.3 module. [The generator](figurine.py) keeps the snowboard kit and gloves from [the base rider](rider.py) and replaces the alpine clothing, helmet, lens, pack, boots, skis and poles. The snow course loads a single rider file, `src/assets/figurine.glb` in Miniature or `src/assets/rider.glb` in other styles.

Keep each mesh name and its local origin when changing a pattern. In Blender, positive Y points downhill and positive Z points up. Each leg changes from a closed tube into half of the seat above the thigh. In [the rig](../src/snow/rider.ts), both upper panels follow the pelvis while the gathering folds bend around the knees. [Miniature clothing](../src/snow/miniatureKit.ts) adds seeded fibres before skinning so the nap follows the player's coat and sleeves in the same draw. Ghosts and opponents use the same fit without those extra triangles.

Run `node --experimental-strip-types --test test/pose.test.ts` after a new export. Check the grip, pole clearance, boot alignment and waist seam in a tuck and a hard turn.

## Visual comparisons

For comparisons, use `?level=pass&rider=skier&style=painterly` in a clean portrait session at 440 × 880 CSS pixels. Start and hold forward for the first 20 m. Repeat with `style=poly`, `style=pixel` and `style=miniature`. Inspect another frame after the turn, including edge spray, tracks and pole flex. The view changes with speed, lighting and aspect ratio.

## Menu captures

The course posters in `public/scenes/painterly/`, `public/scenes/pixel/`, `public/scenes/miniature/` and `public/scenes/poly/` come from the running game. Rebuild them with `npm run build` followed by `npm run bake:styles` and then run `npm run bake:styles -- vista` and build again to include the new captures. Set `CHROME_CHANNEL=chrome` to use installed Chrome.

All styles share the [Isometric camera](../src/shared/isometric.ts). Menu shots for this view live under `public/scenes/isometric/<style>/`. Use `npm run bake:styles -- all poly` for both views of Poly, or `npm run bake:styles -- all all isometric` for just the overhead shots across all destinations.

Avalanche is excluded from free-roam captures. Build with `npm run build -- --mode competition` before running `npm run bake:styles -- avalanche` to update its briefing art.

Use `npm run bake:styles -- pass` to recapture only Frostline Pass. The script holds forward on the open mountain for the same duration in all five styles, including Original. The portrait and landscape views feed the full-screen comparison. The mountain and art pickers use the smaller tiles.
