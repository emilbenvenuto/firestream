// Cloudflare Pages Function: /api/availability
// Proxies and caches VixSrc catalog lists (which do not send CORS headers)
// and serves compact JSON payloads for fast client-side availability checks.

const VIXSRC_BASE = 'https://vixsrc.to/api/list';
const CACHE_TTL_SECONDS = 1800; // 30 minutes

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(data, status = 200, maxAge = CACHE_TTL_SECONDS) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': status === 200
        ? `public, max-age=${maxAge}, s-maxage=${maxAge}, stale-while-revalidate=3600`
        : 'no-store',
      ...CORS_HEADERS,
    },
  });
}

async function fetchJsonWithCache(url, cacheKeyUrl, ttlSeconds = CACHE_TTL_SECONDS) {
  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const cacheReq = cache ? new Request(cacheKeyUrl, { method: 'GET' }) : null;

  if (cache && cacheReq) {
    const cached = await cache.match(cacheReq);
    if (cached) {
      return cached.json();
    }
  }

  const res = await fetch(url, {
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'FireStream-Availability/1.0',
    },
  });

  if (!res.ok) {
    throw new Error(`Upstream ${url} returned HTTP ${res.status}`);
  }

  const data = await res.json();

  if (cache && cacheReq) {
    const toCache = new Response(JSON.stringify(data), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': `public, max-age=${ttlSeconds}`,
      },
    });
    await cache.put(cacheReq, toCache);
  }

  return data;
}

function extractUniqueIds(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const id = Number(list[i] && list[i].tmdb_id);
    if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context) {
  const { request } = context;
  const url = new URL(request.url);
  const type = (url.searchParams.get('type') || 'catalog').toLowerCase();
  const rawLang = (url.searchParams.get('lang') || 'it').toLowerCase();
  const lang = /^[a-z]{2}$/.test(rawLang) ? rawLang : 'it';

  try {
    if (type === 'episodes') {
      const tvId = Number(url.searchParams.get('id'));
      if (!Number.isInteger(tvId) || tvId <= 0) {
        return jsonResponse({ error: 'Invalid or missing id parameter' }, 400, 0);
      }

      const epUrl = `${VIXSRC_BASE}/episode/?lang=${lang}`;
      const epList = await fetchJsonWithCache(epUrl, `${url.origin}/__cache/vixsrc/episode/${lang}`, CACHE_TTL_SECONDS);

      const seasons = {};
      if (Array.isArray(epList)) {
        for (let i = 0; i < epList.length; i++) {
          const entry = epList[i];
          if (!entry || Number(entry.tmdb_id) !== tvId) continue;
          const s = Number(entry.s);
          const e = Number(entry.e);
          if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e < 0) continue;
          const sKey = String(s);
          if (!seasons[sKey]) seasons[sKey] = [];
          if (!seasons[sKey].includes(e)) seasons[sKey].push(e);
        }
      }

      for (const sKey of Object.keys(seasons)) {
        seasons[sKey].sort((a, b) => a - b);
      }

      return jsonResponse({
        id: tvId,
        lang,
        seasons,
        updatedAt: Date.now(),
      });
    }

    // Default: compact movie + tv TMDB ID catalog
    const [movieList, tvList] = await Promise.all([
      fetchJsonWithCache(`${VIXSRC_BASE}/movie/?lang=${lang}`, `${url.origin}/__cache/vixsrc/movie/${lang}`, CACHE_TTL_SECONDS),
      fetchJsonWithCache(`${VIXSRC_BASE}/tv/?lang=${lang}`, `${url.origin}/__cache/vixsrc/tv/${lang}`, CACHE_TTL_SECONDS),
    ]);

    return jsonResponse({
      lang,
      movies: extractUniqueIds(movieList),
      tv: extractUniqueIds(tvList),
      updatedAt: Date.now(),
    });
  } catch (err) {
    return jsonResponse(
      { error: 'Failed to fetch VixSrc availability catalog', detail: String(err && err.message || err) },
      502,
      0
    );
  }
}
