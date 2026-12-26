function handleHeroPlay() {
  if (!currentHeroItem) return;
  const item = currentHeroItem;
  const isTv = item.media_type === 'tv' || !!item.first_air_date;
  const mediaType = isTv ? 'tv' : 'movie';

  if (typeof isTitleAvailable === 'function' && !isTitleAvailable(item, mediaType)) {
    openDetailsModal(item.id, mediaType);
    return;
  }

  const title = item.title || item.name || '';
  const posterPath = item.poster_path || '';
  const backdropPath = item.backdrop_path || '';
  const rating = item.vote_average ? item.vote_average.toFixed(1) : '';
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);

  if (isTv) {
    const resumeInfo = typeof getResumeInfo === 'function' ? getResumeInfo(item.id, 'tv') : null;
    const saved = continueWatching.find(i => parseInt(i.id) === parseInt(item.id) && (!i.media_type || i.media_type === 'tv'));
    const season = (resumeInfo && resumeInfo.season) || (saved && saved.season) ? parseInt((resumeInfo && resumeInfo.season) || saved.season) : 1;
    const episode = (resumeInfo && resumeInfo.episode) || (saved && saved.episode) ? parseInt((resumeInfo && resumeInfo.episode) || saved.episode) : 1;
    launchTvPlay(item.id, season, episode, title, posterPath, backdropPath, rating, year);
  } else {
    launchDirectPlay(item.id, 'movie', title, posterPath, backdropPath, rating, year);
  }
}

function toggleHeroWatchlist(triggerBtn) {
  if (!currentHeroItem) return;
  const item = currentHeroItem;
  const isTv = item.media_type === 'tv' || !!item.first_air_date;
  const title = item.title || item.name || '';
  const posterPath = item.poster_path || '';
  const rating = item.vote_average ? item.vote_average.toFixed(1) : '';
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  toggleWatchlist(item.id, isTv ? 'tv' : 'movie', title, posterPath, rating, year, triggerBtn);
}

function renderHero(item) {
  const heroEl = document.getElementById('heroBillboard');
  if (!item) return;
  currentHeroItem = item;

  const title = item.title || item.name || '';
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  const rating = item.vote_average ? item.vote_average.toFixed(1) : '—';
  const overview = item.overview || 'Nessuna sinossi disponibile per questo titolo.';
  const backdrop = item.backdrop_path ? `${TMDB_IMG}/original${item.backdrop_path}` : '';
  const isTv = item.media_type === 'tv' || !!item.first_air_date;
  const mediaType = isTv ? 'tv' : 'movie';
  const mediaTypeLabel = isTv ? 'Serie TV' : 'Film';
  const isSaved = isItemInWatchlist(item.id);
  const available = typeof isTitleAvailable === 'function' ? isTitleAvailable(item, mediaType) : true;

  const resumeInfo = typeof getResumeInfo === 'function' ? getResumeInfo(item.id, mediaType) : null;
  const savedHeroProg = continueWatching.find(i => parseInt(i.id) === parseInt(item.id) && (!i.media_type || i.media_type === mediaType));
  const heroHasStarted = resumeInfo ? resumeInfo.hasProgress : !!savedHeroProg;
  const heroPlayLabel = resumeInfo && resumeInfo.hasProgress && resumeInfo.buttonLabel
    ? resumeInfo.buttonLabel
    : (heroHasStarted ? (savedHeroProg.currentTime >= 60 ? `Riprendi da ${Math.floor(savedHeroProg.currentTime/60)}m` : 'Riprendi') : 'Guarda ora');

  const heroPrimaryActionHtml = available
    ? `<button class="btn-liquid-primary" onclick="handleHeroPlay()">
          ${ICONS.play} ${heroPlayLabel}
        </button>`
    : `<button class="btn-liquid-primary" disabled style="opacity:0.55;cursor:not-allowed;" title="${escapeHtml(typeof getUnavailableReason === 'function' ? getUnavailableReason(item) : 'Non disponibile')}">
          ${ICONS.unavailable || ICONS.info} Non disponibile
        </button>`;

  heroEl.innerHTML = `
    <div class="hero-backdrop-img" style="background-image:url('${backdrop}')"></div>
    <div class="hero-vignette"></div>
    <div class="hero-content">
      <div class="hero-label">
        <svg viewBox="0 0 24 24"><path d="M12 1.5c-.4 0-.8.3-.9.7C9.3 5.8 5.5 9.6 5.5 14.5 5.5 18.6 8.4 22 12 22s6.5-3.4 6.5-7.5c0-3.8-2.2-7.3-4.4-9.8-.3-.4-.9-.5-1.3-.2-.4.3-.6.8-.4 1.3.4 1.1.2 2.3-.5 3.2-.7.9-1.7 1.5-2.9 1.5-1.1 0-2.1-.6-2.7-1.6-.2-.4-.6-.6-1-.5-.4.1-.7.4-.8.8-.1.6-.2 1.2-.2 1.8 0 2.2 1.8 4 4 4s4-1.8 4-4c0-1.4-.7-2.8-1.9-3.6-1.2-.8-1.9-2.2-1.9-3.7 0-.9.3-1.8.8-2.5.3-.4.2-.9-.3-1.2z"/></svg>
        In primo piano
      </div>
      <h1 class="hero-title">${escapeHtml(title)}</h1>
      <div class="hero-meta-row">
        <span class="glass-badge tag">${mediaTypeLabel}</span>
        ${year ? `<span class="glass-badge">${year}</span>` : ''}
        <span class="glass-badge gold" id="heroRatingBadge">${ICONS.star} ${rating}</span>
        ${!available ? `<span class="glass-badge" style="background:rgba(220,53,69,0.25);border-color:rgba(220,53,69,0.45);color:#ffb3b8;">Non disponibile</span>` : ''}
      </div>
      <p class="hero-synopsis">${escapeHtml(overview)}</p>
      <div class="hero-actions">
        ${heroPrimaryActionHtml}
        <button class="btn-liquid-secondary" onclick="openDetailsModal(${item.id}, '${mediaType}')">
          ${ICONS.info} Maggiori info
        </button>
        <button class="btn-icon-round" id="heroWatchlistBtn" onclick="toggleHeroWatchlist(this)" title="Aggiungi alla lista">
          ${isSaved ? ICONS.check : ICONS.plus}
        </button>
      </div>
    </div>
  `;
}
