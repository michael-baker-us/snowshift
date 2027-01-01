# Security and privacy

## Reporting a vulnerability

Check [Snowshift’s Security tab](https://github.com/michael-baker-us/snowshift/security). If **Report a vulnerability** is available, use it to send reproduction steps, affected revision, browser and impact privately.

If that option is absent, no private reporting address is published here. [Ask for a private contact](https://github.com/michael-baker-us/snowshift/issues/new) without disclosing technical details. Wait for a private channel before sharing the report. Remove credentials, personal information and unrelated logs from attachments. See [GitHub’s reporting guidance](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability).

## Browser data

Snowshift is a static site. It has no accounts, server-side score service, advertising or analytics integration. The browser requests code, models, textures, fonts and sound from the site origin. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) logs visitor IP addresses for security.

- Local storage remembers choices such as rider, color, sound, controls, weather, camera, style and local trial results. Keys include `snowshift.` and legacy `wildline.` and `downhill.` prefixes.
- Session storage records a loading marker for interrupted mobile starts. The recovery check uses a two-minute window.
- Ride URLs can contain selected settings. Review links before sharing. Browser history and server logs can contain query strings.
- Clearing site data removes saved times and preferences. Other projects on the same origin can share that storage. Avoid storing secrets there.

Device and browser hints guide local rendering decisions. Sound uses Web Audio playback. Photo mode hides the interface. Neither feature requests microphone, camera or location access.

## Contributor precautions

Keep tokens, signing files and local settings out of Git, browser code and build output. Treat all client configuration as public. Run the Vite server on localhost unless you need a trusted LAN. Inspect unfamiliar scripts and Blender files before execution. The optional audio builder downloads Freesound previews and verifies their hashes. See [release checks](docs/releasing.md) for distribution safeguards.
