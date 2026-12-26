function resetAllAppData() {
  const confirmReset = confirm("⚠️ ATTENZIONE: Vuoi cancellare tutti i dati locali di FireStream?\n\nQuesto eliminerà:\n• La cronologia di riproduzione (\"Continua a guardare\")\n• La lista dei film e serie salvati\n• La cronologia e le preferenze dell'AI Matcher\n\nL'applicazione verrà ricaricata come nuova.");
  if (confirmReset) {
    localStorage.removeItem('fs_watchlist');
    localStorage.removeItem('fs_continue_watching');
    localStorage.removeItem('fs_playback_progress');
    localStorage.removeItem('fs_imdb_cache');
    localStorage.removeItem('fs_ai_matches');
    localStorage.removeItem('fs_ai_deck');
    localStorage.removeItem('fs_ai_index');
    localStorage.removeItem('fs_genres');
    sessionStorage.clear();
    window.location.reload();
  }
}

function updatePageTitle(customTitle = null) {
  if (customTitle) {
    document.title = `FireStream - ${cleanTvTitle(customTitle)}`;
    return;
  }

  const playerModal = document.getElementById('playerModal');
  if (playerModal && playerModal.classList.contains('active') && currentlyPlaying) {
    if (currentlyPlaying.media_type === 'tv') {
      const s = currentlyPlaying.season || 1;
      const ep = currentlyPlaying.episode || 1;
      const baseTitle = cleanTvTitle(currentlyPlaying.title);
      document.title = `FireStream - ${baseTitle} (S${s}:E${ep})`;
    } else {
      document.title = `FireStream - ${cleanTvTitle(currentlyPlaying.title)}`;
    }
    return;
  }

  const detailModal = document.getElementById('detailModal');
  if (detailModal && detailModal.classList.contains('active')) {
    const modalTitle = document.getElementById('modalTitle')?.textContent?.trim();
    if (modalTitle && modalTitle !== 'Caricamento...' && modalTitle !== 'Contenuto non disponibile') {
      document.title = `FireStream - ${cleanTvTitle(modalTitle)}`;
      return;
    }
  }

  if (typeof currentView !== 'undefined' && currentView === 'watchlist') {
    document.title = 'FireStream - La mia lista';
  } else if (typeof currentView !== 'undefined' && currentView === 'search') {
    const query = document.getElementById('searchInput')?.value?.trim();
    document.title = query ? `FireStream - Ricerca: "${query}"` : 'FireStream - Ricerca';
  } else if ((typeof currentView !== 'undefined' && currentView === 'ai') || currentSection === 'ai') {
    document.title = 'FireStream - AI Matcher';
  } else if (currentSection === 'movie') {
    document.title = 'FireStream - Film';
  } else if (currentSection === 'tv') {
    document.title = 'FireStream - Serie TV';
  } else {
    document.title = 'FireStream - Home';
  }
}

async function preloadAndRender() {
  if (typeof ensureVixSrcCatalog === 'function') {
    await ensureVixSrcCatalog();
  }

  const fetchCatalog = (endpoint, mediaType) => {
    if (typeof fetchTmdbAvailable === 'function') {
      return fetchTmdbAvailable(endpoint, mediaType, 16);
    }
    return fetchTmdb(endpoint);
  };

  const [tr, pm, trm, act, ptv, trtv] = await Promise.all([
    fetchCatalog('/trending/all/week', null),
    fetchCatalog('/movie/popular', 'movie'),
    fetchCatalog('/movie/top_rated', 'movie'),
    fetchCatalog('/discover/movie?with_genres=28&sort_by=popularity.desc', 'movie'),
    fetchCatalog('/tv/popular', 'tv'),
    fetchCatalog('/tv/top_rated', 'tv')
  ]);

  const filterFn = typeof filterAvailableItems === 'function'
    ? (list, type) => filterAvailableItems(list || [], type)
    : (list) => list || [];

  cachedData.trending = filterFn(tr.results, null);
  cachedData.popularMovies = filterFn(pm.results, 'movie');
  cachedData.topRatedMovies = filterFn(trm.results, 'movie');
  cachedData.actionMovies = filterFn(act.results, 'movie');
  cachedData.popularTv = filterFn(ptv.results, 'tv');
  cachedData.topRatedTv = filterFn(trtv.results, 'tv');

  navigateToSection('home');
}

function navigateToSection(section) {
  if (typeof cancelAiPortalTransition === 'function' && section !== 'ai') {
    cancelAiPortalTransition();
  }
  if (document.body.classList.contains('ai-dimension-mode') && section !== 'ai') {
    document.body.classList.remove('ai-dimension-mode');
  }

  // Clear pending search state when switching sections
  clearTimeout(searchDebounceTimer);
  const searchInput = document.getElementById('searchInput');
  const searchClear = document.getElementById('searchClear');
  if (searchInput && searchInput.value) {
    searchInput.value = '';
  }
  if (searchClear) {
    searchClear.style.display = 'none';
  }

  currentSection = section;

  document.getElementById('tabHome').classList.toggle('active', section === 'home');
  document.getElementById('tabAi').classList.toggle('active', section === 'ai');
  document.getElementById('tabMovie').classList.toggle('active', section === 'movie');
  document.getElementById('tabTv').classList.toggle('active', section === 'tv');

  if (section === 'home') {
    switchView('home');
    renderHomeSection();
  } else if (section === 'movie') {
    switchView('home');
    renderMovieSection();
  } else if (section === 'tv') {
    switchView('home');
    renderTvSection();
  }

  updatePageTitle();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderHomeSection() {
  document.getElementById('sectionHeading').textContent = 'Catalogo in evidenza';
  
  if (cachedData.trending.length > 0) {
    currentHeroItem = cachedData.trending[0];
    renderHero(currentHeroItem);
  }

  const shelves = [];

  if (continueWatching.length > 0) {
    shelves.push({
      id: 'shelf-continue',
      title: 'Continua a guardare',
      icon: ICONS.clock,
      type: 'continue',
      items: continueWatching
    });
  }

  shelves.push({
    id: 'shelf-trending',
    title: 'I più visti questa settimana',
    icon: ICONS.trend,
    type: 'standard',
    items: cachedData.trending.slice(1, 15)
  });

  shelves.push({
    id: 'shelf-top10',
    title: 'Top 10 film e serie TV in Italia',
    icon: ICONS.top,
    type: 'top10',
    items: cachedData.trending.slice(0, 10)
  });

  shelves.push({
    id: 'shelf-topmovies',
    title: 'I capolavori del cinema',
    icon: ICONS.film,
    type: 'standard',
    items: cachedData.topRatedMovies.slice(0, 14)
  });

  shelves.push({
    id: 'shelf-toptv',
    title: 'Serie TV più acclamate',
    icon: ICONS.tv,
    type: 'standard',
    items: cachedData.popularTv.slice(0, 14)
  });

  renderShelves(shelves);
}

function renderMovieSection() {
  document.getElementById('sectionHeading').textContent = 'Tutti i film';

  if (cachedData.popularMovies.length > 0) {
    currentHeroItem = cachedData.popularMovies[0];
    currentHeroItem.media_type = 'movie';
    renderHero(currentHeroItem);
  }

  const shelves = [
    {
      id: 'shelf-movie-pop',
      title: 'Film più visti del momento',
      icon: ICONS.trend,
      type: 'standard',
      items: cachedData.popularMovies.slice(1, 15)
    },
    {
      id: 'shelf-movie-top10',
      title: 'Top 10 film in Italia',
      icon: ICONS.top,
      type: 'top10',
      items: cachedData.popularMovies.slice(0, 10)
    },
    {
      id: 'shelf-movie-rated',
      title: 'I film più votati dalla critica',
      icon: ICONS.star,
      type: 'standard',
      items: cachedData.topRatedMovies.slice(0, 14)
    },
    {
      id: 'shelf-movie-action',
      title: 'Film d’azione e adrenalina',
      icon: ICONS.film,
      type: 'standard',
      items: cachedData.actionMovies.slice(0, 14)
    }
  ];

  renderShelves(shelves);
}

function renderTvSection() {
  document.getElementById('sectionHeading').textContent = 'Tutte le serie TV';

  if (cachedData.popularTv.length > 0) {
    currentHeroItem = cachedData.popularTv[0];
    currentHeroItem.media_type = 'tv';
    renderHero(currentHeroItem);
  }

  const shelves = [
    {
      id: 'shelf-tv-pop',
      title: 'Serie TV del momento',
      icon: ICONS.trend,
      type: 'standard',
      items: cachedData.popularTv.slice(1, 15)
    },
    {
      id: 'shelf-tv-top10',
      title: 'Top 10 serie TV in Italia',
      icon: ICONS.top,
      type: 'top10',
      items: cachedData.popularTv.slice(0, 10)
    },
    {
      id: 'shelf-tv-rated',
      title: 'Serie TV da non perdere',
      icon: ICONS.star,
      type: 'standard',
      items: cachedData.topRatedTv.slice(0, 14)
    }
  ];

  renderShelves(shelves);
}

let searchRequestId = 0;

function handleSearch(val) {
  clearTimeout(searchDebounceTimer);
  const clearBtn = document.getElementById('searchClear');
  clearBtn.style.display = val.length > 0 ? 'flex' : 'none';

  if (!val.trim()) {
    searchRequestId++;
    navigateToSection(currentSection);
    return;
  }

  searchDebounceTimer = setTimeout(() => {
    performSearch(val.trim());
  }, 350);
}

function clearSearchInput() {
  clearTimeout(searchDebounceTimer);
  searchRequestId++;
  document.getElementById('searchInput').value = '';
  document.getElementById('searchClear').style.display = 'none';
  navigateToSection(currentSection);
}

async function performSearch(query) {
  const reqId = ++searchRequestId;
  switchView('search');
  document.getElementById('searchTitle').textContent = `Risultati per «${query}»`;
  document.getElementById('searchSubtitle').textContent = 'Ricerca in corso su TMDB...';

  const grid = document.getElementById('searchGrid');
  grid.innerHTML = Array(12).fill('<div class="skeleton-box" style="aspect-ratio:2/3;border-radius:14px;"></div>').join('');

  if (typeof ensureVixSrcCatalog === 'function') {
    await ensureVixSrcCatalog();
  }

  const res = await fetchTmdb(`/search/multi?query=${encodeURIComponent(query)}`);
  if (reqId !== searchRequestId || currentView !== 'search') return;

  let items = (res.results || []).filter(item => (item.media_type === 'movie' || item.media_type === 'tv') && item.poster_path);

  // Place available titles before unavailable ones while still allowing users to inspect unavailable titles
  if (typeof isTitleAvailable === 'function') {
    items.sort((a, b) => {
      const aAvail = isTitleAvailable(a, a.media_type) ? 1 : 0;
      const bAvail = isTitleAvailable(b, b.media_type) ? 1 : 0;
      return bAvail - aAvail;
    });
  }

  if (items.length === 0) {
    document.getElementById('searchSubtitle').textContent = '0 risultati trovati';
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1;">
        ${ICONS.search}
        <h3 style="font-size:18px;font-weight:700;margin-bottom:6px;color:#fff;">Nessun risultato trovato</h3>
        <p>Prova a cercare con parole chiave diverse o controlla l'ortografia.</p>
      </div>
    `;
    return;
  }

  document.getElementById('searchSubtitle').textContent = `${items.length} titoli trovati`;
  grid.innerHTML = items.map(item => renderStandardCard(item)).join('');
}

function switchView(viewName) {
  currentView = viewName;
  document.getElementById('homeView').style.display = viewName === 'home' ? 'block' : 'none';
  document.getElementById('aiMatcherView').classList.toggle('active', viewName === 'ai');
  document.getElementById('searchView').classList.toggle('active', viewName === 'search');
  document.getElementById('watchlistView').classList.toggle('active', viewName === 'watchlist');
  document.getElementById('navWatchlistBtn').classList.toggle('active', viewName === 'watchlist');
  updatePageTitle();
}

document.addEventListener('DOMContentLoaded', () => {
  updateWatchlistBadge();
  updatePageTitle();
  preloadAndRender();
});
