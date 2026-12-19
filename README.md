# Solstice — Sunrise, Sunset & Solar-Lunar Cycle Observatory

**Solstice** is a desktop and web astronomy dashboard that displays today's sunrise and sunset times, a real-time interactive world map of the solar/lunar cycle, and an unbounded rolling forecast you can step through or animate infinitely.

![Solstice Dark Mode](docs/screenshots/solstice-dark.png)

## Features

- **Current & Selected Day Solar Breakdown**
  - Sunrise and sunset times with compass bearings/azimuths (`° ESE` / `° WSW`), Civil Dawn & Dusk, Nautical Dawn & Dusk, and Morning & Evening Golden Hours.
  - **24h Solar Elevation Arc** plotting the Sun's altitude curve above and below the horizon with live/scrubbed position tracking.
  - Daylight duration with day-over-day change (`+` / `-` seconds), Solar Noon peak altitude, and automatic **24h Midnight Sun** / **Polar Night** handling at high latitudes.
  - **Lunar Cycle Card** with phase-accurate Moon rendering, illumination percentage, Moonrise/Moonset times, and local Moon altitude/direction.
- **Interactive Global Solar & Lunar Cycle Map**
  - Offline vector world map built with `d3-geo` and `world-atlas` (`countries-110m`).
  - Multi-band spherical **Day / Civil / Nautical / Astronomical / Deep Night** terminator centered on the antisolar point.
  - Live **Subsolar (SUN)** and **Sublunar (MOON)** zenith markers with antimeridian-split 24-hour ground tracks.
  - Click anywhere on Earth to drop an observer pin, search global cities (curated presets + worldwide Open-Meteo geocoding), or snap to browser geolocation (**My Location**).
  - Toggleable **24h Tracks**, **Twilight Bands**, and **Grid** (graticule, Equator, Tropics of Cancer & Capricorn).
- **Arbitrary Date Selection & Infinite Day Cycling**
  - Jump to any past or future calendar date via the header date picker.
  - Step infinitely backward or forward day-by-day using the `←` / `→` buttons, `ArrowLeft` / `ArrowRight` keyboard shortcuts, or the rolling 8-day forecast strip's **Prev 7d** / **Next 7d** buttons.
  - Continuous animation modes: **Play 24h** (animates smoothly through hours and rolls across midnight into subsequent days) and **Cycle Days** (steps continuously across calendar days at `1x`, `4x`, or `12x` speed).
- **System-Default Light & Dark Themes**
  - Defaults to your OS `prefers-color-scheme` (**System**) with live switching and manual **Light** / **Dark** overrides persisted in `localStorage`.
- **Standalone Desktop Executable**
  - Packaged with **Tauri v2** into a self-contained native binary (`dist-app/solstice` on Linux) with GitHub Actions workflows for cross-platform releases.

## Screenshots

### Light Theme

![Solstice Light Mode](docs/screenshots/solstice-light.png)

### Arbitrary Date & Global Cities (Tokyo — Summer Solstice, June 21, 2027)

![Solstice Tokyo Summer Solstice](docs/screenshots/solstice-tokyo-solstice.png)

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite |
| Astronomy | `suncalc` + Meeus subsolar/sublunar calculations |
| Cartography | `d3-geo`, `topojson-client`, `world-atlas` |
| Icons | `lucide-react` |
| Desktop Shell | Tauri v2 (Rust + WebKitGTK / WebView2 / WKWebView) |
| Testing | Vitest |

## Getting Started (Web / Dev)

```bash
npm install
npm run dev
```

Run tests, typechecks, and production web build:

```bash
npm run test
npm run typecheck
npm run build
```

## Building the Standalone Desktop App

On Linux, install the Tauri v2 WebKitGTK system dependencies first (Ubuntu/Debian):

```bash
sudo apt-get update
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

Then build or launch the standalone release executable:

```bash
npm run build:app
npm run desktop
```

## GitHub Actions CI & Releases

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml): runs frontend tests, TypeScript checks, Vite production build, and `cargo check` on pushes and pull requests to `main`.
- [`.github/workflows/release.yml`](.github/workflows/release.yml): builds cross-platform Tauri release bundles for **macOS (Apple Silicon & Intel)**, **Linux**, and **Windows** when pushing a `v*` tag (e.g. `git tag v0.1.0 && git push origin main v0.1.0`) or running **Actions → Release → Run workflow**.
