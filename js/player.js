// ============================================================================
// PRECISE & OPTIMIZED PLAYBACK RESUME ENGINE
// ============================================================================
let isNavigatingEpisode = false;
let activePlayerIframe = null;
let currentTvShowData = null;
let currentTvSeasonEpisodes = [];
let currentDrawerSeason = 1;

const playbackSession = {
  active: false,
  receivedPlayerEvent: false,
  isPlaying: false,
  lastSavedAt: 0,
  lastSavedTime: -1,
  dirty: false,
  openedAt: 0,
  expectedStartAt: 0,
  initialSeekSettled: false,
  toastTimer: null
};

function isTrustedPlayerOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  return /^https:\/\/([a-z0-9-]+\.)?(vixsrc|vixcloud)\.[a-z]{2,}(\.[a-z]{2,})?$/i.test(origin);
}

function isFromActivePlayerFrame(source) {
  if (!activePlayerIframe || !activePlayerIframe.contentWindow || !source) return true;
  if (source === activePlayerIframe.contentWindow) return true;
  try {
    if (source.parent === activePlayerIframe.contentWindow) return true;
  } catch (e) {
    // Cross-origin frame access guard
  }
  return false;
}

function parsePlayerMessagePayload(rawData) {
  let payload = rawData;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch (e) {
      return null;
    }
  }
  if (!payload || typeof payload !== 'object') return null;

  // VixSrc's live wrapper (/movie/[id] and /tv/[id]/[s]/[e]) re-posts inner player events as:
  //   { type: 'PLAYER_EVENT', event: { event: 'timeupdate'|'play'|'pause'|'seeked'|'ended', currentTime, duration, data?, video_id } }
  // Also support { type: 'PLAYER_EVENT', data: { ... } }, nested { event: { data: { ... } } }, and flat payloads.
  let container = payload;
  if (payload.event && typeof payload.event === 'object') {
    container = payload.event;
  } else if (payload.data && typeof payload.data === 'object') {
    container = payload.data;
  }

  const nestedData = (container.data && typeof container.data === 'object') ? container.data : null;

  let rawEventName = null;
  if (typeof container.event === 'string') {
    rawEventName = container.event;
  } else if (nestedData && typeof nestedData.event === 'string') {
    rawEventName = nestedData.event;
  } else if (typeof payload.event === 'string') {
    rawEventName = payload.event;
  }

  const pickFiniteNumber = (...candidates) => {
    for (const val of candidates) {
      if (val !== undefined && val !== null && val !== '' && Number.isFinite(Number(val))) {
        return Number(val);
      }
    }
    return undefined;
  };

  const currentTime = pickFiniteNumber(
    container.currentTime,
    container.position,
    container.time,
    nestedData && nestedData.currentTime,
    nestedData && nestedData.position,
    nestedData && nestedData.time,
    payload.currentTime,
    payload.position,
    payload.time
  );

  const duration = pickFiniteNumber(
    container.duration,
    nestedData && nestedData.duration,
    payload.duration
  );

  let eventName = rawEventName ? rawEventName.toLowerCase() : null;
  if (!eventName && currentTime !== undefined) {
    eventName = 'timeupdate';
  }

  if (!eventName && currentTime === undefined) {
    return null;
  }

  return { eventName, currentTime, duration };
}

function prunePlaybackProgressStore() {
  const keys = Object.keys(playbackProgress);
  if (keys.length <= PLAYBACK_CONFIG.maxStoredMediaEntries) return;
  keys.sort((a, b) => (playbackProgress[a]?.updatedAt || 0) - (playbackProgress[b]?.updatedAt || 0));
  const excess = keys.length - PLAYBACK_CONFIG.maxStoredMediaEntries;
  for (let i = 0; i < excess; i++) {
    delete playbackProgress[keys[i]];
  }
}

function persistPlaybackStores() {
  prunePlaybackProgressStore();
  safeWriteStorageJson(STORAGE_KEYS.playbackProgress, playbackProgress);
  safeWriteStorageJson(STORAGE_KEYS.continueWatching, continueWatching);
}

function resolveNextTvEpisodeSync(season, episode) {
  const s = Math.max(1, parseInt(season, 10) || 1);
  const ep = Math.max(1, parseInt(episode, 10) || 1);
  const totalSeasons = currentTvShowData ? (currentTvShowData.number_of_seasons || 1) : 1;

  if (currentTvSeasonEpisodes && currentTvSeasonEpisodes.length > 0) {
    const maxEpInSeason = currentTvSeasonEpisodes[currentTvSeasonEpisodes.length - 1]?.episode_number || currentTvSeasonEpisodes.length;
    if (ep < maxEpInSeason) {
      return { season: s, episode: ep + 1 };
    }
  }
  if (s < totalSeasons) {
    return { season: s + 1, episode: 1 };
  }
  return null;
}

function syncProgressBarInDom(id, progressPercent, mediaType = null) {
  const numId = parseInt(id, 10);
  if (isNaN(numId)) return;
  const clamped = `${Math.min(100, Math.max(0, progressPercent))}%`;
  const type = mediaType ? normalizeMediaType(mediaType) : null;

  const matched = new Set();
  if (type) {
    document.querySelectorAll(`[id="progress-bar-${type}-${numId}"]`).forEach(el => matched.add(el));
    document.querySelectorAll(`[data-progress-id="${numId}"][data-progress-type="${type}"]`).forEach(el => matched.add(el));
  }
  if (matched.size === 0) {
    const legacyEl = document.getElementById(`progress-bar-${numId}`);
    if (legacyEl) matched.add(legacyEl);
    document.querySelectorAll(`[data-progress-id="${numId}"]`).forEach(el => matched.add(el));
  }
  matched.forEach(el => {
    el.style.width = clamped;
  });
}

function savePlaybackProgress(currentTime, duration, options = {}) {
  if (!currentlyPlaying) return;
  const { force = false, markCompleted = false, reason = 'timeupdate' } = options;

  const numId = parseInt(currentlyPlaying.id, 10);
  if (isNaN(numId)) return;

  const mediaType = normalizeMediaType(currentlyPlaying.media_type, currentlyPlaying);
  const isTv = mediaType === 'tv';
  const season = isTv ? Math.max(1, parseInt(currentlyPlaying.season, 10) || 1) : null;
  const episode = isTv ? Math.max(1, parseInt(currentlyPlaying.episode, 10) || 1) : null;

  const parsedTime = Math.max(0, Math.floor(Number(currentTime) || 0));
  const rawDur = Number(duration);
  const parsedDur = (Number.isFinite(rawDur) && rawDur > 0)
    ? Math.floor(rawDur)
    : Math.max(0, Math.floor(Number(currentlyPlaying.duration) || 0));

  currentlyPlaying.currentTime = parsedTime;
  if (parsedDur > 0) {
    currentlyPlaying.duration = parsedDur;
  }

  const completed = markCompleted || isPlaybackCompleted(parsedTime, parsedDur);
  const progress = completed ? 100 : computePlaybackPercent(parsedTime, parsedDur);

  // Always keep shelf progress bars crisp without touching localStorage on every tick
  syncProgressBarInDom(numId, progress, mediaType);

  const now = Date.now();
  const elapsedSinceSave = now - playbackSession.lastSavedAt;
  const timeDelta = Math.abs(parsedTime - playbackSession.lastSavedTime);

  if (!force && !completed && elapsedSinceSave < PLAYBACK_CONFIG.saveIntervalMs && timeDelta < PLAYBACK_CONFIG.saveMinDeltaSec) {
    playbackSession.dirty = true;
    return;
  }

  const key = getMediaKey(numId, mediaType);
  const existingCwIdx = findContinueWatchingIndex(numId, mediaType);

  // Do not create a brand-new 0s-9s Continue Watching entry before minResumeSec (unless TV episode > S1E1 or already tracked)
  const isNewBelowThreshold = !completed &&
    parsedTime < PLAYBACK_CONFIG.minResumeSec &&
    existingCwIdx === -1 &&
    !playbackProgress[key] &&
    (!isTv || (season === 1 && episode === 1));
  if (isNewBelowThreshold) {
    playbackSession.dirty = false;
    return;
  }

  if (isTv) {
    const epKey = getEpisodeKey(season, episode);
    const existing = playbackProgress[key] || {
      key,
      id: numId,
      media_type: 'tv',
      season,
      episode,
      currentTime: 0,
      duration: 0,
      progress: 0,
      completed: false,
      updatedAt: now,
      episodes: {}
    };
    if (!existing.episodes || typeof existing.episodes !== 'object') {
      existing.episodes = {};
    }

    existing.episodes[epKey] = {
      season,
      episode,
      currentTime: parsedTime,
      duration: parsedDur,
      progress,
      completed,
      updatedAt: now
    };

    const nextEp = completed ? resolveNextTvEpisodeSync(season, episode) : null;
    if (completed && nextEp) {
      existing.season = nextEp.season;
      existing.episode = nextEp.episode;
      const nextEpSaved = existing.episodes[getEpisodeKey(nextEp.season, nextEp.episode)];
      existing.currentTime = (nextEpSaved && !nextEpSaved.completed) ? (nextEpSaved.currentTime || 0) : 0;
      existing.duration = (nextEpSaved && !nextEpSaved.completed) ? (nextEpSaved.duration || 0) : 0;
      existing.progress = (nextEpSaved && !nextEpSaved.completed) ? (nextEpSaved.progress || 0) : 0;
      existing.completed = false;
    } else {
      existing.season = season;
      existing.episode = episode;
      existing.currentTime = parsedTime;
      existing.duration = parsedDur;
      existing.progress = progress;
      existing.completed = completed;
    }
    existing.updatedAt = now;
    playbackProgress[key] = existing;

    // Sync continueWatching for TV
    const cwIdx = findContinueWatchingIndex(numId, 'tv');
    if (completed && !nextEp) {
      // Series finale completed -> remove from Continue Watching
      if (cwIdx > -1) continueWatching.splice(cwIdx, 1);
    } else {
      const targetSeason = existing.season;
      const targetEpisode = existing.episode;
      const cwEntry = {
        id: numId,
        media_type: 'tv',
        title: cleanTvTitle(currentlyPlaying.title || (cwIdx > -1 ? continueWatching[cwIdx].title : '')),
        poster_path: currentlyPlaying.poster_path || (cwIdx > -1 ? continueWatching[cwIdx].poster_path : '') || '',
        backdrop_path: currentlyPlaying.backdrop_path || (cwIdx > -1 ? continueWatching[cwIdx].backdrop_path : '') || '',
        vote_average: currentlyPlaying.vote_average || (cwIdx > -1 ? continueWatching[cwIdx].vote_average : '') || '',
        release_date: currentlyPlaying.release_date || (cwIdx > -1 ? continueWatching[cwIdx].release_date : '') || '',
        season: targetSeason,
        episode: targetEpisode,
        currentTime: existing.currentTime,
        duration: existing.duration,
        progress: existing.progress,
        updatedAt: now
      };
      if (cwIdx > -1) continueWatching.splice(cwIdx, 1);
      continueWatching.unshift(cwEntry);
      if (continueWatching.length > PLAYBACK_CONFIG.maxContinueWatching) {
        continueWatching.pop();
      }
    }
  } else {
    // Movie progress
    playbackProgress[key] = {
      key,
      id: numId,
      media_type: 'movie',
      currentTime: parsedTime,
      duration: parsedDur,
      progress,
      completed,
      updatedAt: now
    };

    const cwIdx = findContinueWatchingIndex(numId, 'movie');
    if (completed) {
      if (cwIdx > -1) continueWatching.splice(cwIdx, 1);
    } else {
      const cwEntry = {
        id: numId,
        media_type: 'movie',
        title: cleanTvTitle(currentlyPlaying.title || (cwIdx > -1 ? continueWatching[cwIdx].title : '')),
        poster_path: currentlyPlaying.poster_path || (cwIdx > -1 ? continueWatching[cwIdx].poster_path : '') || '',
        backdrop_path: currentlyPlaying.backdrop_path || (cwIdx > -1 ? continueWatching[cwIdx].backdrop_path : '') || '',
        vote_average: currentlyPlaying.vote_average || (cwIdx > -1 ? continueWatching[cwIdx].vote_average : '') || '',
        release_date: currentlyPlaying.release_date || (cwIdx > -1 ? continueWatching[cwIdx].release_date : '') || '',
        currentTime: parsedTime,
        duration: parsedDur,
        progress,
        updatedAt: now
      };
      if (cwIdx > -1) continueWatching.splice(cwIdx, 1);
      continueWatching.unshift(cwEntry);
      if (continueWatching.length > PLAYBACK_CONFIG.maxContinueWatching) {
        continueWatching.pop();
      }
    }
  }

  persistPlaybackStores();
  playbackSession.lastSavedAt = now;
  playbackSession.lastSavedTime = parsedTime;
  playbackSession.dirty = false;
}

function flushActivePlayback(reason = 'flush') {
  if (!playbackSession.active || !currentlyPlaying) return;
  if (!playbackSession.receivedPlayerEvent && !playbackSession.dirty) return;
  const cur = Math.max(0, Math.floor(Number(currentlyPlaying.currentTime) || 0));
  const dur = Math.max(0, Math.floor(Number(currentlyPlaying.duration) || 0));
  if (playbackSession.dirty || cur !== playbackSession.lastSavedTime) {
    savePlaybackProgress(cur, dur, { force: true, reason });
  }
}

function handlePlaybackEnded(currentTime, duration) {
  if (!currentlyPlaying) return;
  const dur = (duration && duration > 0) ? Math.floor(duration) : (currentlyPlaying.duration || Math.floor(currentTime || 0));
  const cur = dur > 0 ? dur : Math.floor(currentTime || 0);

  savePlaybackProgress(cur, dur, { force: true, markCompleted: true, reason: 'ended' });

  if (currentlyPlaying.media_type === 'tv' && !isNavigatingEpisode) {
    const nextEp = resolveNextTvEpisodeSync(currentlyPlaying.season, currentlyPlaying.episode);
    if (nextEp) {
      navigateTvEpisode(1);
    }
  }
}

// ============================================================================
// EMBED VIDEO POSTMESSAGE LISTENER (WITH ORIGIN & SOURCE VALIDATION)
// ============================================================================
const KNOWN_PLAYER_EVENTS = new Set(['play', 'pause', 'seeked', 'seeking', 'timeupdate', 'ended']);

window.addEventListener('message', (event) => {
  try {
    if (!playbackSession.active || !currentlyPlaying) return;

    // Validate sender iframe (or its nested sub-frame) when available
    if (!isFromActivePlayerFrame(event.source)) return;

    // Validate trusted VixSrc / VixCloud origin
    if (!isTrustedPlayerOrigin(event.origin)) return;

    const parsed = parsePlayerMessagePayload(event.data);
    if (!parsed) return;

    const { eventName, currentTime, duration } = parsed;
    const hasValidTime = currentTime !== undefined && currentTime !== null && Number.isFinite(Number(currentTime)) && Number(currentTime) >= 0;
    const hasValidDur = duration !== undefined && duration !== null && Number.isFinite(Number(duration)) && Number(duration) > 0;

    if (!hasValidTime && (!eventName || !KNOWN_PLAYER_EVENTS.has(eventName))) return;

    // Mark that real player events are active for this session
    if (!playbackSession.receivedPlayerEvent) {
      playbackSession.receivedPlayerEvent = true;
    }

    if (hasValidDur) {
      currentlyPlaying.duration = Math.floor(Number(duration));
    }

    const parsedTime = hasValidTime ? Math.floor(Number(currentTime)) : Math.floor(currentlyPlaying.currentTime || 0);
    const parsedDur = hasValidDur ? Math.floor(Number(duration)) : Math.floor(currentlyPlaying.duration || 0);

    // Guard against initial 0s emit while VixSrc double-iframe + HLS settles on startAt >= 10
    if (
      !playbackSession.initialSeekSettled &&
      playbackSession.expectedStartAt >= PLAYBACK_CONFIG.minResumeSec &&
      eventName !== 'ended' &&
      (!hasValidTime || parsedTime < 5) &&
      (Date.now() - playbackSession.openedAt) < 15000
    ) {
      return;
    }
    if (hasValidTime || (Date.now() - playbackSession.openedAt) >= 15000) {
      playbackSession.initialSeekSettled = true;
    }

    if (eventName === 'play') {
      playbackSession.isPlaying = true;
      if (hasValidTime) {
        const jumpSec = Math.abs(parsedTime - playbackSession.lastSavedTime);
        savePlaybackProgress(parsedTime, parsedDur, { force: jumpSec >= 10, reason: 'play' });
      }
    } else if (eventName === 'pause') {
      playbackSession.isPlaying = false;
      if (hasValidTime || parsedTime >= PLAYBACK_CONFIG.minResumeSec || playbackSession.dirty) {
        savePlaybackProgress(parsedTime, parsedDur, { force: true, reason: 'pause' });
      }
    } else if (eventName === 'seeked' || eventName === 'seeking') {
      if (hasValidTime || parsedTime >= PLAYBACK_CONFIG.minResumeSec || playbackSession.dirty) {
        savePlaybackProgress(parsedTime, parsedDur, { force: true, reason: eventName });
      }
    } else if (eventName === 'ended') {
      playbackSession.isPlaying = false;
      handlePlaybackEnded(parsedTime, parsedDur);
    } else if (hasValidTime) {
      // 'timeupdate' or generic progress message: force immediate save on large scrub/jump >= 10s
      const jumpSec = Math.abs(parsedTime - playbackSession.lastSavedTime);
      savePlaybackProgress(parsedTime, parsedDur, { force: jumpSec >= 10, reason: eventName || 'timeupdate' });

      // Near-end auto-advance guard for TV when player doesn't emit 'ended'
      if (
        currentlyPlaying.media_type === 'tv' &&
        parsedDur > 60 &&
        parsedTime > 0 &&
        parsedTime >= parsedDur - 5 &&
        !isNavigatingEpisode
      ) {
        handlePlaybackEnded(parsedTime, parsedDur);
      }
    }
  } catch (err) {
    console.warn('Player message parse error:', err);
  }
});

// Lifecycle flush hooks so closing/switching tabs never loses exact timestamp
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushActivePlayback('visibilitychange');
  }
});
window.addEventListener('pagehide', () => flushActivePlayback('pagehide'));
window.addEventListener('beforeunload', () => flushActivePlayback('beforeunload'));

// Backward-compatible helpers
function updateContinueWatchingProgress(id, currentTime, duration) {
  if (currentlyPlaying && parseInt(currentlyPlaying.id, 10) === parseInt(id, 10)) {
    savePlaybackProgress(currentTime, duration, { force: false, reason: 'legacy' });
    return;
  }
  const targetId = parseInt(id, 10);
  const item = findContinueWatchingItem(targetId);
  if (item) {
    item.currentTime = Math.max(0, Math.floor(Number(currentTime) || 0));
    item.duration = Math.max(0, Math.floor(Number(duration) || item.duration || 0));
    item.progress = computePlaybackPercent(item.currentTime, item.duration);
    item.updatedAt = Date.now();
    persistPlaybackStores();
    syncProgressBarInDom(targetId, item.progress, item.media_type);
  }
}

function recordContinueWatching(itemData) {
  const targetId = parseInt(itemData.id, 10);
  const mediaType = normalizeMediaType(itemData.media_type, itemData);
  const isTv = mediaType === 'tv';
  const existingIdx = findContinueWatchingIndex(targetId, mediaType);
  const existing = existingIdx > -1 ? continueWatching[existingIdx] : null;

  const season = isTv ? Math.max(1, parseInt(itemData.season || (existing && existing.season) || 1, 10)) : null;
  const episode = isTv ? Math.max(1, parseInt(itemData.episode || (existing && existing.episode) || 1, 10)) : null;

  // Use episode-specific progress for TV (never bleed previous episode's timestamp!)
  let prevTime = 0;
  let prevDur = 0;
  if (isTv) {
    const epProg = getEpisodeProgress(targetId, season, episode);
    if (epProg && !epProg.completed) {
      prevTime = epProg.currentTime || 0;
      prevDur = epProg.duration || 0;
    }
  } else {
    const saved = getSavedMediaProgress(targetId, 'movie');
    if (saved && !saved.completed) {
      prevTime = saved.currentTime || 0;
      prevDur = saved.duration || 0;
    }
  }

  const incomingTime = itemData.currentTime !== undefined ? Math.max(0, Math.floor(itemData.currentTime)) : null;
  const curTime = (incomingTime !== null && (incomingTime > 0 || prevTime < PLAYBACK_CONFIG.minResumeSec || itemData.forceZero))
    ? incomingTime
    : prevTime;
  const incomingDur = itemData.duration !== undefined ? Math.max(0, Math.floor(itemData.duration)) : null;
  const dur = (incomingDur !== null && incomingDur > 0) ? incomingDur : prevDur;
  const progress = itemData.progress !== undefined ? itemData.progress : computePlaybackPercent(curTime, dur);

  if (existingIdx > -1) {
    continueWatching.splice(existingIdx, 1);
  }

  const newEntry = {
    id: targetId,
    media_type: mediaType,
    title: cleanTvTitle(itemData.title || (existing && existing.title) || ''),
    poster_path: itemData.poster_path || (existing && existing.poster_path) || '',
    backdrop_path: itemData.backdrop_path || (existing && existing.backdrop_path) || '',
    vote_average: itemData.vote_average || (existing && existing.vote_average) || '',
    release_date: itemData.release_date || (existing && existing.release_date) || '',
    currentTime: curTime,
    duration: dur,
    progress,
    updatedAt: Date.now()
  };

  if (isTv) {
    newEntry.season = season;
    newEntry.episode = episode;
  }

  continueWatching.unshift(newEntry);
  if (continueWatching.length > PLAYBACK_CONFIG.maxContinueWatching) {
    continueWatching.pop();
  }
  persistPlaybackStores();
}

// ============================================================================
// SUBTLE RESUME TOAST UI
// ============================================================================
function hidePlayerResumeToast() {
  if (playbackSession.toastTimer) {
    clearTimeout(playbackSession.toastTimer);
    playbackSession.toastTimer = null;
  }
  const existing = document.getElementById('playerResumeToast');
  if (existing) existing.remove();
}

function showPlayerResumeToast(startAtSec, mediaType, season = null, episode = null) {
  hidePlayerResumeToast();
  if (!startAtSec || startAtSec < PLAYBACK_CONFIG.minResumeSec) return;

  const container = document.getElementById('playerFrameContainer');
  if (!container) return;

  const timeStr = formatPlaybackTime(startAtSec);
  const label = (mediaType === 'tv' && season && episode)
    ? `Ripreso S${season} E${episode} • ${timeStr}`
    : `Ripreso da ${timeStr}`;

  const toast = document.createElement('div');
  toast.id = 'playerResumeToast';
  toast.className = 'player-resume-toast';
  toast.innerHTML = `
    <span class="player-resume-toast-dot"></span>
    <span class="player-resume-toast-text">${label}</span>
  `;
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add('visible'));

  playbackSession.toastTimer = setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 300);
  }, 4000);
}

// ============================================================================
// TV NAVIGATOR & EPISODE DRAWER (WITH PER-EPISODE PROGRESS)
// ============================================================================
async function setupPlayerTvNavigator(tvId, season, episode) {
  const navEl = document.getElementById('playerTvNavigator');
  if (!navEl) return;
  navEl.style.display = 'inline-flex';

  try {
    if (!currentTvShowData || currentTvShowData.id !== tvId) {
      currentTvShowData = await fetchTmdb(`/tv/${tvId}`);
    }

    const totalSeasons = currentTvShowData ? (currentTvShowData.number_of_seasons || 1) : 1;
    const currentSeasonNum = parseInt(season, 10);
    const currentEpNum = parseInt(episode, 10);
    currentDrawerSeason = currentSeasonNum;

    const epLabel = document.getElementById('playerCurrentEpLabel');
    if (epLabel) epLabel.textContent = `S${currentSeasonNum}:E${currentEpNum}`;

    const seasonData = await fetchTmdb(`/tv/${tvId}/season/${currentSeasonNum}`);
    currentTvSeasonEpisodes = (seasonData && seasonData.episodes) ? seasonData.episodes : [];

    const activeEp = currentTvSeasonEpisodes.find(e => e.episode_number === currentEpNum);
    const titleSub = document.getElementById('playerCurrentEpTitleSub');
    if (titleSub) {
      titleSub.textContent = activeEp && activeEp.name ? `• ${activeEp.name}` : '';
    }

    renderDrawerSeasonSelect(tvId, totalSeasons, currentSeasonNum, currentEpNum);
    renderDrawerEpisodesTrack(currentTvSeasonEpisodes, currentSeasonNum, currentEpNum);
    updateTvNavButtons(currentSeasonNum, currentEpNum, totalSeasons);
  } catch (err) {
    console.error('Error in TV navigator setup:', err);
  }
}

function renderDrawerSeasonSelect(tvId, totalSeasons, activeSeason, activeEpisode) {
  const select = document.getElementById('playerDrawerSeasonSelect');
  if (!select) return;
  select.innerHTML = '';

  for (let s = 1; s <= totalSeasons; s++) {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = `Stagione ${s}`;
    if (s === activeSeason) opt.selected = true;
    select.appendChild(opt);
  }

  select.onchange = () => {
    const selectedSeason = parseInt(select.value, 10);
    const targetEp = (currentlyPlaying && selectedSeason === parseInt(currentlyPlaying.season, 10)) ? parseInt(currentlyPlaying.episode, 10) : 1;
    loadDrawerSeasonEpisodes(tvId, selectedSeason, targetEp);
  };
}

async function loadDrawerSeasonEpisodes(tvId, seasonNum, activeEpNum) {
  currentDrawerSeason = seasonNum;
  const select = document.getElementById('playerDrawerSeasonSelect');
  if (select && parseInt(select.value, 10) !== seasonNum) {
    select.value = seasonNum;
  }

  const track = document.getElementById('playerDrawerEpisodesTrack');
  if (track) {
    track.innerHTML = '<div class="skeleton-box" style="height:140px;border-radius:8px;"></div>'.repeat(4);
  }

  try {
    const seasonData = await fetchTmdb(`/tv/${tvId}/season/${seasonNum}`);
    const episodes = (seasonData && seasonData.episodes) ? seasonData.episodes : [];
    if (currentlyPlaying && seasonNum === parseInt(currentlyPlaying.season, 10)) {
      currentTvSeasonEpisodes = episodes;
    }
    renderDrawerEpisodesTrack(episodes, seasonNum, activeEpNum);
  } catch (e) {
    console.error('Error loading season episodes for drawer:', e);
  }
}

function renderDrawerEpisodesTrack(episodes, seasonNum, activeEpNum) {
  const track = document.getElementById('playerDrawerEpisodesTrack');
  if (!track) return;

  if (!episodes || episodes.length === 0) {
    track.innerHTML = '<p style="color:var(--text-muted);font-size:13px;padding:20px;">Nessun episodio disponibile per questa stagione.</p>';
    return;
  }

  const tvId = currentlyPlaying ? currentlyPlaying.id : null;
  const isCurrentActiveSeason = currentlyPlaying && parseInt(currentlyPlaying.season, 10) === parseInt(seasonNum, 10);

  track.innerHTML = episodes.map(ep => {
    const isCurrentPlayingEp = isCurrentActiveSeason && parseInt(currentlyPlaying.episode, 10) === ep.episode_number;
    const thumb = ep.still_path ? `${TMDB_IMG}/w342${ep.still_path}` : (currentlyPlaying && currentlyPlaying.backdrop_path ? `${TMDB_IMG}/w342${currentlyPlaying.backdrop_path}` : (currentlyPlaying && currentlyPlaying.poster_path ? `${TMDB_IMG}/w342${currentlyPlaying.poster_path}` : ''));
    const runtime = ep.runtime ? `${ep.runtime}m` : '';
    const epName = escapeHtml(ep.name || `Episodio ${ep.episode_number}`);
    const overview = escapeHtml(ep.overview || 'Nessuna descrizione disponibile.');

    const epProg = tvId ? getEpisodeProgress(tvId, seasonNum, ep.episode_number) : null;
    const isWatched = !!(epProg && epProg.completed);
    const hasPartial = !!(epProg && !isWatched && epProg.currentTime >= PLAYBACK_CONFIG.minResumeSec);
    const pct = isWatched ? 100 : (hasPartial ? computePlaybackPercent(epProg.currentTime, epProg.duration) : 0);

    let statusBadge = '';
    if (isCurrentPlayingEp) {
      statusBadge = '<div class="drawer-ep-now-playing">In corso</div>';
    } else if (isWatched) {
      statusBadge = '<div class="drawer-ep-status-badge watched">Visto</div>';
    } else if (hasPartial) {
      statusBadge = `<div class="drawer-ep-status-badge resume">${formatPlaybackTime(epProg.currentTime)}</div>`;
    }

    const progressBarHtml = pct > 0
      ? `<div class="drawer-ep-progress-track"><div class="drawer-ep-progress-fill ${isWatched ? 'watched' : ''}" style="width:${pct}%;"></div></div>`
      : '';

    return `
      <div class="drawer-ep-card ${isCurrentPlayingEp ? 'active' : ''}" onclick="selectDrawerEpisode(${seasonNum}, ${ep.episode_number})">
        <div class="drawer-ep-thumb-wrap">
          ${thumb ? `<img src="${thumb}" alt="${epName}" class="drawer-ep-thumb-img" loading="lazy" />` : `<div class="media-fallback" style="height:100%;">${ICONS.tv}</div>`}
          <div class="drawer-ep-overlay">
            <div class="drawer-ep-play-btn">${ICONS.play}</div>
          </div>
          <div class="drawer-ep-tag-top">
            <span>Ep. ${ep.episode_number}</span>
            ${runtime ? `<span>• ${runtime}</span>` : ''}
          </div>
          ${statusBadge}
          ${progressBarHtml}
        </div>
        <div class="drawer-ep-info">
          <div class="drawer-ep-title">${epName}</div>
          <div class="drawer-ep-synopsis">${overview}</div>
        </div>
      </div>
    `;
  }).join('');

  setTimeout(() => {
    const activeCard = track.querySelector('.drawer-ep-card.active');
    if (activeCard) {
      activeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, 60);
}

function selectDrawerEpisode(season, episode) {
  if (!currentlyPlaying || currentlyPlaying.media_type !== 'tv') return;
  flushActivePlayback('episode-switch');
  const baseTitle = cleanTvTitle(currentlyPlaying.title);
  closePlayerEpisodeDrawer();
  launchTvPlay(
    currentlyPlaying.id,
    parseInt(season, 10),
    parseInt(episode, 10),
    baseTitle,
    currentlyPlaying.poster_path,
    currentlyPlaying.backdrop_path,
    currentlyPlaying.vote_average,
    currentlyPlaying.release_date
  );
}

function togglePlayerEpisodeDrawer() {
  const drawer = document.getElementById('playerEpisodeDrawer');
  if (!drawer) return;
  if (drawer.classList.contains('active')) {
    closePlayerEpisodeDrawer();
  } else {
    openPlayerEpisodeDrawer();
  }
}

function openPlayerEpisodeDrawer() {
  const drawer = document.getElementById('playerEpisodeDrawer');
  const triggerBtn = document.getElementById('playerEpisodesTriggerBtn');
  if (currentlyPlaying && currentlyPlaying.media_type === 'tv' && currentTvSeasonEpisodes.length > 0) {
    renderDrawerEpisodesTrack(currentTvSeasonEpisodes, currentDrawerSeason, parseInt(currentlyPlaying.episode, 10));
  }
  if (drawer) drawer.classList.add('active');
  if (triggerBtn) triggerBtn.classList.add('active');
}

function closePlayerEpisodeDrawer() {
  const drawer = document.getElementById('playerEpisodeDrawer');
  const triggerBtn = document.getElementById('playerEpisodesTriggerBtn');
  if (drawer) drawer.classList.remove('active');
  if (triggerBtn) triggerBtn.classList.remove('active');
}

function updateTvNavButtons(season, episode, totalSeasons) {
  const prevBtn = document.getElementById('playerPrevEpBtn');
  const nextBtn = document.getElementById('playerNextEpBtn');

  if (prevBtn) {
    prevBtn.disabled = (season <= 1 && episode <= 1);
  }
  if (nextBtn) {
    const isLastEpOfSeason = currentTvSeasonEpisodes.length > 0 && episode >= currentTvSeasonEpisodes.length;
    const isLastSeason = season >= totalSeasons;
    nextBtn.disabled = (isLastEpOfSeason && isLastSeason);
  }
}

async function navigateTvEpisode(direction) {
  if (isNavigatingEpisode) return;
  isNavigatingEpisode = true;
  try {
    if (!currentlyPlaying || currentlyPlaying.media_type !== 'tv') return;
    flushActivePlayback('episode-nav');

    const tvId = currentlyPlaying.id;
    let season = parseInt(currentlyPlaying.season || 1, 10);
    let episode = parseInt(currentlyPlaying.episode || 1, 10);
    const totalSeasons = currentTvShowData ? (currentTvShowData.number_of_seasons || 1) : 1;
    const baseTitle = cleanTvTitle(currentlyPlaying.title);

    if (direction === 1) {
      if (currentTvSeasonEpisodes.length > 0 && episode < currentTvSeasonEpisodes.length) {
        episode++;
      } else if (season < totalSeasons) {
        season++;
        episode = 1;
      } else {
        return;
      }
    } else if (direction === -1) {
      if (episode > 1) {
        episode--;
      } else if (season > 1) {
        season--;
        try {
          const prevSeasonData = await fetchTmdb(`/tv/${tvId}/season/${season}`);
          episode = (prevSeasonData && prevSeasonData.episodes && prevSeasonData.episodes.length > 0) ? prevSeasonData.episodes.length : 1;
        } catch (e) {
          episode = 1;
        }
      } else {
        return;
      }
    }

    launchTvPlay(
      tvId,
      season,
      episode,
      baseTitle,
      currentlyPlaying.poster_path,
      currentlyPlaying.backdrop_path,
      currentlyPlaying.vote_average,
      currentlyPlaying.release_date
    );
  } finally {
    setTimeout(() => { isNavigatingEpisode = false; }, 1000);
  }
}

// ============================================================================
// LAUNCH & PLAYER LIFECYCLE
// ============================================================================
function resolveStartAtSeconds(id, mediaType, season = null, episode = null, options = {}) {
  if (options && options.startFromBeginning) return 0;
  if (options && typeof options.startAt === 'number' && !isNaN(options.startAt)) {
    return Math.max(0, Math.floor(options.startAt));
  }

  const type = normalizeMediaType(mediaType);
  if (type === 'tv') {
    const epProg = getEpisodeProgress(id, season, episode);
    if (!epProg || epProg.completed) return 0;
    const t = Math.floor(Number(epProg.currentTime) || 0);
    const d = Math.floor(Number(epProg.duration) || 0);
    if (t < PLAYBACK_CONFIG.minResumeSec || isPlaybackCompleted(t, d)) return 0;
    return t;
  }

  const saved = getSavedMediaProgress(id, 'movie');
  if (!saved || saved.completed) return 0;
  const t = Math.floor(Number(saved.currentTime) || 0);
  const d = Math.floor(Number(saved.duration) || 0);
  if (t < PLAYBACK_CONFIG.minResumeSec || isPlaybackCompleted(t, d)) return 0;
  return t;
}

function launchDirectPlay(id, mediaType, title, posterPath = '', backdropPath = '', rating = '', year = '', options = {}) {
  closeModal();
  const numId = parseInt(id, 10);
  const resolvedType = normalizeMediaType(mediaType);
  const cleanTitle = resolvedType === 'tv' ? cleanTvTitle(title) : title;

  if (resolvedType === 'tv') {
    const resume = getResumeInfo(numId, 'tv');
    const s = options.startFromBeginning ? 1 : (resume.season || 1);
    const ep = options.startFromBeginning ? 1 : (resume.episode || 1);
    launchTvPlay(numId, s, ep, cleanTitle, posterPath, backdropPath, rating, year, options);
    return;
  }

  const startAtSec = resolveStartAtSeconds(numId, 'movie', null, null, options);
  const saved = getSavedMediaProgress(numId, 'movie');
  const savedDur = (saved && saved.duration > 0) ? Math.floor(saved.duration) : 0;

  const itemData = {
    id: numId,
    media_type: 'movie',
    title: cleanTitle,
    poster_path: posterPath,
    backdrop_path: backdropPath,
    vote_average: rating,
    release_date: year,
    currentTime: startAtSec,
    duration: savedDur
  };
  currentlyPlaying = itemData;
  if (startAtSec >= PLAYBACK_CONFIG.minResumeSec || findContinueWatchingIndex(numId, 'movie') > -1) {
    recordContinueWatching(itemData);
  }

  const tvNav = document.getElementById('playerTvNavigator');
  if (tvNav) tvNav.style.display = 'none';
  closePlayerEpisodeDrawer();

  const startAtParam = startAtSec >= PLAYBACK_CONFIG.minResumeSec ? `&startAt=${startAtSec}` : '';
  const url = `https://vixsrc.to/movie/${numId}?primaryColor=FFFFFF&secondaryColor=1A1A1A&autoplay=true&lang=it${startAtParam}`;
  openPlayer(url, cleanTitle, startAtSec);
}

function launchTvPlay(tvId, season, episode, title, posterPath = '', backdropPath = '', rating = '', year = '', options = {}) {
  closeModal();
  const numId = parseInt(tvId, 10);
  const s = Math.max(1, parseInt(season || 1, 10));
  const ep = Math.max(1, parseInt(episode || 1, 10));
  const cleanTitle = cleanTvTitle(title);

  const startAtSec = resolveStartAtSeconds(numId, 'tv', s, ep, options);
  const epProg = getEpisodeProgress(numId, s, ep);
  const savedDur = (epProg && epProg.duration > 0) ? Math.floor(epProg.duration) : 0;

  const itemData = {
    id: numId,
    media_type: 'tv',
    title: cleanTitle,
    poster_path: posterPath,
    backdrop_path: backdropPath,
    vote_average: rating,
    release_date: year,
    season: s,
    episode: ep,
    currentTime: startAtSec,
    duration: savedDur
  };
  currentlyPlaying = itemData;
  if (startAtSec >= PLAYBACK_CONFIG.minResumeSec || findContinueWatchingIndex(numId, 'tv') > -1) {
    recordContinueWatching(itemData);
  }

  setupPlayerTvNavigator(numId, s, ep);

  const startAtParam = startAtSec >= PLAYBACK_CONFIG.minResumeSec ? `&startAt=${startAtSec}` : '';
  const url = `https://vixsrc.to/tv/${numId}/${s}/${ep}?primaryColor=FFFFFF&secondaryColor=1A1A1A&autoplay=true&lang=it${startAtParam}`;
  openPlayer(url, cleanTitle, startAtSec);
}

function openPlayer(url, title, initialSec = 0) {
  const cleanTitle = cleanTvTitle(title);
  document.getElementById('playerMediaTitle').textContent = cleanTitle;

  const tvNav = document.getElementById('playerTvNavigator');
  if (tvNav) {
    tvNav.style.display = (currentlyPlaying && currentlyPlaying.media_type === 'tv') ? 'inline-flex' : 'none';
  }

  hidePlayerResumeToast();

  // Reset session tracking for this video load
  playbackSession.active = true;
  playbackSession.receivedPlayerEvent = false;
  playbackSession.isPlaying = false;
  playbackSession.lastSavedAt = Date.now();
  playbackSession.lastSavedTime = Math.floor(initialSec || 0);
  playbackSession.dirty = false;
  playbackSession.openedAt = Date.now();
  playbackSession.expectedStartAt = Math.floor(initialSec || 0);
  playbackSession.initialSeekSettled = initialSec < PLAYBACK_CONFIG.minResumeSec;

  const frameContainer = document.getElementById('playerFrameContainer');
  frameContainer.innerHTML = '';
  const iframe = document.createElement('iframe');
  iframe.src = url;
  iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen');
  iframe.setAttribute('allowfullscreen', 'true');
  iframe.setAttribute('referrerpolicy', 'origin');
  frameContainer.appendChild(iframe);
  activePlayerIframe = iframe;

  if (initialSec >= PLAYBACK_CONFIG.minResumeSec && currentlyPlaying) {
    showPlayerResumeToast(initialSec, currentlyPlaying.media_type, currentlyPlaying.season, currentlyPlaying.episode);
  }

  const playerModal = document.getElementById('playerModal');
  playerModal.classList.add('active');
  document.body.style.overflow = 'hidden';
  updatePageTitle();
}

function closePlayer() {
  flushActivePlayback('close');
  hidePlayerResumeToast();

  playbackSession.active = false;
  playbackSession.isPlaying = false;
  activePlayerIframe = null;

  const playerModal = document.getElementById('playerModal');
  playerModal.classList.remove('active');
  document.getElementById('playerFrameContainer').innerHTML = '';
  const tvNav = document.getElementById('playerTvNavigator');
  if (tvNav) tvNav.style.display = 'none';
  closePlayerEpisodeDrawer();
  currentTvShowData = null;
  currentTvSeasonEpisodes = [];
  currentlyPlaying = null;

  document.body.style.overflow = '';

  if (currentSection === 'home') {
    renderHomeSection();
  }
  updatePageTitle();
}
