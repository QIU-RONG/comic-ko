const SETTINGS_KEY = 'comic_ko_settings_v1';
const RECORDS_KEY = 'comic_ko_records_v1';

const VALID_DIFFICULTIES = new Set(['easy', 'normal', 'hard', 'master']);
const VALID_HISTORY_MODES = new Set(['off', 'mini', 'full']);
const VALID_SHAKE_LEVELS = new Set(['standard', 'soft', 'off']);
const VALID_BGM_PREFS = new Set(['auto', 'rooftop', 'boss', 'select', 'training']);
const GRADE_RANK = Object.freeze({ C: 1, B: 2, A: 3, S: 4 });
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function prefersReducedMotion() {
  try {
    return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
}

const DEFAULT_SETTINGS = Object.freeze({
  difficulty: 'normal',
  muted: false,
  bgmTrack: 'auto',
  bgmVolume: 0.7,
  sfxVolume: 1.0,
  touchForced: false,
  historyMode: 'off',
  shakeLevel: 'standard',
  reduceFlash: false,
});

const memoryStore = new Map();

function safeGetItem(key) {
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.getItem === 'function') {
      const val = ls.getItem(key);
      if (val !== null && val !== undefined) return val;
      return memoryStore.has(key) ? memoryStore.get(key) : null;
    }
  } catch {
    // 禁存储或无痕模式下静默降级至内存存储
  }
  return memoryStore.has(key) ? memoryStore.get(key) : null;
}

function safeSetItem(key, value) {
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.setItem === 'function') {
      ls.setItem(key, value);
      memoryStore.delete(key);
      return;
    }
  } catch {
    // 禁存储、配额满或无痕模式下静默降级至内存存储
  }
  memoryStore.set(key, value);
}

function readJson(key) {
  const raw = safeGetItem(key);
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    safeSetItem(key, JSON.stringify(value));
  } catch {
    // 序列化或存储异常时忽略，不影响主流程
  }
}

function toNonNegInt(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function createDefaultRecords() {
  return {
    totalMatches: 0,
    wins: 0,
    losses: 0,
    currentStreak: 0,
    bestStreak: 0,
    bestCombo: 0,
    bestDamage: 0,
    perHero: {},
    arcadeBestByHero: {},
    trialsCompleted: {},
  };
}

function clampUnit(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const defaultReduce = prefersReducedMotion();
  return {
    difficulty: VALID_DIFFICULTIES.has(src.difficulty) ? src.difficulty : DEFAULT_SETTINGS.difficulty,
    muted: typeof src.muted === 'boolean' ? src.muted : DEFAULT_SETTINGS.muted,
    bgmTrack: VALID_BGM_PREFS.has(src.bgmTrack) ? src.bgmTrack : DEFAULT_SETTINGS.bgmTrack,
    bgmVolume: clampUnit(src.bgmVolume, DEFAULT_SETTINGS.bgmVolume),
    sfxVolume: clampUnit(src.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    touchForced: typeof src.touchForced === 'boolean' ? src.touchForced : DEFAULT_SETTINGS.touchForced,
    historyMode: VALID_HISTORY_MODES.has(src.historyMode) ? src.historyMode : DEFAULT_SETTINGS.historyMode,
    shakeLevel: VALID_SHAKE_LEVELS.has(src.shakeLevel) ? src.shakeLevel : (defaultReduce ? 'soft' : DEFAULT_SETTINGS.shakeLevel),
    reduceFlash: typeof src.reduceFlash === 'boolean' ? src.reduceFlash : defaultReduce,
  };
}

function normalizeRecords(raw) {
  const base = createDefaultRecords();
  if (!raw || typeof raw !== 'object') return base;

  base.totalMatches = toNonNegInt(raw.totalMatches);
  base.wins = toNonNegInt(raw.wins);
  base.losses = toNonNegInt(raw.losses);
  base.currentStreak = toNonNegInt(raw.currentStreak);
  base.bestStreak = toNonNegInt(raw.bestStreak);
  base.bestCombo = toNonNegInt(raw.bestCombo);
  base.bestDamage = toNonNegInt(raw.bestDamage);

  if (raw.perHero && typeof raw.perHero === 'object' && !Array.isArray(raw.perHero)) {
    for (const [heroId, stats] of Object.entries(raw.perHero)) {
      if (!heroId || FORBIDDEN_KEYS.has(heroId)) continue;
      if (!stats || typeof stats !== 'object') continue;
      base.perHero[heroId] = {
        matches: toNonNegInt(stats.matches),
        wins: toNonNegInt(stats.wins),
      };
    }
  }

  if (raw.arcadeBestByHero && typeof raw.arcadeBestByHero === 'object' && !Array.isArray(raw.arcadeBestByHero)) {
    for (const [heroId, entry] of Object.entries(raw.arcadeBestByHero)) {
      if (!heroId || FORBIDDEN_KEYS.has(heroId)) continue;
      if (!entry || typeof entry !== 'object') continue;
      const grade = GRADE_RANK[entry.bestGrade] ? entry.bestGrade : null;
      if (!grade) continue;
      base.arcadeBestByHero[heroId] = {
        bestGrade: grade,
        bestScore: toNonNegInt(entry.bestScore),
        bestTimeSec: toNonNegInt(entry.bestTimeSec),
        clears: Math.max(1, toNonNegInt(entry.clears)),
      };
    }
  }

  if (raw.trialsCompleted && typeof raw.trialsCompleted === 'object' && !Array.isArray(raw.trialsCompleted)) {
    for (const [trialId, done] of Object.entries(raw.trialsCompleted)) {
      if (!trialId || FORBIDDEN_KEYS.has(trialId)) continue;
      if (done === true) base.trialsCompleted[trialId] = true;
    }
  }

  return base;
}

export function loadSettings() {
  return normalizeSettings(readJson(SETTINGS_KEY));
}

export function saveSettings(partial) {
  const current = loadSettings();
  const patch = partial && typeof partial === 'object' ? partial : {};
  const next = {
    difficulty: VALID_DIFFICULTIES.has(patch.difficulty) ? patch.difficulty : current.difficulty,
    muted: typeof patch.muted === 'boolean' ? patch.muted : current.muted,
    bgmTrack: VALID_BGM_PREFS.has(patch.bgmTrack) ? patch.bgmTrack : current.bgmTrack,
    bgmVolume: patch.bgmVolume !== undefined ? clampUnit(patch.bgmVolume, current.bgmVolume) : current.bgmVolume,
    sfxVolume: patch.sfxVolume !== undefined ? clampUnit(patch.sfxVolume, current.sfxVolume) : current.sfxVolume,
    touchForced: typeof patch.touchForced === 'boolean' ? patch.touchForced : current.touchForced,
    historyMode: VALID_HISTORY_MODES.has(patch.historyMode) ? patch.historyMode : current.historyMode,
    shakeLevel: VALID_SHAKE_LEVELS.has(patch.shakeLevel) ? patch.shakeLevel : current.shakeLevel,
    reduceFlash: typeof patch.reduceFlash === 'boolean' ? patch.reduceFlash : current.reduceFlash,
  };
  writeJson(SETTINGS_KEY, next);
  return next;
}

export function loadRecords() {
  return normalizeRecords(readJson(RECORDS_KEY));
}

export function resetRecords() {
  const fresh = createDefaultRecords();
  writeJson(RECORDS_KEY, fresh);
  return fresh;
}

export function recordMatchResult({ mode, winnerSlot, heroId, maxCombo, totalDamage } = {}) {
  const records = loadRecords();
  let isNewBestCombo = false;
  let isNewBestDamage = false;
  let isNewBestStreak = false;

  if (mode === 'training') {
    return { isNewBestCombo, isNewBestDamage, isNewBestStreak, records };
  }

  const isAiMode = mode === '1v1_ai' || mode === '3v3_ai' || mode === 'arcade';
  const isPvpMode = mode === '1v1_pvp';
  if (!isAiMode && !isPvpMode) {
    return { isNewBestCombo, isNewBestDamage, isNewBestStreak, records };
  }

  records.totalMatches += 1;

  if (isAiMode) {
    const won = winnerSlot === 0;
    if (won) {
      records.wins += 1;
      records.currentStreak += 1;
      if (records.currentStreak > records.bestStreak) {
        records.bestStreak = records.currentStreak;
        if (records.currentStreak >= 2) {
          isNewBestStreak = true;
        }
      }
    } else {
      records.losses += 1;
      records.currentStreak = 0;
    }

    if (typeof heroId === 'string' && heroId && !FORBIDDEN_KEYS.has(heroId)) {
      const prev = records.perHero[heroId] || { matches: 0, wins: 0 };
      records.perHero[heroId] = {
        matches: prev.matches + 1,
        wins: prev.wins + (won ? 1 : 0),
      };
    }
  }

  const combo = toNonNegInt(maxCombo);
  const damage = toNonNegInt(totalDamage);

  if (combo > records.bestCombo) {
    records.bestCombo = combo;
    isNewBestCombo = true;
  }
  if (damage > records.bestDamage) {
    records.bestDamage = damage;
    isNewBestDamage = true;
  }

  writeJson(RECORDS_KEY, records);
  return { isNewBestCombo, isNewBestDamage, isNewBestStreak, records };
}

export function recordArcadeClear({ heroId, grade, score, timeSec } = {}) {
  const records = loadRecords();
  if (typeof heroId !== 'string' || !heroId || FORBIDDEN_KEYS.has(heroId) || !GRADE_RANK[grade]) {
    return { isNewBestGrade: false, isNewBestScore: false, entry: null, records };
  }

  const cleanScore = toNonNegInt(score);
  const cleanTime = Math.max(1, toNonNegInt(timeSec));
  const prev = records.arcadeBestByHero[heroId];

  let isNewBestGrade = false;
  let isNewBestScore = false;
  if (!prev) {
    isNewBestGrade = true;
    isNewBestScore = true;
    records.arcadeBestByHero[heroId] = {
      bestGrade: grade,
      bestScore: cleanScore,
      bestTimeSec: cleanTime,
      clears: 1,
    };
  } else {
    const prevRank = GRADE_RANK[prev.bestGrade] || 0;
    const nextRank = GRADE_RANK[grade] || 0;
    const bestGrade = nextRank > prevRank ? grade : prev.bestGrade;
    if (nextRank > prevRank) isNewBestGrade = true;
    const bestScore = Math.max(prev.bestScore, cleanScore);
    if (cleanScore > prev.bestScore) isNewBestScore = true;
    const bestTimeSec = prev.bestTimeSec > 0 ? Math.min(prev.bestTimeSec, cleanTime) : cleanTime;
    records.arcadeBestByHero[heroId] = {
      bestGrade,
      bestScore,
      bestTimeSec,
      clears: prev.clears + 1,
    };
  }

  writeJson(RECORDS_KEY, records);
  return {
    isNewBestGrade,
    isNewBestScore,
    entry: records.arcadeBestByHero[heroId],
    records,
  };
}

export function recordTrialComplete(trialId) {
  const records = loadRecords();
  if (typeof trialId !== 'string' || !trialId || FORBIDDEN_KEYS.has(trialId)) {
    return { isNewClear: false, records };
  }
  const isNewClear = !records.trialsCompleted[trialId];
  records.trialsCompleted[trialId] = true;
  writeJson(RECORDS_KEY, records);
  return { isNewClear, records };
}
