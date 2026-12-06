/* Хранение прогресса и настроек в localStorage. Без бэкенда.
   Версия 2: рекорды по упражнениям на память и «индекс памяти». */
import { prefersReducedMotion } from "./a11y.js";
import { sessionIndexOf, volumeShare } from "./game/config.js";

export const STORAGE_KEY = "gaz-fuel";
const LEGACY_KEYS = ["gaz-fuel-v1"];
const VERSION = 2;
const MAX_SESSIONS = 50;

export const EXERCISE_IDS = ["partiya", "sborka", "raskladka"];

const TITLES = {
  partiya: "Партия",
  sborka: "Сборка",
  raskladka: "Раскладка",
};

export function defaultRecords() {
  return {
    partiya: { volume: 0, accuracy: 0 },
    sborka: { volume: 0 },
    raskladka: { volume: 0 },
  };
}

export function defaultState() {
  return {
    version: VERSION,
    sessions: [],
    totalSessions: 0,
    streakDays: 0,
    lastSessionDate: null,
    records: defaultRecords(),
    settings: {
      sound: false,
      reduceMotion: prefersReducedMotion(),
      slowMode: false,
    },
  };
}

function num(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

const pct = (value) => Math.max(0, Math.min(100, Math.round(num(value))));
const vol = (value) => Math.max(0, Math.round(num(value)));

function sanitizeRecords(raw) {
  const base = defaultRecords();
  if (!raw || typeof raw !== "object") return base;
  const partiyaVol = vol(raw.partiya && raw.partiya.volume);
  return {
    partiya: {
      volume: partiyaVol,
      accuracy: partiyaVol > 0 ? pct(raw.partiya && raw.partiya.accuracy) : 0,
    },
    sborka: {
      volume: vol(raw.sborka && raw.sborka.volume),
    },
    raskladka: {
      volume: vol(raw.raskladka && raw.raskladka.volume),
    },
  };
}

function sanitizePart(part) {
  if (!part || typeof part !== "object" || !EXERCISE_IDS.includes(part.exerciseId)) {
    return null;
  }
  return {
    exerciseId: part.exerciseId,
    exerciseTitle: TITLES[part.exerciseId],
    volume: vol(part.volume),
    accuracy: pct(part.accuracy),
  };
}

function sanitizeSession(session) {
  if (!session || typeof session !== "object") return null;
  const date =
    typeof session.date === "string" && !Number.isNaN(Date.parse(session.date))
      ? session.date
      : null;
  if (!date) return null;

  let clean;
  if (session.mode === "daily") {
    const parts = Array.isArray(session.parts)
      ? session.parts.map(sanitizePart).filter(Boolean)
      : [];
    if (!parts.length) return null;
    clean = {
      id: typeof session.id === "string" ? session.id : `${Date.parse(date)}`,
      mode: "daily",
      exerciseId: "daily",
      exerciseTitle: "Тренировка дня",
      date,
      volume: null,
      accuracy: pct(session.accuracy),
      durationMs: vol(session.durationMs),
      parts,
    };
  } else {
    if (!EXERCISE_IDS.includes(session.exerciseId)) return null;
    clean = {
      id: typeof session.id === "string" ? session.id : `${Date.parse(date)}`,
      mode: "single",
      exerciseId: session.exerciseId,
      exerciseTitle: TITLES[session.exerciseId],
      date,
      volume: vol(session.volume),
      level: vol(session.level),
      accuracy: pct(session.accuracy),
      durationMs: vol(session.durationMs),
      rounds: vol(session.rounds),
      avgRt: vol(session.avgRt),
    };
  }
  clean.index = sessionIndexOf(clean);
  return clean;
}

function sanitize(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;

  /* Старые сохранения прошлой версии сбрасывают прогресс, но не настройки. */
  const isCurrentVersion = raw.version === VERSION;

  const sessions = isCurrentVersion && Array.isArray(raw.sessions)
    ? raw.sessions.map(sanitizeSession).filter(Boolean).slice(0, MAX_SESSIONS)
    : [];

  return {
    version: VERSION,
    sessions,
    totalSessions: isCurrentVersion
      ? Math.max(sessions.length, vol(raw.totalSessions))
      : 0,
    streakDays: isCurrentVersion ? vol(raw.streakDays) : 0,
    lastSessionDate:
      isCurrentVersion && typeof raw.lastSessionDate === "string"
        ? raw.lastSessionDate
        : null,
    records: isCurrentVersion ? sanitizeRecords(raw.records) : defaultRecords(),
    settings: {
      sound: Boolean(raw.settings && raw.settings.sound),
      reduceMotion:
        raw.settings && typeof raw.settings.reduceMotion === "boolean"
          ? raw.settings.reduceMotion
          : base.settings.reduceMotion,
      slowMode: Boolean(raw.settings && raw.settings.slowMode),
    },
  };
}

export function loadState() {
  try {
    let raw = window.localStorage.getItem(STORAGE_KEY);
    let fromLegacy = false;
    if (!raw) {
      const legacy = LEGACY_KEYS.find((key) => window.localStorage.getItem(key));
      if (legacy) {
        raw = window.localStorage.getItem(legacy);
        fromLegacy = true;
      }
    }
    if (!raw) return defaultState();

    const parsed = JSON.parse(raw);
    const state = sanitize(parsed);
    if (parsed && parsed.version !== VERSION) {
      state.migratedFrom = parsed.version ?? "unknown";
    }
    if (fromLegacy) {
      if (saveState(state)) {
        LEGACY_KEYS.forEach((key) => window.localStorage.removeItem(key));
      }
    }
    return state;
  } catch (error) {
    console.warn("Не удалось прочитать сохранение.", error);
    return defaultState();
  }
}

export function saveState(state) {
  try {
    const clean = { ...state };
    delete clean.migratedFrom;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch (error) {
    console.warn("Не удалось сохранить прогресс.", error);
    return false;
  }
}

export function clearProgress(state) {
  state.sessions = [];
  state.totalSessions = 0;
  state.streakDays = 0;
  state.lastSessionDate = null;
  state.records = defaultRecords();
  return state;
}

export function dateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftDateKey(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function nextStreakDays(previousKey, previousDays) {
  const today = dateKey();
  if (previousKey === today) return previousDays;
  if (previousKey === shiftDateKey(-1)) return previousDays + 1;
  return 1;
}

/* Обновляет рекорды по частям сессии. */
function applyOne(records, { exerciseId, volume = 0, accuracy = 0 }) {
  const record = records[exerciseId];
  if (!record) return false;
  if (exerciseId === "partiya") {
    const better =
      volume > record.volume ||
      (volume === record.volume && volume > 0 && accuracy > record.accuracy);
    if (better) {
      record.volume = volume;
      record.accuracy = accuracy;
    }
    return better;
  }
  if (volume > record.volume) {
    record.volume = volume;
    return true;
  }
  return false;
}

export function recordSession(state, session) {
  const improved = new Set();
  const before = JSON.parse(JSON.stringify(state.records));

  if (session.mode === "daily" && Array.isArray(session.parts)) {
    session.parts.forEach((part) => {
      if (applyOne(state.records, part)) improved.add(part.exerciseId);
    });
  } else if (applyOne(state.records, session)) {
    improved.add(session.exerciseId);
  }

  state.sessions.unshift(session);
  state.sessions = state.sessions.slice(0, MAX_SESSIONS);
  state.totalSessions += 1;
  state.streakDays = nextStreakDays(state.lastSessionDate, state.streakDays);
  state.lastSessionDate = dateKey();

  const primaryImproved =
    session.mode === "daily"
      ? session.parts.some((part) => improved.has(part.exerciseId))
      : improved.has(session.exerciseId);

  return {
    isRecord: primaryImproved,
    improved: [...improved],
    records: state.records,
    before,
  };
}

/* Текущая серия: если последняя тренировка была раньше вчера, серия сгорела. */
export function currentStreakDays(state) {
  if (!state.lastSessionDate) return 0;
  const today = dateKey();
  if (state.lastSessionDate === today || state.lastSessionDate === shiftDateKey(-1)) {
    return state.streakDays;
  }
  return 0;
}

/* «Индекс памяти»: сводная оценка по трём упражнениям, 0–100.
   Считается по рекордам, без учёта скорости. */
export function memoryIndex(records) {
  const safe = records || defaultRecords();
  const shares = EXERCISE_IDS.map((id) => {
    const volume = (safe[id] && safe[id].volume) || 0;
    return volumeShare(id, volume);
  });
  const average = shares.reduce((sum, value) => sum + value, 0) / shares.length;
  return Math.round(average * 100);
}

export function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
