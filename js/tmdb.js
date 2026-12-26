// Helper: TMDB Fetcher (HTTPS & CORS Safe)
async function fetchTmdb(endpoint) {
  const sep = endpoint.includes('?') ? '&' : '?';
  const url = `${TMDB_API}${endpoint}${sep}api_key=${TMDB_KEY}&language=${LANG}`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error('TMDB Fetch Error:', err);
    return { results: [] };
  }
}

// Helper: Fetch TMDB list endpoint and filter to VixSrc-available titles,
// fetching additional pages if needed so shelves stay populated.
async function fetchTmdbAvailable(endpoint, fallbackMediaType = null, minCount = 16, maxPages = 3) {
  if (typeof ensureVixSrcCatalog === 'function') {
    await ensureVixSrcCatalog();
  }

  const collected = [];
  const seen = new Set();

  for (let page = 1; page <= maxPages; page++) {
    const sep = endpoint.includes('?') ? '&' : '?';
    const pagedEndpoint = endpoint.includes('page=') ? endpoint : `${endpoint}${sep}page=${page}`;
    const res = await fetchTmdb(pagedEndpoint);
    const rawItems = Array.isArray(res && res.results) ? res.results : [];

    for (let i = 0; i < rawItems.length; i++) {
      const item = rawItems[i];
      if (!item || !item.id) continue;
      if (item.media_type === 'person') continue;
      const mType = item.media_type || fallbackMediaType || (item.first_air_date ? 'tv' : 'movie');
      const dedupeKey = `${mType}:${item.id}`;
      if (seen.has(dedupeKey)) continue;

      if (typeof isTitleAvailable === 'function' && !isTitleAvailable(item, mType)) {
        continue;
      }

      seen.add(dedupeKey);
      collected.push(item);
    }

    const totalPages = Number(res && res.total_pages) || 1;
    if (collected.length >= minCount || page >= totalPages || rawItems.length === 0) {
      break;
    }
  }

  return { results: collected, total_results: collected.length };
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function cleanTvTitle(rawTitle) {
  if (!rawTitle) return '';
  return rawTitle
    .replace(/\s*-\s*S\d+[:E]\d+.*/i, '')
    .replace(/\s*-\s*Stagione\s*\d+.*/i, '')
    .replace(/\s*-\s*Episodio\s*\d+.*/i, '')
    .replace(/\s*\(\s*S\d+[:E]\d+.*\)/i, '')
    .replace(/\s*S\d+[:E]\d+.*/i, '')
    .trim();
}
