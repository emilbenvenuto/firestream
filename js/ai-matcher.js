let aiPortalTimers = [];
let aiSaveAdvanceTimer = null;

function cancelAiPortalTransition() {
  aiPortalTimers.forEach(t => clearTimeout(t));
  aiPortalTimers = [];
  const portal = document.getElementById('aiPortalOverlay');
  if (portal) portal.classList.remove('active');
}

function enterAiDimension() {
  const portal = document.getElementById('aiPortalOverlay');
  const bar = document.getElementById('portalBarFill');
  const sub = document.getElementById('portalStatusSub');

  // Guard against double-click / overlapping transitions
  if (portal && portal.classList.contains('active')) return;
  cancelAiPortalTransition();

  // Clear any pending search state
  clearTimeout(searchDebounceTimer);
  const searchInput = document.getElementById('searchInput');
  const searchClear = document.getElementById('searchClear');
  if (searchInput && searchInput.value) searchInput.value = '';
  if (searchClear) searchClear.style.display = 'none';

  portal.classList.add('active');
  bar.style.width = '0%';
  sub.textContent = 'Inizializzazione Core Neurale FireStream...';

  aiPortalTimers.push(setTimeout(() => {
    bar.style.width = '45%';
    sub.textContent = 'Analisi pattern e affinità cinematografiche...';
  }, 450));

  aiPortalTimers.push(setTimeout(() => {
    bar.style.width = '85%';
    sub.textContent = 'Generazione mazzo AI Matcher...';
  }, 950));

  aiPortalTimers.push(setTimeout(() => {
    bar.style.width = '100%';
    sub.textContent = 'AI Matcher pronto!';
  }, 1350));

  aiPortalTimers.push(setTimeout(() => {
    aiPortalTimers = [];
    document.body.classList.add('ai-dimension-mode');
    currentSection = 'ai';
    switchView('ai');
    initAiMatcherSection();
    updatePageTitle();

    portal.classList.remove('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, 1600));
}

function exitAiDimension() {
  cancelAiPortalTransition();
  clearTimeout(aiSaveAdvanceTimer);
  aiSaveAdvanceTimer = null;
  document.body.classList.remove('ai-dimension-mode');
  navigateToSection('home');
  updatePageTitle();
}

async function initAiMatcherSection() {
  const stage = document.getElementById('aiCardStage');

  if (aiDeck.length === 0) {
    stage.innerHTML = `
      <div class="skeleton-box" style="width:100%;height:520px;border-radius:26px;"></div>
    `;
    await loadAiMatcherDeck();
  }

  renderCurrentAiCard();
}

async function regenerateAiDeck() {
  aiDeck = [];
  aiCurrentIndex = 0;
  await initAiMatcherSection();
}

async function loadAiMatcherDeck() {
  aiDeck = [];
  aiCurrentIndex = 0;

  if (typeof ensureVixSrcCatalog === 'function') {
    await ensureVixSrcCatalog();
  }

  let seedItems = continueWatching.concat(watchlist);

  // Deduplicate seed items by ID
  const uniqueSeeds = [];
  const seedSeen = new Set();
  seedItems.forEach(s => {
    if (s && s.id && !seedSeen.has(s.id)) {
      seedSeen.add(s.id);
      uniqueSeeds.push(s);
    }
  });

  const poolsBySeed = [];

  // Build recommendation pools for up to 8 distinct recent titles
  if (uniqueSeeds.length > 0) {
    for (let i = 0; i < Math.min(8, uniqueSeeds.length); i++) {
      const seed = uniqueSeeds[i];
      const mediaType = seed.media_type === 'tv' ? 'tv' : 'movie';
      const seedTitle = seed.title || seed.name || 'titolo recente';

      try {
        const [recs, sim] = await Promise.all([
          fetchTmdb(`/${mediaType}/${seed.id}/recommendations`),
          fetchTmdb(`/${mediaType}/${seed.id}/similar`)
        ]);

        let items = (recs.results || []).concat(sim.results || []).filter(r => r && r.poster_path && r.id !== seed.id);
        if (typeof filterAvailableItems === 'function') {
          items = filterAvailableItems(items, mediaType);
        }
        if (items.length > 0) {
          poolsBySeed.push({
            seedTitle: seedTitle,
            items: items.map(item => ({
              ...item,
              media_type: item.media_type || mediaType,
              aiReason: `Ispirato alla tua visione di «${seedTitle}»`,
              seedRef: seedTitle
            }))
          });
        }
      } catch (err) {
        console.error('Error fetching recommendations for seed:', seedTitle, err);
      }
    }
  }

  // Add general curated pools as rotating pillars
  if (cachedData.trending.length > 0) {
    const trendingItems = typeof filterAvailableItems === 'function'
      ? filterAvailableItems(cachedData.trending, null)
      : cachedData.trending;
    if (trendingItems.length > 0) {
      poolsBySeed.push({
        seedTitle: 'Trend popolari',
        items: trendingItems.map(t => ({
          ...t,
          aiReason: 'Selezionato dai titoli più visti della settimana',
          seedRef: 'Trend settimanale'
        }))
      });
    }
  }
  if (cachedData.topRatedMovies.length > 0) {
    const topItems = typeof filterAvailableItems === 'function'
      ? filterAvailableItems(cachedData.topRatedMovies, 'movie')
      : cachedData.topRatedMovies;
    if (topItems.length > 0) {
      poolsBySeed.push({
        seedTitle: 'Capolavori della critica',
        items: topItems.map(m => ({
          ...m,
          media_type: 'movie',
          aiReason: 'Capolavoro acclamato dalla critica internazionale',
          seedRef: 'I grandi capolavori'
        }))
      });
    }
  }

  // Interleave round-robin across all seed pools so every skip changes reference movie!
  const finalDeck = [];
  const globalSeen = new Set(uniqueSeeds.map(s => s.id));

  let maxItems = 0;
  poolsBySeed.forEach(p => { if (p.items.length > maxItems) maxItems = p.items.length; });

  for (let step = 0; step < maxItems; step++) {
    for (let pIdx = 0; pIdx < poolsBySeed.length; pIdx++) {
      const pool = poolsBySeed[pIdx];
      if (pool.items[step]) {
        const candidate = pool.items[step];
        if (!globalSeen.has(candidate.id)) {
          globalSeen.add(candidate.id);
          finalDeck.push(candidate);
        }
      }
    }
  }

  aiDeck = finalDeck;
}

function renderCurrentAiCard() {
  const stage = document.getElementById('aiCardStage');

  if (aiCurrentIndex >= aiDeck.length) {
    stage.innerHTML = `
      <div class="empty-state" style="padding:60px 20px;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:48px;height:48px;"><circle cx="12" cy="12" r="10"/><path d="M8 15s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>
        <h2 style="font-size:20px;font-weight:800;color:#fff;margin-bottom:8px;">Hai esaminato tutti i consigli di AI Matcher!</h2>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:20px;">Vuoi ricaricare una nuova sequenza di film e serie selezionati dall'AI?</p>
        <button class="btn-liquid-primary" onclick="regenerateAiDeck()">Rigenera mazzo AI</button>
      </div>
    `;
    return;
  }

  const item = aiDeck[aiCurrentIndex];

  const title = item.title || item.name || '';
  const poster = item.poster_path ? `${TMDB_IMG}/w780${item.poster_path}` : (item.backdrop_path ? `${TMDB_IMG}/w780${item.backdrop_path}` : '');
  const isTv = item.media_type === 'tv' || !!item.first_air_date;
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  const durationLabel = getItemDurationLabel(item);
  const primaryGenre = getPrimaryGenre(item);
  const rating = item.vote_average ? parseFloat(item.vote_average).toFixed(1) : '—';
  const matchPercent = Math.min(99, Math.max(84, Math.round((item.vote_average || 7.5) * 10 + 14)));
  const fullOverview = item.overview || 'Sinossi cinematografica disponibile nella scheda informativa del film.';
  const isSaved = isItemInWatchlist(item.id);
  const seedLabel = item.seedRef ? `Ispirato a: ${escapeHtml(item.seedRef)}` : 'Consigli AI';
  const aiRatingId = `ai-card-rating-${item.id}`;

  // Asynchronously fetch full details if duration or primary genre is missing
  if ((!durationLabel || !primaryGenre) && item.id) {
    fetchTmdb(`/${isTv ? 'tv' : 'movie'}/${item.id}`).then(fullData => {
      if (fullData) {
        item.runtime = fullData.runtime;
        item.number_of_seasons = fullData.number_of_seasons;
        item.episode_run_time = fullData.episode_run_time;
        if (fullData.genres) item.genres = fullData.genres;

        const updatedDur = getItemDurationLabel(item);
        const badge = document.getElementById('aiDurationBadge');
        if (badge && updatedDur && aiDeck[aiCurrentIndex] && aiDeck[aiCurrentIndex].id === item.id) {
          badge.textContent = updatedDur;
          badge.style.display = 'inline-flex';
        }

        const updatedGenre = getPrimaryGenre(item);
        const genreBadge = document.getElementById('aiGenreBadge');
        if (genreBadge && updatedGenre && aiDeck[aiCurrentIndex] && aiDeck[aiCurrentIndex].id === item.id) {
          genreBadge.textContent = updatedGenre;
          genreBadge.style.display = 'inline-flex';
        }
      }
    }).catch(() => {});
  }

  const posterHtml = poster
    ? `<img src="${poster}" alt="${escapeHtml(title)}" class="ai-card-poster-img" onerror="this.style.display='none'" />`
    : `<div class="media-fallback" style="position:absolute;inset:0;">${isTv ? ICONS.tv : ICONS.film}<span>${escapeHtml(title)}</span></div>`;

  stage.innerHTML = `
    <div class="ai-matcher-card anim-enter" id="aiActiveCard">
      <!-- Tinder Stamp Badges -->
      <div class="ai-tinder-stamp nope">SCARTA</div>
      <div class="ai-tinder-stamp like">MATCH</div>

      <div class="ai-card-poster-col">
        ${posterHtml}
        <div class="ai-card-poster-overlay"></div>
      </div>

      <div class="ai-card-info-col">
        <div class="ai-card-main-content">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <div class="ai-match-score-badge">
              ${ICONS.sparkle}
              <span>${matchPercent}% Match AI</span>
              <span style="opacity:0.4;">•</span>
              <span style="color:var(--silver-accent);font-weight:700;">${seedLabel}</span>
            </div>
            <div style="font-size:12px;font-weight:700;color:var(--text-muted);">
              ${aiCurrentIndex + 1} / ${aiDeck.length}
            </div>
          </div>

          <h2 class="ai-card-title">${escapeHtml(title)}</h2>

          <div class="hero-meta-row" style="margin-bottom:12px;flex-wrap:wrap;gap:6px;">
            <span class="glass-badge tag">${isTv ? 'Serie TV' : 'Film'}</span>
            ${year ? `<span class="glass-badge">${year}</span>` : ''}
            <span class="glass-badge" id="aiDurationBadge" style="${durationLabel ? '' : 'display:none;'}">${durationLabel}</span>
            <span class="glass-badge" id="aiGenreBadge" style="${primaryGenre ? '' : 'display:none;'}">${escapeHtml(primaryGenre)}</span>
            <span class="glass-badge gold" id="${aiRatingId}">${ICONS.star} ${rating}</span>
          </div>

          <p class="ai-card-synopsis">${escapeHtml(fullOverview)}</p>
        </div>

        <div class="ai-matcher-actions-bar">
          <!-- Scarta Button -->
          <button class="btn-ai-pass" onclick="aiActionPass()" title="Scarta e passa al prossimo (freccia sinistra)">
            ${ICONS.cross}
            <span>Scarta</span>
          </button>

          <!-- Salva in Lista Button -->
          <button class="btn-liquid-secondary" id="aiSaveBtn" onclick="aiActionSave(this)" title="Aggiungi a la mia lista (freccia su)">
            ${isSaved ? ICONS.check : ICONS.plus}
            <span>${isSaved ? 'In lista' : 'Salva'}</span>
          </button>

          <!-- Accetta & Guarda Button -->
          <button class="btn-ai-watch" onclick="aiActionWatch()" title="Accetta e inizia a guardare (freccia destra)">
            ${ICONS.play}
            <span>Guarda ora</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function aiActionPass() {
  if (aiIsAnimating || aiCurrentIndex >= aiDeck.length) return;
  clearTimeout(aiSaveAdvanceTimer);
  aiSaveAdvanceTimer = null;
  aiIsAnimating = true;

  const card = document.getElementById('aiActiveCard');
  if (card) {
    card.classList.remove('anim-enter');
    card.classList.add('swipe-nope');
  }

  setTimeout(() => {
    aiCurrentIndex++;
    renderCurrentAiCard();
    aiIsAnimating = false;
  }, 780);
}

function aiActionWatch() {
  if (aiIsAnimating) return;
  const item = aiDeck[aiCurrentIndex];
  if (!item) return;

  clearTimeout(aiSaveAdvanceTimer);
  aiSaveAdvanceTimer = null;
  aiIsAnimating = true;

  const card = document.getElementById('aiActiveCard');
  if (card) {
    card.classList.remove('anim-enter');
    card.classList.add('swipe-like');
  }

  const isTv = item.media_type === 'tv' || !!item.first_air_date;
  const rawTitle = item.title || item.name || '';
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  const rating = item.vote_average ? parseFloat(item.vote_average).toFixed(1) : '';

  setTimeout(() => {
    aiCurrentIndex++;
    renderCurrentAiCard();
    aiIsAnimating = false;
    if (isTv) {
      launchTvPlay(item.id, 1, 1, rawTitle, item.poster_path || '', item.backdrop_path || '', rating, year);
    } else {
      launchDirectPlay(item.id, 'movie', rawTitle, item.poster_path || '', item.backdrop_path || '', rating, year);
    }
  }, 720);
}

function aiActionSave(btnEl) {
  if (aiIsAnimating) return;
  const item = aiDeck[aiCurrentIndex];
  if (!item) return;

  const wasSaved = isItemInWatchlist(item.id);
  const isTv = item.media_type === 'tv' || !!item.first_air_date;
  const rawTitle = item.title || item.name || '';
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  const rating = item.vote_average ? parseFloat(item.vote_average).toFixed(1) : '';

  const targetBtn = btnEl || document.getElementById('aiSaveBtn');
  toggleWatchlist(item.id, isTv ? 'tv' : 'movie', rawTitle, item.poster_path || '', rating, year, targetBtn);

  clearTimeout(aiSaveAdvanceTimer);
  if (!wasSaved) {
    aiSaveAdvanceTimer = setTimeout(() => {
      aiSaveAdvanceTimer = null;
      aiActionPass();
    }, 650);
  }
}
