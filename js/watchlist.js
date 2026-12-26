function isItemInWatchlist(id, mediaType = null) {
  const numId = parseInt(id, 10);
  if (mediaType === 'movie' || mediaType === 'tv') {
    return watchlist.some(
      item => parseInt(item.id, 10) === numId && normalizeMediaType(item.media_type, item) === mediaType
    );
  }
  return watchlist.some(item => parseInt(item.id, 10) === numId);
}

function toggleWatchlist(id, mediaType, title, posterPath, rating, year, triggerBtn = null) {
  const numId = parseInt(id, 10);
  const resolvedType = (mediaType === 'tv' || mediaType === 'movie') ? mediaType : null;
  const idx = resolvedType
    ? watchlist.findIndex(item => parseInt(item.id, 10) === numId && normalizeMediaType(item.media_type, item) === resolvedType)
    : watchlist.findIndex(item => parseInt(item.id, 10) === numId);
  let isAdded = false;

  if (idx > -1) {
    watchlist.splice(idx, 1);
    isAdded = false;
  } else {
    let mType = mediaType;
    if (!mType || mType === 'undefined' || mType === 'null') {
      mType = 'movie';
    }
    watchlist.unshift({ 
      id: numId, 
      media_type: mType, 
      title, 
      poster_path: posterPath, 
      vote_average: parseFloat(rating)||0, 
      release_date: year 
    });
    isAdded = true;
  }

  safeWriteStorageJson(STORAGE_KEYS.watchlist, watchlist);
  updateWatchlistBadge();

  // Trigger localized micro-interaction and update button content
  if (triggerBtn) {
    if (triggerBtn.id === 'aiSaveBtn') {
      triggerBtn.innerHTML = `${isAdded ? ICONS.check : ICONS.plus}<span>${isAdded ? 'In lista' : 'Salva'}</span>`;
    } else if (triggerBtn.classList.contains('btn-icon-round')) {
      triggerBtn.innerHTML = isAdded ? ICONS.check : ICONS.plus;
    }
    triggerLocalButtonFeedback(triggerBtn, isAdded);
  } else {
    const modalBtn = document.getElementById('modalWatchlistBtn');
    const heroBtn = document.getElementById('heroWatchlistBtn');
    const aiBtn = document.getElementById('aiSaveBtn');
    if (modalBtn && document.getElementById('detailModal').classList.contains('active')) {
      triggerLocalButtonFeedback(modalBtn, isAdded);
    } else if (heroBtn && currentHeroItem && parseInt(currentHeroItem.id) === numId) {
      triggerLocalButtonFeedback(heroBtn, isAdded);
    } else if (aiBtn && document.getElementById('aiMatcherView').classList.contains('active')) {
      aiBtn.innerHTML = `${isAdded ? ICONS.check : ICONS.plus}<span>${isAdded ? 'In lista' : 'Salva'}</span>`;
      triggerLocalButtonFeedback(aiBtn, isAdded);
    }
  }

  const modalBtn = document.getElementById('modalWatchlistBtn');
  if (modalBtn) modalBtn.innerHTML = isItemInWatchlist(numId, resolvedType) ? ICONS.check : ICONS.plus;

  const heroBtn = document.getElementById('heroWatchlistBtn');
  if (heroBtn && currentHeroItem && parseInt(currentHeroItem.id, 10) === numId) {
    heroBtn.innerHTML = isItemInWatchlist(numId, resolvedType) ? ICONS.check : ICONS.plus;
  }

  if (document.getElementById('watchlistView').classList.contains('active')) {
    renderWatchlistGrid();
  }
}

function clearWatchlist() {
  if (watchlist.length === 0) return;
  if (confirm('Vuoi davvero rimuovere tutti i film e serie TV salvati dalla tua lista?')) {
    watchlist = [];
    localStorage.removeItem('fs_watchlist');
    updateWatchlistBadge();
    renderWatchlistGrid();
  }
}

function updateWatchlistBadge() {
  document.getElementById('watchlistCount').textContent = watchlist.length;
}

function toggleWatchlistView() {
  const isCurrentlyActive = document.getElementById('watchlistView').classList.contains('active');
  if (isCurrentlyActive) {
    navigateToSection(currentSection);
  } else {
    switchView('watchlist');
    renderWatchlistGrid();
  }
}

function renderWatchlistGrid() {
  const grid = document.getElementById('watchlistGrid');
  const clearBtn = document.getElementById('clearWatchlistBtn');
  if (clearBtn) clearBtn.style.display = watchlist.length > 0 ? 'inline-flex' : 'none';

  if (watchlist.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
        <h3 style="font-size:18px;font-weight:700;margin-bottom:6px;color:#fff;">La tua lista è vuota</h3>
        <p>Aggiungi film e serie TV cliccando sull'icona + per ritrovarli facilmente qui.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = watchlist.map(item => renderStandardCard(item)).join('');
}
