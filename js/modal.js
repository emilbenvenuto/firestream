let genreFilterRequestId = 0;

async function handleGenreFilter(genreId) {
  if (!genreId || genreId === 'all') {
    genreFilterRequestId++;
    navigateToSection(currentSection);
    return;
  }
  const reqId = ++genreFilterRequestId;
  switchView('search');

  const genreName = (typeof TMDB_GENRES_MAP !== 'undefined' && TMDB_GENRES_MAP[genreId]) ? TMDB_GENRES_MAP[genreId] : 'Genere';
  document.getElementById('searchTitle').textContent = genreName;
  document.getElementById('searchSubtitle').textContent = 'Caricamento titoli...';

  const grid = document.getElementById('searchGrid');
  grid.innerHTML = Array(12).fill('<div class="skeleton-box" style="aspect-ratio:2/3;border-radius:14px;"></div>').join('');

  const targetType = currentSection === 'tv' ? 'tv' : 'movie';
  const endpoint = `/discover/${targetType}?with_genres=${genreId}&sort_by=popularity.desc`;

  if (typeof ensureVixSrcCatalog === 'function') {
    await ensureVixSrcCatalog();
  }

  const res = typeof fetchTmdbAvailable === 'function'
    ? await fetchTmdbAvailable(endpoint, targetType, 16)
    : await fetchTmdb(endpoint);

  if (reqId !== genreFilterRequestId || currentView !== 'search') return;

  let items = (res.results || []).filter(i => i.poster_path);
  if (typeof filterAvailableItems === 'function') {
    items = filterAvailableItems(items, targetType);
  }

  document.getElementById('searchSubtitle').textContent = `${items.length} titoli disponibili`;
  grid.innerHTML = items.map(item => renderStandardCard(item)).join('');
}

let currentModalData = null;
let modalRequestToken = 0;
let seasonRequestToken = 0;

function handleModalPlay(startFromBeginning = false) {
  if (!currentModalData) return;
  const data = currentModalData;
  const mediaType = data.media_type || (data.first_air_date ? 'tv' : 'movie');

  if (typeof isTitleAvailable === 'function' && !isTitleAvailable(data, mediaType)) {
    return;
  }

  const title = data.title || data.name || '';
  const posterPath = data.poster_path || '';
  const backdropPath = data.backdrop_path || '';
  const rating = data.vote_average ? data.vote_average.toFixed(1) : '';
  const year = (data.release_date || data.first_air_date || '').slice(0, 4);
  const opts = startFromBeginning ? { startFromBeginning: true } : undefined;

  closeModal();

  if (mediaType === 'tv') {
    const resumeInfo = typeof getResumeInfo === 'function' ? getResumeInfo(data.id, 'tv') : null;
    const saved = continueWatching.find(i => parseInt(i.id) === parseInt(data.id) && (!i.media_type || i.media_type === 'tv'));
    const season = startFromBeginning ? 1 : parseInt((resumeInfo && resumeInfo.season) || (saved && saved.season) || 1);
    const episode = startFromBeginning ? 1 : parseInt((resumeInfo && resumeInfo.episode) || (saved && saved.episode) || 1);
    launchTvPlay(data.id, season, episode, title, posterPath, backdropPath, rating, year, opts);
  } else {
    launchDirectPlay(data.id, 'movie', title, posterPath, backdropPath, rating, year, opts);
  }
}

function handleModalEpisodeClick(seasonNum, episodeNum) {
  if (!currentModalData) return;
  const data = currentModalData;
  const title = data.title || data.name || '';
  const posterPath = data.poster_path || '';
  const backdropPath = data.backdrop_path || '';
  const rating = data.vote_average ? data.vote_average.toFixed(1) : '';
  const year = (data.release_date || data.first_air_date || '').slice(0, 4);

  closeModal();
  launchTvPlay(data.id, seasonNum, episodeNum, title, posterPath, backdropPath, rating, year);
}

function toggleModalWatchlist(triggerBtn) {
  if (!currentModalData) return;
  const d = currentModalData;
  const mediaType = d.media_type || (d.first_air_date ? 'tv' : 'movie');
  const title = d.title || d.name || '';
  const posterPath = d.poster_path || '';
  const rating = d.vote_average ? d.vote_average.toFixed(1) : '';
  const year = (d.release_date || d.first_air_date || '').slice(0, 4);
  toggleWatchlist(d.id, mediaType, title, posterPath, rating, year, triggerBtn);

  if (triggerBtn) {
    const nowSaved = isItemInWatchlist(d.id);
    triggerBtn.title = nowSaved ? 'Rimuovi dalla lista' : 'Aggiungi alla lista';
  }
}

async function openDetailsModal(id, mediaType) {
  const numId = parseInt(id);
  if (!numId || isNaN(numId)) return;

  const reqToken = ++modalRequestToken;
  seasonRequestToken++;

  const modal = document.getElementById('detailModal');
  const modalDialog = document.getElementById('modalDialog');
  modal.classList.add('active');
  if (modalDialog) modalDialog.scrollTop = 0;
  document.body.style.overflow = 'hidden';

  const heroImg = document.getElementById('modalHeroImg');
  if (heroImg) {
    heroImg.style.display = 'none';
    heroImg.removeAttribute('src');
    heroImg.alt = '';
  }

  document.getElementById('modalTitle').textContent = 'Caricamento...';
  document.getElementById('modalBadges').innerHTML = '';
  document.getElementById('modalTagline').textContent = '';
  document.getElementById('modalOverview').textContent = '';
  document.getElementById('modalSideMeta').innerHTML = '';
  document.getElementById('modalActions').innerHTML = '';
  document.getElementById('modalSeasonsArea').style.display = 'none';

  // 1. Resolve media type with auto-detection fallback
  let resolvedType = mediaType;
  if (!resolvedType || resolvedType === 'undefined' || resolvedType === 'null') {
    const savedW = watchlist.find(i => parseInt(i.id) === numId);
    const savedC = continueWatching.find(i => parseInt(i.id) === numId);
    resolvedType = (savedW && savedW.media_type) || (savedC && savedC.media_type) || 'movie';
  }

  // Ensure availability catalog is ready in parallel with TMDB details
  const catalogPromise = typeof ensureVixSrcCatalog === 'function' ? ensureVixSrcCatalog() : Promise.resolve(true);

  // 2. Fetch TMDB Data with fallback to alternate type if not found
  let data = await fetchTmdb(`/${resolvedType}/${numId}?append_to_response=credits,videos,external_ids`);
  if (reqToken !== modalRequestToken || !modal.classList.contains('active')) return;

  if (!data || !data.id || data.success === false) {
    const altType = resolvedType === 'movie' ? 'tv' : 'movie';
    const altData = await fetchTmdb(`/${altType}/${numId}?append_to_response=credits,videos,external_ids`);
    if (reqToken !== modalRequestToken || !modal.classList.contains('active')) return;
    if (altData && altData.id && altData.success !== false) {
      data = altData;
      resolvedType = altType;
    }
  }

  await catalogPromise;
  if (reqToken !== modalRequestToken || !modal.classList.contains('active')) return;

  if (!data || !data.id) {
    document.getElementById('modalTitle').textContent = 'Contenuto non disponibile';
    document.getElementById('modalOverview').textContent = 'Impossibile recuperare le informazioni per questo titolo.';
    return;
  }

  currentModalData = { ...data, id: numId, media_type: resolvedType };

  const title = data.title || data.name || '';
  const backdrop = data.backdrop_path ? `${TMDB_IMG}/w1280${data.backdrop_path}` : (data.poster_path ? `${TMDB_IMG}/w500${data.poster_path}` : '');
  const year = (data.release_date || data.first_air_date || '').slice(0, 4);
  const rating = data.vote_average ? data.vote_average.toFixed(1) : '—';
  const isTv = resolvedType === 'tv';
  const isSaved = isItemInWatchlist(data.id);
  const posterPath = data.poster_path || '';
  const isAvailable = typeof isTitleAvailable === 'function' ? isTitleAvailable(currentModalData, resolvedType) : true;

  // 1. YouTube Trailer Detection
  let trailerKey = null;
  if (data.videos && data.videos.results && data.videos.results.length > 0) {
    const ytVids = data.videos.results.filter(v => v.site === 'YouTube' && v.key);
    const itTrailer = ytVids.find(v => v.type === 'Trailer' && (v.iso_639_1 === 'it' || (v.name && v.name.toLowerCase().includes('ita'))));
    const enTrailer = ytVids.find(v => v.type === 'Trailer' && v.iso_639_1 === 'en');
    const anyTrailer = itTrailer || ytVids.find(v => v.type === 'Trailer') || enTrailer || ytVids.find(v => v.type === 'Teaser') || ytVids[0];
    if (anyTrailer) trailerKey = anyTrailer.key;
  }

  // 2. Director / Creator Detection
  const directorOrCreatorLabel = isTv ? 'Creato da' : 'Regia';
  let directorOrCreatorList = [];
  if (isTv) {
    if (data.created_by && data.created_by.length > 0) {
      directorOrCreatorList = data.created_by.map(c => c.name);
    } else if (data.credits && data.credits.crew) {
      directorOrCreatorList = data.credits.crew.filter(c => c.job === 'Executive Producer' || c.job === 'Creator' || c.department === 'Directing').slice(0, 2).map(c => c.name);
    }
  } else {
    if (data.credits && data.credits.crew) {
      directorOrCreatorList = data.credits.crew.filter(c => c.job === 'Director').map(c => c.name);
    }
  }
  const directorHtml = directorOrCreatorList.length > 0
    ? directorOrCreatorList.map(name => `<span class="modal-genre-pill">${escapeHtml(name)}</span>`).join('')
    : '';

  // 3. Top Cast (Attori)
  const topCast = (data.credits && data.credits.cast) ? data.credits.cast.slice(0, 5) : [];
  const castHtml = topCast.length > 0
    ? topCast.map(actor => `<span class="modal-genre-pill" title="${actor.character ? `Ruolo: ${escapeHtml(actor.character)}` : ''}">${escapeHtml(actor.name)}</span>`).join('')
    : '';

  // Resume info (use @resume helper if present, else fallback to continueWatching matched by id + media_type)
  const resumeInfo = typeof getResumeInfo === 'function' ? getResumeInfo(data.id, resolvedType) : null;
  const savedProg = continueWatching.find(i => parseInt(i.id) === parseInt(data.id) && (!i.media_type || i.media_type === resolvedType));
  const canResume = resumeInfo ? !!resumeInfo.canResume : !!savedProg;
  const resumeLabel = resumeInfo && resumeInfo.buttonLabel
    ? resumeInfo.buttonLabel
    : (savedProg
      ? (isTv && savedProg.season && savedProg.episode
        ? `Riprendi (S${savedProg.season}:E${savedProg.episode})`
        : (savedProg.currentTime >= 60 ? `Riprendi da ${Math.floor(savedProg.currentTime / 60)}m` : 'Riprendi'))
      : 'Guarda ora');

  if (heroImg && backdrop) {
    heroImg.onerror = () => {
      heroImg.style.display = 'none';
      heroImg.removeAttribute('src');
    };
    heroImg.src = backdrop;
    heroImg.alt = title;
    heroImg.style.display = 'block';
  }

  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalTagline').textContent = data.tagline ? `«${data.tagline}»` : '';
  document.getElementById('modalOverview').textContent = data.overview || 'Nessuna descrizione disponibile.';

  const badgesHtml = `
    <span class="glass-badge tag">${isTv ? 'Serie TV' : 'Film'}</span>
    ${year ? `<span class="glass-badge">${year}</span>` : ''}
    <span class="glass-badge gold" id="modalRatingBadge">${ICONS.star} ${rating}</span>
    ${!isAvailable ? `<span class="glass-badge unavailable">Non disponibile</span>` : ''}
  `;
  document.getElementById('modalBadges').innerHTML = badgesHtml;

  const playButtonHtml = isAvailable
    ? `
      <button class="btn-liquid-primary" onclick="handleModalPlay(false)">
        ${ICONS.play} ${escapeHtml(resumeLabel)}
      </button>
      ${canResume ? `
        <button class="btn-liquid-secondary" onclick="handleModalPlay(true)" title="Riproduci dall'inizio">
          <span>Ricomincia</span>
        </button>
      ` : ''}
    `
    : `
      <button class="btn-liquid-disabled" disabled title="Questo titolo non è attualmente disponibile in streaming">
        Non disponibile
      </button>
    `;

  const actionsHtml = `
    ${playButtonHtml}
    ${trailerKey ? `
      <a href="https://www.youtube.com/watch?v=${encodeURIComponent(trailerKey)}" target="_blank" rel="noopener noreferrer" class="btn-liquid-secondary" title="Guarda il trailer ufficiale su YouTube (nuova scheda)" style="display:inline-flex;align-items:center;gap:7px;text-decoration:none;">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="flex-shrink:0;"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
        <span>Trailer</span>
      </a>
    ` : ''}
    <button class="btn-icon-round" id="modalWatchlistBtn" onclick="toggleModalWatchlist(this)" title="${isSaved ? 'Rimuovi dalla lista' : 'Aggiungi alla lista'}" aria-label="${isSaved ? 'Rimuovi dalla lista' : 'Aggiungi alla lista'}">
      ${isSaved ? ICONS.check : ICONS.plus}
    </button>
  `;
  document.getElementById('modalActions').innerHTML = actionsHtml;

  const genresHtml = (data.genres || []).map(g => `<span class="modal-genre-pill">${escapeHtml(g.name)}</span>`).join('');

  let sideMetaHtml = '';

  if (isTv) {
    const epDuration = data.episode_run_time?.[0] ? `${data.episode_run_time[0]}m` : '';
    sideMetaHtml = `
      <div class="modal-meta-item">
        <strong>Durata</strong>
        <div class="modal-genres">
          ${data.number_of_seasons ? `<span class="modal-genre-pill">${data.number_of_seasons} ${data.number_of_seasons === 1 ? 'stagione' : 'stagioni'}</span>` : ''}
          ${data.number_of_episodes ? `<span class="modal-genre-pill">${data.number_of_episodes} episodi</span>` : ''}
          ${epDuration ? `<span class="modal-genre-pill">~${epDuration} / ep</span>` : ''}
        </div>
      </div>
      <div class="modal-meta-item">
        <strong>Generi</strong>
        <div class="modal-genres">${genresHtml || '—'}</div>
      </div>
      ${directorHtml ? `
        <div class="modal-meta-item">
          <strong>${directorOrCreatorLabel}</strong>
          <div class="modal-genres">${directorHtml}</div>
        </div>
      ` : ''}
      ${castHtml ? `
        <div class="modal-meta-item">
          <strong>Cast</strong>
          <div class="modal-genres">${castHtml}</div>
        </div>
      ` : ''}
    `;
  } else {
    const movieDuration = data.runtime ? `${Math.floor(data.runtime / 60)}h ${data.runtime % 60}m` : '';
    sideMetaHtml = `
      ${movieDuration ? `
        <div class="modal-meta-item">
          <strong>Durata</strong>
          <div class="modal-genres"><span class="modal-genre-pill">${movieDuration}</span></div>
        </div>
      ` : ''}
      <div class="modal-meta-item">
        <strong>Generi</strong>
        <div class="modal-genres">${genresHtml || '—'}</div>
      </div>
      ${directorHtml ? `
        <div class="modal-meta-item">
          <strong>${directorOrCreatorLabel}</strong>
          <div class="modal-genres">${directorHtml}</div>
        </div>
      ` : ''}
      ${castHtml ? `
        <div class="modal-meta-item">
          <strong>Cast</strong>
          <div class="modal-genres">${castHtml}</div>
        </div>
      ` : ''}
    `;
  }

  document.getElementById('modalSideMeta').innerHTML = sideMetaHtml;

  if (isTv && data.number_of_seasons > 0) {
    document.getElementById('modalSeasonsArea').style.display = 'block';
    document.getElementById('modalSeasonCounter').textContent = `${data.number_of_seasons} ${data.number_of_seasons === 1 ? 'stagione' : 'stagioni'}`;

    const resumedSeason = (resumeInfo && resumeInfo.season) || (savedProg && savedProg.season) || 1;
    const initialSeason = (resumedSeason >= 1 && resumedSeason <= data.number_of_seasons) ? parseInt(resumedSeason) : 1;

    const seasonSelect = document.getElementById('modalSeasonSelect');
    if (seasonSelect) {
      seasonSelect.innerHTML = '';
      for (let s = 1; s <= data.number_of_seasons; s++) {
        const opt = document.createElement('option');
        opt.value = s;
        opt.textContent = `Stagione ${s}`;
        if (s === initialSeason) opt.selected = true;
        seasonSelect.appendChild(opt);
      }
      seasonSelect.onchange = () => {
        loadSeasonEpisodes(data.id, parseInt(seasonSelect.value), title, posterPath, data.backdrop_path || '', rating, year);
      };
    }

    loadSeasonEpisodes(data.id, initialSeason, title, posterPath, data.backdrop_path || '', rating, year);
  }

  updatePageTitle(title);
}

async function loadSeasonEpisodes(tvId, seasonNum, tvTitle, posterPath, backdropPath, rating, year) {
  const sReqToken = ++seasonRequestToken;
  const select = document.getElementById('modalSeasonSelect');
  if (select && parseInt(select.value) !== seasonNum) {
    select.value = seasonNum;
  }

  const grid = document.getElementById('modalEpisodesGrid');
  grid.innerHTML = '<div class="skeleton-box" style="height:70px;margin-bottom:8px;"></div><div class="skeleton-box" style="height:70px;"></div>';

  const [data, epMap] = await Promise.all([
    fetchTmdb(`/tv/${tvId}/season/${seasonNum}`),
    typeof fetchShowAvailableEpisodes === 'function' ? fetchShowAvailableEpisodes(tvId) : Promise.resolve(null)
  ]);

  if (sReqToken !== seasonRequestToken) return;

  const episodes = data.episodes || [];

  if (episodes.length === 0) {
    grid.innerHTML = '<p style="color:var(--text-muted);font-size:13px;padding:16px;">Nessun episodio trovato per questa stagione.</p>';
    return;
  }

  const showAvailable = typeof isTitleAvailable === 'function'
    ? isTitleAvailable(currentModalData || tvId, 'tv')
    : true;

  grid.innerHTML = episodes.map(ep => {
    const thumb = ep.still_path ? `${TMDB_IMG}/w342${ep.still_path}` : (posterPath ? `${TMDB_IMG}/w342${posterPath}` : '');
    const runtime = ep.runtime ? `${ep.runtime}m` : '';
    const epTitle = escapeHtml(ep.name || `Episodio ${ep.episode_number}`);
    const epOverview = escapeHtml(ep.overview || 'Nessuna descrizione per questo episodio.');

    const epAvailable = showAvailable && (typeof isEpisodeAvailable === 'function'
      ? isEpisodeAvailable(tvId, seasonNum, ep.episode_number, ep, epMap)
      : true);

    const epProg = typeof getEpisodeProgress === 'function'
      ? getEpisodeProgress(tvId, seasonNum, ep.episode_number)
      : null;

    const progressBarHtml = (epProg && epProg.progress > 0 && !epProg.completed)
      ? `<div class="ep-progress-wrap"><div class="ep-progress-fill" style="width:${Math.min(100, Math.round(epProg.progress))}%;"></div></div>`
      : '';

    const statusPillHtml = !epAvailable
      ? `<span class="ep-status-pill">Non disponibile</span>`
      : (epProg && epProg.completed ? `<span class="ep-status-pill watched">Visto</span>` : '');

    const clickAttr = epAvailable ? `onclick="handleModalEpisodeClick(${seasonNum}, ${ep.episode_number})"` : '';

    return `
      <div class="episode-row ${epAvailable ? '' : 'unavailable'}" ${clickAttr}>
        <div class="ep-number">${ep.episode_number}</div>
        <div class="ep-thumb-box">
          ${thumb ? `<img src="${thumb}" alt="${epTitle}" loading="lazy" onerror="this.style.display='none'" />` : `<div class="media-fallback" style="height:100%;">${ICONS.tv}</div>`}
          <div class="ep-play-hover">${ICONS.play}</div>
          ${progressBarHtml}
        </div>
        <div class="ep-details">
          <div class="ep-name-row">
            <span class="ep-name">${epTitle}</span>
            <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
              ${statusPillHtml}
              ${runtime ? `<span class="ep-time">${runtime}</span>` : ''}
            </div>
          </div>
          <p class="ep-overview">${epOverview}</p>
        </div>
      </div>
    `;
  }).join('');
}

function closeModal() {
  modalRequestToken++;
  seasonRequestToken++;
  const modal = document.getElementById('detailModal');
  if (modal) modal.classList.remove('active');
  const playerOpen = document.getElementById('playerModal')?.classList.contains('active');
  if (!playerOpen) {
    document.body.style.overflow = '';
  }
  updatePageTitle();
}

function handleModalBackdropClick(e) {
  if (e.target.id === 'detailModal') {
    closeModal();
  }
}
