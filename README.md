<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/logo-light.svg" />
  <img src=".github/assets/logo-dark.svg" alt="FireStream" width="236" height="52" />
</picture>

Zero-build movie and TV discovery web app powered by TMDB and Cloudflare Pages Functions. No accounts, no backend database, local-first storage.

<p>
  <a href="https://firestream.pages.dev"><img src="https://img.shields.io/badge/Live-firestream.pages.dev-18181b?style=flat-square&logo=cloudflarepages&logoColor=F38020" alt="Live Site" /></a>
  <a href="https://github.com/emilbenvenuto/firestream/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/emilbenvenuto/firestream/ci.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white&label=CI" alt="CI" /></a>
  <img src="https://img.shields.io/github/last-commit/emilbenvenuto/firestream?style=flat-square&logo=git&logoColor=white&label=Last%20commit&color=27272a" alt="Last commit" />
  <img src="https://img.shields.io/github/repo-size/emilbenvenuto/firestream?style=flat-square&label=Size&color=27272a" alt="Repo size" />
  <img src="https://img.shields.io/badge/UI-Italian-27272a?style=flat-square&labelColor=18181b" alt="UI language: Italian" />
  <img src="https://img.shields.io/badge/License-All%20Rights%20Reserved-27272a?style=flat-square&labelColor=18181b" alt="All Rights Reserved" />
</p>

## Stack

<p>
  <img src="https://img.shields.io/badge/HTML5-18181b?style=flat-square&logo=html5&logoColor=E34F26" alt="HTML5" />
  <img src="https://img.shields.io/badge/CSS3-18181b?style=flat-square&logo=css&logoColor=38BDF8" alt="CSS3" />
  <img src="https://img.shields.io/badge/Vanilla%20JS-18181b?style=flat-square&logo=javascript&logoColor=F7DF1E" alt="Vanilla JS" />
  <img src="https://img.shields.io/badge/Cloudflare%20Pages-18181b?style=flat-square&logo=cloudflarepages&logoColor=F38020" alt="Cloudflare Pages" />
  <img src="https://img.shields.io/badge/TMDB%20API-18181b?style=flat-square&logo=themoviedatabase&logoColor=01B4E4" alt="TMDB API" />
</p>

## Features

- **Catalog & search** — Home, Movies, and TV views with trending, Top 10, top-rated, and genre shelves, plus debounced multi-search.
- **Availability proxy** — `/api/availability` (Cloudflare Pages Function) proxies and caches VixSrc movie, TV, and episode lists for 30 minutes with CORS headers. Falls back to TMDB release-date checks when running static-only.
- **Player & resume tracking** — Embedded iframe player with TV episode drawer and prev/next navigation, origin-validated `PLAYER_EVENT` parsing, throttled `localStorage` saves, per-episode progress, and auto-advance.
- **Detail modal** — Backdrop artwork, synopsis, runtime, genres, director/creator, top cast, YouTube trailer link, season selector, and availability status.
- **AI Matcher** — Swipeable recommendation stack interleaved from TMDB recommendations and similar titles seeded by your Continue Watching and Watchlist items.
- **Local storage only** — No cookies, analytics, or login. Includes a one-click **Reset dati** button in the footer.

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| <kbd>Esc</kbd> | Close episode drawer, player, or detail modal |
| <kbd>←</kbd> | Pass card (AI Matcher) |
| <kbd>→</kbd> | Watch card (AI Matcher) |
| <kbd>↑</kbd> | Save / remove card from Watchlist (AI Matcher) |

## Quick Start

Static preview (uses TMDB release-date fallback for availability):

```bash
python3 -m http.server 8000
```

Full local stack including `/api/availability`:

```bash
npx wrangler pages dev .
```

## Configuration

Runtime settings live in `js/config.js`:

| Constant | Default | Description |
| :--- | :--- | :--- |
| `TMDB_KEY` | *(bundled v3 key)* | Client-side TMDB API key |
| `TMDB_API` | `https://api.themoviedb.org/3` | TMDB REST base URL |
| `TMDB_IMG` | `https://image.tmdb.org/t/p` | TMDB image CDN base URL |
| `LANG` | `it-IT` | Metadata language |
| `VIXSRC_AVAILABILITY_ENDPOINT` | `/api/availability` | Availability proxy path |
| `VIXSRC_CATALOG_TTL_MS` | `1800000` | Client cache TTL (`30 min`) |

For your own deployment, create a key at [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) and replace `TMDB_KEY` in `js/config.js`.

## Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/architecture-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/architecture-light.svg" />
  <img src=".github/assets/architecture-dark.svg" alt="FireStream architecture diagram" width="100%" />
</picture>

<br />

<details>
<summary>Show file map</summary>

| Path | Description |
| :--- | :--- |
| `index.html` | App shell, views, modals, footer, Open Graph tags, and script loading order |
| `_headers` | Cloudflare Pages security, referrer, and permissions headers |
| `functions/api/availability.js` | Cloudflare Pages Function proxying and caching VixSrc lists |
| `js/config.js` | Runtime config, Italian genre map, SVG icons |
| `js/state.js` | `localStorage` helpers, playback thresholds, resume state |
| `js/tmdb.js` | TMDB fetch helpers and sanitizers |
| `js/availability.js` | Client catalog/episode cache (`sessionStorage`) and fallback logic |
| `js/navbar.js` | Scroll behavior, button feedback, keyboard shortcuts |
| `js/hero.js` | Hero banner rendering and actions |
| `js/shelves.js` | Horizontal shelves, Top 10 cards, carousel controls |
| `js/modal.js` | Genre filter view, detail modal, episodes list |
| `js/player.js` | Player lifecycle, `postMessage` progress engine, episode drawer |
| `js/ai-matcher.js` | Transition overlay, recommendation deck builder, swipe controls |
| `js/watchlist.js` | Watchlist management and grid view |
| `js/app.js` | Bootstrap, routing, search, title updates, reset handler |
| `css/*.css` | 9 modular stylesheets |
| `.github/workflows/ci.yml` | JS syntax checks, asset reference checks, legacy guard |

</details>

<details>
<summary>Browser storage keys</summary>

- `localStorage`: `fs_watchlist`, `fs_continue_watching`, `fs_playback_progress`
- `sessionStorage`: `fs_vixsrc_catalog_v1`, `fs_vixsrc_ep_v1_<tvId>`

</details>

## Deployment

Deployed on **Cloudflare Pages** with no build step:

- **Build command:** *(none)*
- **Output directory:** `/`
- **Functions directory:** `functions/` (auto-detected as `/api/availability`)
- **Headers:** loaded from `_headers` (`Referrer-Policy: strict-origin-when-cross-origin`; the player iframe sets `referrerpolicy="origin"` for upstream compatibility)

---

**All rights reserved.** No license is granted for copying, redistribution, modification, or commercial use without explicit permission.

Metadata and artwork are provided by [TMDB](https://www.themoviedb.org/) (not endorsed or certified by TMDB). Video embeds come from external third-party providers; FireStream does not host any media files.
