# Rider art and sound

## Recordings in Snowshift

The game ships seven short cuts from these five [CC0](https://creativecommons.org/publicdomain/zero/1.0/) recordings. The source links and creators also ship in [licenses.txt](../public/licenses.txt).

| Source | Use |
| --- | --- |
| Nox_Sound · [Snowboard slide 01](https://freesound.org/people/Nox_Sound/sounds/612665/) | Base running over packed snow. The skis play separate passes weighted by the load under each foot. |
| Nox_Sound · [Snowboard slide 04](https://freesound.org/people/Nox_Sound/sounds/612662/) | Edge sliding sideways. The board runs lower and the ice raises the pitch. |
| cribbler · [Ski passby](https://freesound.org/people/cribbler/sounds/592379/) | A brief rush when the edge breaks loose. |
| Elements-Library · [Hard Impact on Snow](https://freesound.org/people/Elements-Library/sounds/683786/) | A soft touchdown and a heavy impact, selected by landing force. |
| kyles · [Snowmobile](https://freesound.org/people/kyles/sounds/450943/) | Two engine sections for coasting and pulling under load. |

[The mixer](../src/snow/audio/audio.ts) follows the suspension, speed, wind and contact state. The [recorded layers](../src/snow/audio/foley.ts) share one mono FLAC decoded after sound is enabled and a ride starts. Web Audio places the recordings in stereo. Synthesized layers also cover a cold start, a network failure or an unavailable decoder. No third-party service is contacted during play.

### Slow starts

[Shuffle audio](../src/snow/audio/shuffle.ts) follows the binding motion. Skis alternate between sliding and loading the snow. A board brushes across the surface while flat and compresses snow as it rocks onto either end. The recording blends with a loop of soft, overlapping grains. Ice reduces the crunch. Both layers fade into the normal glide by 3.8 m/s (8.5 mph).

[Research on snow footstep synthesis](https://www.lucaturchet.it/PUBLIC_DOWNLOADS/publications/conferences/Physically_based_sound_synthesis_and_control_of_footsteps_sounds.pdf#page=3) informed the pressure response. The mixer follows [MDN’s gain smoothing guidance](https://developer.mozilla.org/en-US/docs/Web/API/GainNode) when changing volume. It reserves landing sounds for impacts.

Run `npm run bench:audio` with Playwright WebKit and Chromium installed. Use `CHROME_CHANNEL=chrome` to select a local Chrome installation. The check renders seven seconds of slow movement at 0.49 m/s (1.1 mph) with and without recordings. It compares the loudest 10 ms of mono audio with the median 10 ms level. A second check catches an inaudible shuffle.

### Rebuild the bank

The normal web build uses the checked-in bank. To change the cuts, use a separate environment from Blender. The following versions were used for this bank.

```sh
python3.11 -m venv /tmp/wildline-foley-venv
/tmp/wildline-foley-venv/bin/pip install numpy==2.4.6 scipy==1.17.1 soundfile==0.14.0
/tmp/wildline-foley-venv/bin/python art/foley.py
```

[The builder](../art/foley.py) caches the HQ previews under `~/.cache/wildline-foley` or a directory passed as its first argument. It checks the source digests, trims, downmixes, resamples, filters and limits each excerpt. It crossfades the ends of the four loops. Listen across each seam before changing the in and out points. Keep the gap after each sound and update the region times in `src/snow/audio/foley.ts` from the printed table if the lengths change.

[SoundFile](https://github.com/bastibe/python-soundfile) handles the audio files and [SciPy](https://docs.scipy.org/doc/scipy/reference/signal.html) processes the samples. [Audacity](https://www.audacityteam.org/) is useful for auditioning new cuts and locating speech or clicks. Test slow glides, skids, takeoff, grabs, soft and hard landings, and a throttle lift on both speakers and headphones.

## Models and tools

The game uses original [Blender](https://www.blender.org/) models. The rider and gear share named anchors for boots, wrists, bindings, steering and suspension. Keep the mesh origins and the vertex colors used by the five styles. After export, [glTF Transform](https://gltf-transform.dev/) and [meshoptimizer](https://github.com/zeux/meshoptimizer) compress the GLBs after the packer rounds coordinates by at most 3.82 micrometres per axis and normals to a step of 1/8192. Parts with a face that would collapse or flip retain their original coordinates. The packer verifies the decoded attributes against the prepared mesh before replacing the file. Follow the [rebuild steps](development.md#rebuild-the-models) and check both chase and isometric views.

### Options for future equipment

These downloads were evaluated as alternatives. None are bundled with the game.

| Candidate | Where it could help |
| --- | --- |
| [MPFB for Blender](https://extensions.blender.org/add-ons/mpfb/) | Generate a human base for alternative rider proportions. Refit the jacket and test the full tuck and grab before changing the skeleton. Check the licenses of any additional clothing. |
| [Skis and poles · Grab3D](https://grab3d.com/models/sports/skis/) | CC0 set for a lodge rack or a comparison of binding proportions. The listing specifies 11,954 triangles and 2K textures. |
| [Snowboard · Geldvillager](https://poly.pizza/m/sMbO7OqgNX) | CC0 board in glTF or FBX for a spare deck or a new Poly silhouette. Match edge width and boot stance to the physics model. |
| [Trail snowmobile · tevy](https://tevy.dev/models/snowmobile) | CC0 two-seat machine with three detail levels. The full model is listed at 2.4 MB. A separate touring variant would need grip, steering and track pivots matched to Snowshift. |
