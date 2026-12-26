# FireStream

[![CI](https://github.com/emilbenvenuto/firestream/actions/workflows/ci.yml/badge.svg)](https://github.com/emilbenvenuto/firestream/actions/workflows/ci.yml)

A lightweight, zero-build streaming discovery web app featuring a modular vanilla HTML/CSS/JS architecture, a Liquid Glass interface, TMDB metadata integration, and a Cloudflare Pages Function availability proxy.

**Live site:** [firestream.pages.dev](https://firestream.pages.dev)

> The application interface is currently localized in Italian.

---

## Features

- **Curated catalog & instant search** — Home, Movies, and TV sections with Trending, Top 10, Top Rated, and genre shelves plus debounced multi-search.
- **Stream availability filtering** — Queries `/api/availability` (a Cloudflare Pages Function) to cache and serve VixSrc movie, TV, and episode availability lists with CORS headers, falling back gracefully to TMDB release-date checks in static-only environments.
- **Rich detail modal** — Displays backdrop artwork, synopsis, genres, duration, director/creator, top cast, official YouTube trailer link, season/episode selector, and availability status badges.
- **Integrated player & resume engine** — In-page iframe player with TV episode drawer and prev/next navigation, origin-validated `PLAYER_EVENT` message parsing, throttled `localStorage` persistence, per-episode progress tracking, subtle resume toast, and auto-advance when an episode finishes.
- **AI Matcher** — Card-stack recommendation view that interleaves TMDB recommendations and similar titles seeded from your Continue Watching and Watchlist entries, complete with keyboard shortcuts.
- **Local-first storage** — Watchlist and playback history live entirely in the browser (`localStorage`), with no accounts, no database, and a one-click reset button in the footer.

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Escape` | Close episode drawer, video player, or detail modal |
| `ArrowLeft` | Pass current card in AI Matcher |
| `ArrowRight` | Accept and play current card in AI Matcher |
| `ArrowUp` | Save / remove current card in Watchlist (AI Matcher) |

## Project Structure

| Path | Responsibility |
| :--- | :--- |
| `index.html` | App shell, semantic views, modals, footer, and ordered module script tags |
| `_headers` | Cloudflare Pages security, referrer, and permissions headers |
| `functions/api/availability.js` | Cloudflare Pages Function proxying and caching VixSrc catalog & episode lists |
| `js/config.js` | TMDB endpoint/key config, availability settings, Italian genre map, and SVG icon library |
| `js/state.js` | LocalStorage helpers, playback config, resume math, and state hydration |
| `js/tmdb.js` | TMDB fetch helpers, paginated availability-aware fetching, and string sanitizers |
| `js/availability.js` | Client-side catalog/episode cache (`sessionStorage`) and TMDB release-date fallback |
| `js/navbar.js` | Scroll navbar styling, micro-interaction triggers, and keyboard shortcuts |
| `js/hero.js` | Hero billboard rendering and primary play/watchlist actions |
| `js/shelves.js` | Horizontal shelves, Top 10 cards, direct play, and carousel controls |
| `js/modal.js` | Genre filter view, detail modal, trailer links, and TV season/episode list |
| `js/player.js` | Player lifecycle, `postMessage` progress engine, resume toast, and episode drawer |
| `js/ai-matcher.js` | Transition overlay, round-robin recommendation deck builder, and swipe actions |
| `js/watchlist.js` | Watchlist CRUD, navbar badge sync, and grid rendering |
| `js/app.js` | App bootstrap, section routing, debounced search, page title sync, and data reset |
| `css/*.css` | Modular Liquid Glass design system (`variables`, `base`, `navbar`, `hero`, `shelves`, `ai-matcher`, `modal`, `player`, `responsive`) |

## Local Development

No bundler or build step is required.

### Option 1 — Static preview (with TMDB fallback)

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000`. Because `/api/availability` is not served by a plain static server, the client automatically falls back to TMDB release-date checks.

### Option 2 — Full stack with Cloudflare Pages Function

Requires Node.js and Wrangler:

```bash
npx wrangler pages dev .
```

This runs both the static site and the `/api/availability` Edge function locally.

## Configuration

All runtime constants live in `js/config.js`:

| Constant | Description |
| :--- | :--- |
| `TMDB_KEY` | TMDB v3 API key used client-side for metadata and artwork |
| `TMDB_API` | TMDB REST API base URL |
| `TMDB_IMG` | TMDB image CDN base URL |
| `LANG` | Metadata language code (default: `it-IT`) |
| `VIXSRC_AVAILABILITY_ENDPOINT` | Availability proxy path (default: `/api/availability`) |
| `VIXSRC_CATALOG_TTL_MS` | Client-side cache lifetime in milliseconds (default: `30 minutes`) |

If you deploy your own instance, generate a personal API key at [themoviedb.org](https://www.themoviedb.org/settings/api) and replace `TMDB_KEY` in `js/config.js`.

## Deployment

FireStream deploys directly to **Cloudflare Pages** with zero build configuration:

- **Build command:** *(none)*
- **Build output directory:** `/`
- **Functions directory:** `functions/` (auto-detected, exposes `/api/availability`)
- **Headers:** `_headers` is applied automatically (`Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, and fullscreen/autoplay/PiP permissions). The player iframe explicitly sets `referrerpolicy="origin"` for upstream embed compatibility.

## Browser Storage & Privacy

FireStream does not use cookies, analytics, or a backend database. Data stays on your device:

- `localStorage`: `fs_watchlist`, `fs_continue_watching`, `fs_playback_progress`
- `sessionStorage`: `fs_vixsrc_catalog_v1`, `fs_vixsrc_ep_v1_<tvId>`

Use the **Reset dati** button in the footer to clear all stored data at any time.

## License

All rights reserved. No license is granted for copying, redistribution, modification, or commercial use without explicit permission.

## Disclaimer

Metadata and artwork are provided by [TMDB](https://www.themoviedb.org/). This product uses the TMDB API but is not endorsed or certified by TMDB. Video playback embeds are provided by external third-party services; FireStream does not host or distribute any media files.
