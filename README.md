<div align="center">
  <a href="https://firestream.pages.dev">
    <img src=".github/assets/banner.svg" alt="FireStream" width="100%" />
  </a>

  <br />
  <br />

  <p>
    <a href="https://firestream.pages.dev">
      <img src="https://img.shields.io/badge/Live-firestream.pages.dev-111318?style=flat-square&logo=cloudflarepages&logoColor=F38020" alt="Live Site" />
    </a>
    <a href="https://github.com/emilbenvenuto/firestream/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/emilbenvenuto/firestream/ci.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white&label=CI" alt="CI Status" />
    </a>
    <img src="https://img.shields.io/github/last-commit/emilbenvenuto/firestream?style=flat-square&logo=git&logoColor=white&label=Updated&color=272b36" alt="Last Commit" />
    <img src="https://img.shields.io/github/repo-size/emilbenvenuto/firestream?style=flat-square&label=Size&color=272b36" alt="Repository Size" />
    <img src="https://img.shields.io/badge/UI-Italian-272b36?style=flat-square&labelColor=111318" alt="UI Language" />
    <img src="https://img.shields.io/badge/License-All%20Rights%20Reserved-272b36?style=flat-square&labelColor=111318" alt="All Rights Reserved" />
  </p>

  <p>
    <a href="https://firestream.pages.dev"><strong>Live Demo</strong></a>
    &nbsp;&middot;&nbsp;
    <a href="#features">Features</a>
    &nbsp;&middot;&nbsp;
    <a href="#quick-start">Quick Start</a>
    &nbsp;&middot;&nbsp;
    <a href="#architecture">Architecture</a>
    &nbsp;&middot;&nbsp;
    <a href="#deployment">Deployment</a>
    &nbsp;&middot;&nbsp;
    <a href="https://github.com/emilbenvenuto/firestream/issues/new?template=bug_report.md">Report Bug</a>
  </p>
</div>

<br />

**FireStream** is a fast, zero-build movie and TV discovery web app built with modular vanilla HTML, CSS, and JavaScript. It combines a dark **Liquid Glass** interface with live TMDB metadata, edge-cached stream availability checks via Cloudflare Pages Functions, and a local-first playback resume engine — with no bundler, no accounts, and no backend database.

---

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Curated Catalog &amp; Instant Search</strong><br />
      Dedicated Home, Movies, and TV views with Trending, Top 10, Top Rated, and genre shelves alongside debounced multi-search.
    </td>
    <td width="50%" valign="top">
      <strong>Edge Availability Filtering</strong><br />
      A Cloudflare Pages Function at <code>/api/availability</code> proxies and caches VixSrc movie, TV, and episode lists (30-min TTL) with automatic TMDB release-date fallback.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Smart Resume &amp; Episode Drawer</strong><br />
      In-page iframe player with origin-validated <code>PLAYER_EVENT</code> parsing, throttled progress saves, per-episode tracking, subtle resume toast, and auto-advance.
    </td>
    <td width="50%" valign="top">
      <strong>AI Matcher</strong><br />
      Card-stack discovery mode that interleaves TMDB recommendations and similar titles seeded from your Continue Watching and Watchlist entries.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Rich Detail Modal</strong><br />
      Backdrop artwork, synopsis, runtime, genres, director/creator, top cast, official YouTube trailer link, season selector, and availability badges.
    </td>
    <td width="50%" valign="top">
      <strong>Private &amp; Local-First</strong><br />
      Zero cookies, zero analytics, zero login walls. Watchlist and playback progress live strictly in your browser with one-click reset in the footer.
    </td>
  </tr>
</table>

---

## Tech Stack

<p align="center">
  <img src="https://img.shields.io/badge/HTML5-111318?style=for-the-badge&logo=html5&logoColor=E34F26" alt="HTML5" />
  <img src="https://img.shields.io/badge/CSS3-111318?style=for-the-badge&logo=css&logoColor=38BDF8" alt="CSS3" />
  <img src="https://img.shields.io/badge/Vanilla%20JS-111318?style=for-the-badge&logo=javascript&logoColor=F7DF1E" alt="JavaScript" />
  <img src="https://img.shields.io/badge/Cloudflare%20Pages-111318?style=for-the-badge&logo=cloudflarepages&logoColor=F38020" alt="Cloudflare Pages" />
  <img src="https://img.shields.io/badge/TMDB%20API-111318?style=for-the-badge&logo=themoviedatabase&logoColor=01B4E4" alt="TMDB API" />
</p>

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| <kbd>Esc</kbd> | Close episode drawer, video player, or detail modal |
| <kbd>←</kbd> | Pass current card in AI Matcher |
| <kbd>→</kbd> | Accept and watch current card in AI Matcher |
| <kbd>↑</kbd> | Save or remove current card in Watchlist (AI Matcher) |

---

## Quick Start

No install, no bundler, and no build step required.

**Option A — Static preview** (automatically falls back to TMDB release-date checks):

```bash
python3 -m http.server 8000
```

**Option B — Full stack with Cloudflare Pages Function** (serves `/api/availability` locally via Wrangler):

```bash
npx wrangler pages dev .
```

Then open `http://localhost:8000` (or the port printed by Wrangler).

---

## Configuration

Runtime settings are defined in `js/config.js`:

| Constant | Default | Description |
| :--- | :--- | :--- |
| `TMDB_KEY` | *(bundled v3 key)* | TMDB API key used client-side for metadata and artwork |
| `TMDB_API` | `https://api.themoviedb.org/3` | TMDB REST API endpoint |
| `TMDB_IMG` | `https://image.tmdb.org/t/p` | TMDB image CDN base URL |
| `LANG` | `it-IT` | Metadata localization code |
| `VIXSRC_AVAILABILITY_ENDPOINT` | `/api/availability` | Availability proxy route |
| `VIXSRC_CATALOG_TTL_MS` | `1800000` | Client-side catalog cache lifetime (`30 min`) |

> For your own deployment, generate a personal API key at [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) and update `TMDB_KEY` in `js/config.js`.

---

## Architecture

<details>
  <summary><strong>Explore module map (zero dependencies)</strong></summary>

  <br />

  | Path | Responsibility |
  | :--- | :--- |
  | `index.html` | App shell, semantic views, modals, footer, Open Graph metadata, and ordered scripts |
  | `_headers` | Security, referrer, and media permission headers for Cloudflare Pages |
  | `functions/api/availability.js` | Edge function proxying & caching VixSrc movie, TV, and episode lists |
  | `js/config.js` | Runtime constants, Italian genre mapping, and SVG icon library |
  | `js/state.js` | `localStorage` helpers, playback thresholds, resume math, and state hydration |
  | `js/tmdb.js` | TMDB fetchers, paginated availability-aware loading, and sanitizers |
  | `js/availability.js` | Client catalog/episode cache (`sessionStorage`) and TMDB release fallback |
  | `js/navbar.js` | Scroll effects, micro-interaction triggers, and global keyboard shortcuts |
  | `js/hero.js` | Featured hero billboard and primary play/watchlist actions |
  | `js/shelves.js` | Horizontal shelves, Top 10 cards, direct play, and carousel scrolling |
  | `js/modal.js` | Genre filter view, rich detail modal, trailers, and TV season/episode list |
  | `js/player.js` | Player lifecycle, `postMessage` progress engine, resume toast, and episode drawer |
  | `js/ai-matcher.js` | Transition overlay, round-robin recommendation deck, and swipe actions |
  | `js/watchlist.js` | Watchlist CRUD, navbar badge sync, and grid rendering |
  | `js/app.js` | App bootstrap, section routing, debounced search, title sync, and data reset |
  | `css/*.css` | Modular Liquid Glass design system (9 stylesheets) |
  | `.github/workflows/ci.yml` | Syntax check (`node --check`), asset reference check, and legacy-pattern guard |

</details>

<details>
  <summary><strong>Browser storage keys &amp; privacy</strong></summary>

  <br />

  No data leaves your browser to a FireStream backend.

  - **`localStorage`**: `fs_watchlist`, `fs_continue_watching`, `fs_playback_progress`
  - **`sessionStorage`**: `fs_vixsrc_catalog_v1`, `fs_vixsrc_ep_v1_<tvId>`

  Use the **Reset dati** button in the footer to clear all stored data at any time.

</details>

---

## Deployment

FireStream deploys cleanly to **Cloudflare Pages** with zero build configuration:

| Setting | Value |
| :--- | :--- |
| Build command | *(none)* |
| Build output directory | `/` |
| Functions directory | `functions/` *(auto-detected, exposes `/api/availability`)* |
| Headers | Applied automatically from `_headers` |

> The global policy sets `Referrer-Policy: strict-origin-when-cross-origin`, while the player iframe explicitly uses `referrerpolicy="origin"` for upstream embed compatibility.

---

<div align="center">
  <sub>
    <strong>All Rights Reserved</strong> &mdash; No license is granted for copying, redistribution, modification, or commercial use without explicit permission.
  </sub>
  <br />
  <sub>
    Metadata and artwork provided by <a href="https://www.themoviedb.org/">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB. Video playback embeds are served by external third-party providers; FireStream does not host any media files.
  </sub>
</div>
