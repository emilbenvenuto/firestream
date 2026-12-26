// ============================================================================
// APP STATE & PLAYBACK PROGRESS STORAGE
// ============================================================================
const STORAGE_KEYS = {
  watchlist: 'fs_watchlist',
  continueWatching: 'fs_continue_watching',
  playbackProgress: 'fs_playback_progress'
};

const PLAYBACK_CONFIG = {
  minResumeSec: 10,          // Ignore startAt below 10s
  completeRatio: 0.93,       // >= 93% watched counts as completed
  completeTailSec: 20,       // Within last 20s (for media >= 5m) counts as completed
  saveIntervalMs: 6000,      // Throttle localStorage writes during normal playback
  saveMinDeltaSec: 5,        // Or write when timestamp moved >= 5s
  maxContinueWatching: 20,
  maxStoredMediaEntries: 200
};

function safeReadStorageJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed !== null && parsed !== undefined ? parsed : fallback;
  } catch (err) {
    console.warn(`[FireStream] Failed to parse localStorage key "${key}":`, err);
    return fallback;
  }
}

function safeWriteStorageJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`[FireStream] Failed to write localStorage key "${key}":`, err);
    return false;
  }
}

// App State
let currentSection = 'home';
let currentHeroItem = null;
let currentlyPlaying = null;
let searchDebounceTimer = null;

let watchlist = safeReadStorageJson(STORAGE_KEYS.watchlist, []);
if (!Array.isArray(watchlist)) watchlist = [];

let continueWatching = safeReadStorageJson(STORAGE_KEYS.continueWatching, []);
if (!Array.isArray(continueWatching)) continueWatching = [];

let playbackProgress = safeReadStorageJson(STORAGE_KEYS.playbackProgress, {});
if (!playbackProgress || typeof playbackProgress !== 'object' || Array.isArray(playbackProgress)) {
  playbackProgress = {};
}

// ============================================================================
// PLAYBACK KEY & FORMATTING HELPERS
// ============================================================================
function normalizeMediaType(mediaType, item = null) {
  if (mediaType === 'tv' || mediaType === 'movie') return mediaType;
  if (item) {
    if (item.media_type === 'tv' || item.media_type === 'movie') return item.media_type;
    if (item.first_air_date || item.number_of_seasons !== undefined || (item.season && item.episode)) {
      return 'tv';
    }
  }
  return 'movie';
}

function getMediaKey(id, mediaType) {
  const numId = parseInt(id, 10);
  const type = normalizeMediaType(mediaType);
  return `${type}:${numId}`;
}

function getEpisodeKey(season, episode) {
  const s = Math.max(1, parseInt(season, 10) || 1);
  const ep = Math.max(1, parseInt(episode, 10) || 1);
  return `S${s}E${ep}`;
}

function formatPlaybackTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}

function formatRemainingTime(currentTime, duration) {
  const dur = Math.floor(Number(duration) || 0);
  const cur = Math.max(0, Math.floor(Number(currentTime) || 0));
  if (dur <= 0 || cur >= dur) return '';
  const remainingSec = dur - cur;
  if (remainingSec < 60) return '<1m rimasto';
  const totalMins = Math.ceil(remainingSec / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m rimasti` : `${hrs}h rimaste`;
  }
  return `${mins}m rimasti`;
}

function computePlaybackPercent(currentTime, duration) {
  const cur = Math.max(0, Number(currentTime) || 0);
  const dur = Number(duration) || 0;
  if (dur <= 0 || cur <= 0) return 0;
  const raw = Math.round((cur / dur) * 100);
  return Math.min(100, Math.max(1, raw));
}

function isPlaybackCompleted(currentTime, duration) {
  const cur = Math.max(0, Number(currentTime) || 0);
  const dur = Number(duration) || 0;
  if (dur <= 0 || cur <= 0) return false;
  if (cur / dur >= PLAYBACK_CONFIG.completeRatio) return true;
  if (dur >= 300 && (dur - cur) <= PLAYBACK_CONFIG.completeTailSec) return true;
  return false;
}

function findContinueWatchingIndex(id, mediaType = null) {
  const numId = parseInt(id, 10);
  if (isNaN(numId)) return -1;
  if (mediaType === 'movie' || mediaType === 'tv') {
    const exact = continueWatching.findIndex(
      i => parseInt(i.id, 10) === numId && normalizeMediaType(i.media_type, i) === mediaType
    );
    if (exact > -1) return exact;
  }
  return continueWatching.findIndex(i => parseInt(i.id, 10) === numId);
}

function findContinueWatchingItem(id, mediaType = null) {
  const idx = findContinueWatchingIndex(id, mediaType);
  return idx > -1 ? continueWatching[idx] : null;
}

function getSavedMediaProgress(id, mediaType) {
  const numId = parseInt(id, 10);
  if (isNaN(numId)) return null;
  const type = normalizeMediaType(mediaType);
  const key = getMediaKey(numId, type);
  if (playbackProgress[key]) {
    return playbackProgress[key];
  }
  const cw = findContinueWatchingItem(numId, type);
  if (cw && normalizeMediaType(cw.media_type, cw) === type) {
    return cw;
  }
  return null;
}

function getEpisodeProgress(tvId, season, episode) {
  const numId = parseInt(tvId, 10);
  if (isNaN(numId)) return null;
  const entry = playbackProgress[getMediaKey(numId, 'tv')];
  if (!entry) return null;

  const s = Math.max(1, parseInt(season, 10) || 1);
  const ep = Math.max(1, parseInt(episode, 10) || 1);
  const epKey = getEpisodeKey(s, ep);

  if (entry.episodes && entry.episodes[epKey]) {
    return entry.episodes[epKey];
  }
  if (parseInt(entry.season, 10) === s && parseInt(entry.episode, 10) === ep) {
    return {
      season: s,
      episode: ep,
      currentTime: Math.floor(Number(entry.currentTime) || 0),
      duration: Math.floor(Number(entry.duration) || 0),
      progress: entry.progress || computePlaybackPercent(entry.currentTime, entry.duration),
      completed: !!entry.completed,
      updatedAt: entry.updatedAt || 0
    };
  }
  return null;
}

function getResumeInfo(id, mediaType) {
  const numId = parseInt(id, 10);
  const type = normalizeMediaType(mediaType);
  const isTv = type === 'tv';
  const saved = getSavedMediaProgress(numId, type);
  const cw = findContinueWatchingItem(numId, type);

  if (!saved && !cw) {
    return {
      hasProgress: false,
      canResume: false,
      isCompleted: false,
      currentTime: 0,
      duration: 0,
      progress: 0,
      season: isTv ? 1 : null,
      episode: isTv ? 1 : null,
      timeFormatted: '0:00',
      remainingLabel: '',
      buttonLabel: 'Guarda ora',
      shortLabel: '',
      overlayLabel: 'Riproduci'
    };
  }

  const season = isTv ? Math.max(1, parseInt((cw && cw.season) || (saved && saved.season) || 1, 10)) : null;
  const episode = isTv ? Math.max(1, parseInt((cw && cw.episode) || (saved && saved.episode) || 1, 10)) : null;

  let curTime = 0;
  let dur = 0;
  let completed = false;

  if (isTv) {
    const epProg = getEpisodeProgress(numId, season, episode);
    if (epProg) {
      curTime = Math.floor(Number(epProg.currentTime) || 0);
      dur = Math.floor(Number(epProg.duration) || 0);
      completed = !!epProg.completed || isPlaybackCompleted(curTime, dur);
    } else if (cw) {
      curTime = Math.floor(Number(cw.currentTime) || 0);
      dur = Math.floor(Number(cw.duration) || 0);
      completed = isPlaybackCompleted(curTime, dur);
    }
  } else {
    curTime = Math.floor(Number((saved && saved.currentTime) ?? (cw && cw.currentTime) ?? 0));
    dur = Math.floor(Number((saved && saved.duration) ?? (cw && cw.duration) ?? 0));
    completed = !!(saved && saved.completed) || isPlaybackCompleted(curTime, dur);
  }

  const progress = completed ? 100 : computePlaybackPercent(curTime, dur);
  const hasTimestampResume = !completed && curTime >= PLAYBACK_CONFIG.minResumeSec;
  const isNextEpisodeQueued = isTv && !!cw && !completed && curTime < PLAYBACK_CONFIG.minResumeSec && (season > 1 || episode > 1);
  const canResume = hasTimestampResume || isNextEpisodeQueued;
  const hasProgress = canResume || (!!cw && !completed);
  const timeFormatted = formatPlaybackTime(curTime);
  const remainingLabel = hasTimestampResume ? formatRemainingTime(curTime, dur) : '';

  let buttonLabel = 'Guarda ora';
  let shortLabel = '';
  let overlayLabel = 'Riproduci';

  if (isTv) {
    if (hasTimestampResume) {
      buttonLabel = `Riprendi S${season} E${episode} • ${timeFormatted}`;
      shortLabel = `S${season} E${episode} • ${timeFormatted}${remainingLabel ? ` (${remainingLabel})` : ''}`;
      overlayLabel = `Riprendi S${season} E${episode} • ${timeFormatted}`;
    } else if (isNextEpisodeQueued) {
      buttonLabel = `Riprendi S${season} E${episode}`;
      shortLabel = `Prossimo: S${season} E${episode}`;
      overlayLabel = `Riprendi S${season} E${episode}`;
    } else if (cw && !completed) {
      buttonLabel = `Riprendi S${season} E${episode}`;
      shortLabel = `S${season} E${episode}`;
      overlayLabel = `Riprendi S${season} E${episode}`;
    }
  } else {
    if (hasTimestampResume) {
      buttonLabel = `Riprendi da ${timeFormatted}`;
      shortLabel = remainingLabel ? `${timeFormatted} • ${remainingLabel}` : timeFormatted;
      overlayLabel = `Riprendi da ${timeFormatted}`;
    } else if (cw && !completed) {
      buttonLabel = 'Riprendi';
      shortLabel = '';
      overlayLabel = 'Riprendi';
    }
  }

  return {
    hasProgress,
    canResume,
    isCompleted: completed,
    currentTime: curTime,
    duration: dur,
    progress,
    season,
    episode,
    timeFormatted,
    remainingLabel,
    buttonLabel,
    shortLabel,
    overlayLabel
  };
}

// ============================================================================
// INITIALIZE & MIGRATE LEGACY CONTINUE WATCHING DATA
// ============================================================================
(function migratePlaybackStorage() {
  let cwDirty = false;
  let progDirty = false;
  const seenKeys = new Set();
  const healedContinueWatching = [];

  for (const item of continueWatching) {
    if (!item || !item.id) {
      cwDirty = true;
      continue;
    }
    const numId = parseInt(item.id, 10);
    if (isNaN(numId)) {
      cwDirty = true;
      continue;
    }

    const type = normalizeMediaType(item.media_type, item);
    const key = getMediaKey(numId, type);
    if (seenKeys.has(key)) {
      cwDirty = true;
      continue;
    }
    seenKeys.add(key);

    if (item.media_type !== type) {
      item.media_type = type;
      cwDirty = true;
    }
    if (type === 'movie' && (item.season !== undefined || item.episode !== undefined)) {
      delete item.season;
      delete item.episode;
      cwDirty = true;
    }

    const curTime = Math.max(0, Math.floor(Number(item.currentTime) || 0));
    const dur = Math.max(0, Math.floor(Number(item.duration) || 0));
    item.id = numId;
    item.currentTime = curTime;
    item.duration = dur;
    item.progress = computePlaybackPercent(curTime, dur);
    if (!item.updatedAt) item.updatedAt = Date.now();

    healedContinueWatching.push(item);

    // Seed structured playbackProgress from legacy continueWatching if missing
    if (!playbackProgress[key]) {
      const completed = isPlaybackCompleted(curTime, dur);
      if (type === 'tv') {
        const s = Math.max(1, parseInt(item.season, 10) || 1);
        const ep = Math.max(1, parseInt(item.episode, 10) || 1);
        const epKey = getEpisodeKey(s, ep);
        playbackProgress[key] = {
          key,
          id: numId,
          media_type: 'tv',
          season: s,
          episode: ep,
          currentTime: curTime,
          duration: dur,
          progress: item.progress,
          completed,
          updatedAt: item.updatedAt,
          episodes: {
            [epKey]: {
              season: s,
              episode: ep,
              currentTime: curTime,
              duration: dur,
              progress: item.progress,
              completed,
              updatedAt: item.updatedAt
            }
          }
        };
      } else {
        playbackProgress[key] = {
          key,
          id: numId,
          media_type: 'movie',
          currentTime: curTime,
          duration: dur,
          progress: item.progress,
          completed,
          updatedAt: item.updatedAt
        };
      }
      progDirty = true;
    }
  }

  continueWatching = healedContinueWatching;
  if (cwDirty) {
    safeWriteStorageJson(STORAGE_KEYS.continueWatching, continueWatching);
  }
  if (progDirty) {
    safeWriteStorageJson(STORAGE_KEYS.playbackProgress, playbackProgress);
  }
})();

// Cached Data
let cachedData = {
  trending: [],
  popularMovies: [],
  topRatedMovies: [],
  actionMovies: [],
  popularTv: [],
  topRatedTv: []
};

// AI Matcher State
let aiDeck = [];
let aiCurrentIndex = 0;
let aiIsAnimating = false;

// View State
let currentView = 'home';
