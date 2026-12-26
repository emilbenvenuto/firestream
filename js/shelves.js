function renderShelves(shelves) {
  const container = document.getElementById('shelvesContainer');
  container.innerHTML = '';

  shelves.forEach(shelf => {
    if (!shelf.items || shelf.items.length === 0) return;

    const shelfEl = document.createElement('section');
    shelfEl.className = 'shelf-row';
    shelfEl.id = shelf.id;

    const isTop10 = shelf.type === 'top10';
    const sliderId = `track-${shelf.id}`;

    let cardsHtml = '';
    if (isTop10) {
      cardsHtml = shelf.items.map((item, idx) => renderTop10Card(item, idx + 1)).join('');
    } else {
      cardsHtml = shelf.items.map(item => renderStandardCard(item, shelf.type === 'continue')).join('');
    }

    shelfEl.innerHTML = `
      <div class="shelf-header">
        <h2 class="shelf-title">
          <span class="shelf-title-icon">${shelf.icon}</span>
          ${shelf.title}
        </h2>
      </div>
      <div class="slider-track-wrapper">
        <button class="slider-arrow left disabled" onclick="scrollCarousel('${sliderId}', -1)" title="Scorri a sinistra">
          <div class="arrow-circle">${ICONS.arrowL}</div>
        </button>
        <div class="slider-track" id="${sliderId}">
          ${cardsHtml}
        </div>
        <button class="slider-arrow right" onclick="scrollCarousel('${sliderId}', 1)" title="Scorri a destra">
          <div class="arrow-circle">${ICONS.arrowR}</div>
        </button>
      </div>
    `;

    container.appendChild(shelfEl);

    const trackEl = shelfEl.querySelector('.slider-track');
    if (trackEl) {
      trackEl.scrollLeft = 0;
      trackEl.addEventListener('scroll', () => updateTrackArrows(trackEl), { passive: true });
      setTimeout(() => {
        trackEl.scrollLeft = 0;
        updateTrackArrows(trackEl);
      }, 60);
    }
  });
}

function updateTrackArrows(trackEl) {
  if (!trackEl) return;
  const wrapper = trackEl.closest('.slider-track-wrapper');
  if (!wrapper) return;
  const leftBtn = wrapper.querySelector('.slider-arrow.left');
  const rightBtn = wrapper.querySelector('.slider-arrow.right');
  
  const isAtStart = trackEl.scrollLeft <= 6;
  const isAtEnd = trackEl.scrollLeft + trackEl.clientWidth >= trackEl.scrollWidth - 6;

  if (leftBtn) leftBtn.classList.toggle('disabled', isAtStart);
  if (rightBtn) rightBtn.classList.toggle('disabled', isAtEnd);
}

function renderStandardCard(item, isContinue = false) {
  const numId = parseInt(item.id);
  const title = item.title || item.name || '';
  const poster = item.poster_path ? `${TMDB_IMG}/w342${item.poster_path}` : '';
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  const isTv = item.media_type === 'tv' || !!item.first_air_date || (item.number_of_seasons !== undefined);
  const mediaType = item.media_type || (isTv ? 'tv' : 'movie');

  // Check availability on VixSrc (or TMDB release fallback)
  const available = typeof isTitleAvailable === 'function' ? isTitleAvailable(item, mediaType) : true;

  // Check resume state via @resume's getResumeInfo helper (with backward-compatible fallback)
  const resumeInfo = typeof getResumeInfo === 'function' ? getResumeInfo(numId, mediaType) : null;
  const savedProg = continueWatching.find(i => parseInt(i.id) === numId && (!i.media_type || i.media_type === mediaType));
  const hasProgress = resumeInfo ? resumeInfo.hasProgress : (isContinue || !!savedProg);
  const effectiveProgItem = resumeInfo && resumeInfo.hasProgress ? resumeInfo : (savedProg || item);
  const currentTimeSec = effectiveProgItem.currentTime || 0;
  const minResumeSec = (typeof PLAYBACK_CONFIG !== 'undefined' && PLAYBACK_CONFIG.minResumeSec) ? PLAYBACK_CONFIG.minResumeSec : 10;
  const hasMeaningfulTime = currentTimeSec >= minResumeSec;
  const progress = hasMeaningfulTime
    ? (effectiveProgItem.progress || (effectiveProgItem.currentTime && effectiveProgItem.duration ? Math.round((effectiveProgItem.currentTime / effectiveProgItem.duration) * 100) : 0))
    : 0;

  const initialRating = item.vote_average ? parseFloat(item.vote_average).toFixed(1) : '';
  const ratingBadgeId = `rating-badge-${numId}-${Math.floor(Math.random()*10000)}`;

  const imgBlock = poster
    ? `<img src="${poster}" alt="${escapeHtml(title)}" loading="lazy" />`
    : `<div class="media-fallback">${isTv ? ICONS.tv : ICONS.film}<span>${escapeHtml(title)}</span></div>`;

  const progressHtml = (available && hasProgress && hasMeaningfulTime && progress > 0)
    ? `<div class="progress-bar-wrap"><div class="progress-bar-fill" id="progress-bar-${mediaType}-${numId}" data-progress-id="${numId}" data-progress-type="${mediaType}" style="width:${progress}%;"></div></div>`
    : '';

  let continueSubText = '';
  if (resumeInfo && resumeInfo.shortLabel) {
    continueSubText = resumeInfo.shortLabel;
  } else if (hasMeaningfulTime) {
    const epPrefix = (isTv && effectiveProgItem.season && effectiveProgItem.episode)
      ? `S${effectiveProgItem.season}:E${effectiveProgItem.episode} • `
      : '';
    const timeText = typeof formatPlaybackTime === 'function'
      ? formatPlaybackTime(currentTimeSec)
      : `${Math.floor(currentTimeSec / 60)}m`;
    continueSubText = `${epPrefix}${timeText}`;
  } else if (isTv && effectiveProgItem.season && effectiveProgItem.episode) {
    continueSubText = `S${effectiveProgItem.season} E${effectiveProgItem.episode}`;
  }

  const subInfo = !available
    ? `${year ? `<span>${year}</span>` : ''}<span style="color:rgba(255,140,140,0.95);font-weight:700;">Non disponibile</span>`
    : ((isContinue || (hasProgress && isTv && effectiveProgItem.season && effectiveProgItem.episode)) && continueSubText
        ? `<span>${continueSubText}</span>`
        : `${year ? `<span>${year}</span>` : ''}${initialRating ? `<span class="media-rating" id="${ratingBadgeId}">${ICONS.star} ${initialRating}</span>` : ''}`);

  const overlayLabel = resumeInfo && resumeInfo.hasProgress && resumeInfo.overlayLabel
    ? resumeInfo.overlayLabel
    : (hasProgress
        ? (currentTimeSec >= 60 ? `Riprendi da ${Math.floor(currentTimeSec/60)}m` : 'Riprendi')
        : 'Riproduci');

  const unavailableBadgeHtml = !available
    ? `<div class="unavailable-pill" style="position:absolute;top:8px;left:8px;z-index:2;padding:3px 8px;border-radius:999px;background:rgba(15,15,20,0.82);border:1px solid rgba(255,255,255,0.18);color:rgba(255,255,255,0.85);font-size:10px;font-weight:700;letter-spacing:0.2px;backdrop-filter:blur(8px);">Non disponibile</div>`
    : '';

  const overlayHtml = available
    ? `<div class="media-overlay">
          <div class="media-play-pill" onclick="handleCardDirectPlay(event, ${numId}, '${mediaType}', '${escapeHtml(title).replace(/'/g, "\\'")}', '${item.poster_path||''}', '${item.backdrop_path||''}', '${initialRating}', '${year}', ${hasProgress})" title="${overlayLabel}">${ICONS.play}</div>
          <div style="font-size:11px;font-weight:800;color:#fff;text-align:center;text-shadow:0 2px 6px rgba(0,0,0,0.8);">${overlayLabel}</div>
        </div>`
    : `<div class="media-overlay" style="background:rgba(10,10,14,0.68);">
          <div style="width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.18);color:rgba(255,255,255,0.75);margin-bottom:6px;">${ICONS.unavailable || ICONS.info}</div>
          <div style="font-size:11px;font-weight:700;color:rgba(255,255,255,0.85);text-align:center;">Non disponibile</div>
        </div>`;

  return `
    <div class="media-card${available ? '' : ' media-card--unavailable'}" onclick="openDetailsModal(${numId}, '${mediaType}')">
      <div class="media-poster"${available ? '' : ' style="opacity:0.78;"'}>
        ${imgBlock}
        ${unavailableBadgeHtml}
        ${progressHtml}
        ${overlayHtml}
      </div>
      <div class="media-info">
        <div class="media-title">${escapeHtml(title)}</div>
        <div class="media-sub">
          ${subInfo}
        </div>
      </div>
    </div>
  `;
}

function handleCardDirectPlay(e, id, mediaType, title, posterPath, backdropPath, rating, year, isContinue) {
  if (e) {
    e.stopPropagation();
    e.preventDefault();
  }
  const numId = parseInt(id);
  let mType = mediaType;
  if (!mType || mType === 'undefined' || mType === 'null') {
    const savedW = watchlist.find(i => parseInt(i.id) === numId);
    const savedC = continueWatching.find(i => parseInt(i.id) === numId);
    mType = (savedW && savedW.media_type) || (savedC && savedC.media_type) || 'movie';
  }

  // Never launch a 404 player for unavailable titles — open details modal instead
  if (typeof isTitleAvailable === 'function' && !isTitleAvailable(numId, mType)) {
    openDetailsModal(numId, mType);
    return;
  }

  const savedC = continueWatching.find(i => parseInt(i.id) === numId && (!i.media_type || i.media_type === mType));
  if (isContinue || savedC) {
    resumeDirectFromContinue(numId, mType);
  } else if (mType === 'tv') {
    launchTvPlay(numId, 1, 1, title, posterPath, backdropPath, rating, year);
  } else {
    launchDirectPlay(numId, 'movie', title, posterPath, backdropPath, rating, year);
  }
}

function resumeDirectFromContinue(id, mediaType = null) {
  const targetId = parseInt(id);
  const item = continueWatching.find(i => parseInt(i.id) === targetId && (!mediaType || !i.media_type || i.media_type === mediaType));
  if (!item) return;
  const mType = item.media_type === 'tv' ? 'tv' : 'movie';
  if (typeof isTitleAvailable === 'function' && !isTitleAvailable(targetId, mType)) {
    openDetailsModal(targetId, mType);
    return;
  }
  const isTv = mType === 'tv';
  const cleanTitle = cleanTvTitle(item.title || '');
  if (isTv) {
    launchTvPlay(item.id, item.season || 1, item.episode || 1, cleanTitle, item.poster_path || '', item.backdrop_path || '', item.vote_average || '', item.release_date || '');
  } else {
    launchDirectPlay(item.id, 'movie', cleanTitle, item.poster_path || '', item.backdrop_path || '', item.vote_average || '', item.release_date || '');
  }
}

function renderTop10Card(item, rank) {
  const numId = parseInt(item.id);
  const title = item.title || item.name || '';
  const poster = item.poster_path ? `${TMDB_IMG}/w342${item.poster_path}` : '';
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  const isTv = item.media_type === 'tv' || !!item.first_air_date;
  const mediaType = isTv ? 'tv' : 'movie';

  const available = typeof isTitleAvailable === 'function' ? isTitleAvailable(item, mediaType) : true;
  const resumeInfo = typeof getResumeInfo === 'function' ? getResumeInfo(numId, mediaType) : null;
  const savedProg = continueWatching.find(i => parseInt(i.id) === numId && (!i.media_type || i.media_type === mediaType));
  const hasProgress = resumeInfo ? resumeInfo.hasProgress : !!savedProg;
  const currentTimeSec = (resumeInfo && resumeInfo.currentTime) || (savedProg && savedProg.currentTime) || 0;
  const overlayLabel = resumeInfo && resumeInfo.hasProgress && resumeInfo.overlayLabel
    ? resumeInfo.overlayLabel
    : (hasProgress
        ? (currentTimeSec >= 60 ? `Riprendi da ${Math.floor(currentTimeSec / 60)}m` : 'Riprendi')
        : 'Riproduci');

  const initialRating = item.vote_average ? parseFloat(item.vote_average).toFixed(1) : '';

  const imgBlock = poster
    ? `<img src="${poster}" alt="${escapeHtml(title)}" loading="lazy" />`
    : `<div class="media-fallback">${isTv ? ICONS.tv : ICONS.film}</div>`;

  const overlayHtml = available
    ? `<div class="media-overlay">
            <div class="media-play-pill" onclick="handleCardDirectPlay(event, ${numId}, '${mediaType}', '${escapeHtml(title).replace(/'/g, "\\'")}', '${item.poster_path||''}', '${item.backdrop_path||''}', '${initialRating}', '${year}', ${hasProgress})" title="${overlayLabel}">${ICONS.play}</div>
            <div style="font-size:11px;font-weight:800;color:#fff;text-align:center;text-shadow:0 2px 6px rgba(0,0,0,0.8);">${overlayLabel}</div>
          </div>`
    : `<div class="media-overlay" style="background:rgba(10,10,14,0.68);">
            <div style="font-size:11px;font-weight:700;color:rgba(255,255,255,0.85);text-align:center;">Non disponibile</div>
          </div>`;

  return `
    <div class="top10-card" onclick="openDetailsModal(${numId}, '${mediaType}')">
      <div class="top10-rank">${rank}</div>
      <div class="top10-poster-wrap">
        <div class="top10-poster">
          ${imgBlock}
          ${overlayHtml}
        </div>
      </div>
    </div>
  `;
}

function scrollCarousel(trackId, direction) {
  const track = document.getElementById(trackId);
  if (!track) return;
  const scrollAmount = track.clientWidth * 0.75 * direction;
  track.scrollBy({ left: scrollAmount, behavior: 'smooth' });
  setTimeout(() => updateTrackArrows(track), 350);
}
