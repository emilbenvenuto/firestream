// ==========================================================================
// VIXSRC AVAILABILITY ENGINE
// Ensures only actually streamable titles/episodes are offered as playable.
// Uses /api/availability (Cloudflare Pages Function) + sessionStorage cache,
// with a TMDB release_date/status fallback when the catalog endpoint is unreachable.
// ==========================================================================

const VIXSRC_CATALOG_STORAGE_KEY = 'fs_vixsrc_catalog_v1';
const VIXSRC_EPISODES_STORAGE_PREFIX = 'fs_vixsrc_ep_v1_';
const VIXSRC_UNRELEASED_STATUSES = new Set([
  'Rumored',
  'Planned',
  'In Production',
  'Post Production',
]);

const vixSrcState = {
  loaded: false,
  failed: false,
  movies: new Set(),
  tv: new Set(),
  updatedAt: 0,
  inFlight: null,
};

const vixSrcEpisodeCache = new Map(); // tvId -> { seasons: { [s]: Set<number> }, updatedAt }
const vixSrcEpisodeInFlight = new Map();

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCatalogTtlMs() {
  return typeof VIXSRC_CATALOG_TTL_MS === 'number' ? VIXSRC_CATALOG_TTL_MS : 30 * 60 * 1000;
}

function getAvailabilityEndpoint() {
  return typeof VIXSRC_AVAILABILITY_ENDPOINT === 'string'
    ? VIXSRC_AVAILABILITY_ENDPOINT
    : '/api/availability';
}

function hydrateCatalogFromData(data) {
  if (!data || !Array.isArray(data.movies) || !Array.isArray(data.tv)) return false;
  if (data.movies.length === 0 && data.tv.length === 0) return false;
  vixSrcState.movies = new Set(data.movies.map(Number));
  vixSrcState.tv = new Set(data.tv.map(Number));
  vixSrcState.updatedAt = Number(data.updatedAt) || Date.now();
  vixSrcState.loaded = true;
  vixSrcState.failed = false;
  return true;
}

function loadCatalogFromSessionStorage() {
  try {
    const raw = sessionStorage.getItem(VIXSRC_CATALOG_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.updatedAt) return false;
    if (Date.now() - Number(parsed.updatedAt) > getCatalogTtlMs()) return false;
    return hydrateCatalogFromData(parsed);
  } catch (e) {
    return false;
  }
}

function saveCatalogToSessionStorage(moviesArr, tvArr, updatedAt) {
  try {
    sessionStorage.setItem(
      VIXSRC_CATALOG_STORAGE_KEY,
      JSON.stringify({ movies: moviesArr, tv: tvArr, updatedAt })
    );
  } catch (e) {
    // sessionStorage quota exceeded or disabled — in-memory Set still works
  }
}

async function fetchJsonWithTimeout(url, timeoutMs = 6000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      signal: controller ? controller.signal : undefined,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      throw new Error(`Unexpected content-type: ${ct}`);
    }
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function ensureVixSrcCatalog() {
  if (vixSrcState.loaded && Date.now() - vixSrcState.updatedAt < getCatalogTtlMs()) {
    return true;
  }

  if (loadCatalogFromSessionStorage()) {
    return true;
  }

  if (vixSrcState.inFlight) {
    return vixSrcState.inFlight;
  }

  vixSrcState.inFlight = (async () => {
    try {
      const data = await fetchJsonWithTimeout(`${getAvailabilityEndpoint()}?type=catalog&lang=it`, 6000);
      if (hydrateCatalogFromData(data)) {
        saveCatalogToSessionStorage(data.movies, data.tv, vixSrcState.updatedAt);
        return true;
      }
      throw new Error('Empty VixSrc catalog payload');
    } catch (err) {
      vixSrcState.failed = true;
      console.warn('VixSrc catalog unavailable, falling back to TMDB release check:', err && err.message ? err.message : err);
      return false;
    } finally {
      vixSrcState.inFlight = null;
    }
  })();

  return vixSrcState.inFlight;
}

function isVixSrcCatalogLoaded() {
  return vixSrcState.loaded;
}

function resolveAvailabilityMediaType(itemOrId, mediaType) {
  if (mediaType === 'tv' || mediaType === 'movie') return mediaType;
  if (itemOrId && typeof itemOrId === 'object') {
    if (itemOrId.media_type === 'tv' || itemOrId.media_type === 'movie') {
      return itemOrId.media_type;
    }
    if (itemOrId.first_air_date || itemOrId.number_of_seasons !== undefined || (!itemOrId.title && itemOrId.name)) {
      return 'tv';
    }
  }
  return 'movie';
}

function isLikelyReleasedOnTmdb(item) {
  if (!item || typeof item !== 'object') return true;

  if (item.status && VIXSRC_UNRELEASED_STATUSES.has(item.status)) {
    return false;
  }

  const dateStr = item.release_date || item.first_air_date || '';
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const isoDay = dateStr.slice(0, 10);
    if (isoDay > getTodayIsoDate()) {
      return false;
    }
  } else if (!dateStr && item.vote_count === 0) {
    return false;
  }

  return true;
}

function isTitleAvailable(itemOrId, mediaType = null) {
  const isObj = itemOrId && typeof itemOrId === 'object';
  const numId = parseInt(isObj ? itemOrId.id : itemOrId, 10);
  if (!numId || Number.isNaN(numId)) return false;

  const mType = resolveAvailabilityMediaType(itemOrId, mediaType);

  if (vixSrcState.loaded) {
    const inCatalog = mType === 'tv' ? vixSrcState.tv.has(numId) : vixSrcState.movies.has(numId);
    if (!inCatalog) return false;
    return true;
  }

  // Fallback when VixSrc catalog could not be loaded (e.g. static local server without Functions)
  return isObj ? isLikelyReleasedOnTmdb(itemOrId) : true;
}

function filterAvailableItems(items, fallbackMediaType = null) {
  if (!Array.isArray(items)) return [];
  return items.filter(item => item && isTitleAvailable(item, fallbackMediaType));
}

function getUnavailableReason(item) {
  if (item && typeof item === 'object') {
    const dateStr = item.release_date || item.first_air_date || '';
    if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
      const isoDay = dateStr.slice(0, 10);
      if (isoDay > getTodayIsoDate()) {
        const [y, m, d] = isoDay.split('-');
        return `In uscita il ${d}/${m}/${y}`;
      }
    }
    if (item.status && VIXSRC_UNRELEASED_STATUSES.has(item.status)) {
      return 'Non ancora uscito';
    }
  }
  return 'Non disponibile in streaming';
}

function buildEpisodeSetMap(rawSeasons) {
  const map = {};
  if (!rawSeasons || typeof rawSeasons !== 'object') return map;
  for (const [sKey, eps] of Object.entries(rawSeasons)) {
    if (Array.isArray(eps)) {
      map[String(sKey)] = new Set(eps.map(Number));
    }
  }
  return map;
}

async function fetchShowAvailableEpisodes(tvId) {
  const numId = parseInt(tvId, 10);
  if (!numId || Number.isNaN(numId)) return null;

  const ttl = getCatalogTtlMs();
  const cached = vixSrcEpisodeCache.get(numId);
  if (cached && Date.now() - cached.updatedAt < ttl) {
    return cached.seasons;
  }

  try {
    const raw = sessionStorage.getItem(`${VIXSRC_EPISODES_STORAGE_PREFIX}${numId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.updatedAt && Date.now() - Number(parsed.updatedAt) < ttl && parsed.seasons) {
        const setMap = buildEpisodeSetMap(parsed.seasons);
        vixSrcEpisodeCache.set(numId, { seasons: setMap, updatedAt: Number(parsed.updatedAt) });
        return setMap;
      }
    }
  } catch (e) {}

  if (vixSrcEpisodeInFlight.has(numId)) {
    return vixSrcEpisodeInFlight.get(numId);
  }

  const reqPromise = (async () => {
    try {
      const data = await fetchJsonWithTimeout(
        `${getAvailabilityEndpoint()}?type=episodes&id=${numId}&lang=it`,
        6000
      );
      if (!data || typeof data.seasons !== 'object') return null;
      const updatedAt = Number(data.updatedAt) || Date.now();
      const setMap = buildEpisodeSetMap(data.seasons);
      vixSrcEpisodeCache.set(numId, { seasons: setMap, updatedAt });
      try {
        sessionStorage.setItem(
          `${VIXSRC_EPISODES_STORAGE_PREFIX}${numId}`,
          JSON.stringify({ seasons: data.seasons, updatedAt })
        );
      } catch (e) {}
      return setMap;
    } catch (err) {
      return null;
    } finally {
      vixSrcEpisodeInFlight.delete(numId);
    }
  })();

  vixSrcEpisodeInFlight.set(numId, reqPromise);
  return reqPromise;
}

function isEpisodeAvailable(tvId, seasonNum, episodeNum, epObj = null, showEpisodesMap = null) {
  const numId = parseInt(tvId, 10);
  const s = parseInt(seasonNum, 10);
  const e = parseInt(episodeNum, 10);

  if (vixSrcState.loaded && numId && !vixSrcState.tv.has(numId)) {
    return false;
  }

  if (showEpisodesMap && typeof showEpisodesMap === 'object') {
    const seasonSet = showEpisodesMap[String(s)];
    if (!seasonSet) return false;
    return seasonSet.has(e);
  }

  // Fallback: reject episodes with a future air_date
  if (epObj && typeof epObj.air_date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(epObj.air_date)) {
    if (epObj.air_date.slice(0, 10) > getTodayIsoDate()) {
      return false;
    }
  }

  return true;
}
