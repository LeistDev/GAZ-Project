/* Хранение прогресса и настроек в localStorage. Без бэкенда.
   Версия 2: рекорды по упражнениям на память и «индекс памяти». */
const KEY = "gaz-fuel-v1";
const VERSION = 2;
const MAX_SESSIONS = 50;

export const EXERCISE_IDS = ["partiya", "sborka", "raskladka"];

/* Потолки для нормализации индекса памяти. */
const VOLUME_MAX = {
  partiya: 3,
  sborka: 8,
  raskladka: 8,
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
      reduceMotion: false,
    },
  };
}

function num(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function sanitizeRecords(raw) {
  const base = defaultRecords();
  if (!raw || typeof raw !== "object") return base;
  return {
    partiya: {
      volume: num(raw.partiya && raw.partiya.volume),
      accuracy: num(raw.partiya && raw.partiya.accuracy),
    },
    sborka: {
      volume: num(raw.sborka && raw.sborka.volume),
    },
    raskladka: {
      volume: num(raw.raskladka && raw.raskladka.volume),
    },
  };
}

/* Сессия версии 2 опознаётся по exerciseId из известного списка. */
function isCurrentSession(item) {
  if (!item || typeof item !== "object") return false;
  if (item.mode === "daily") return Array.isArray(item.parts);
  return EXERCISE_IDS.includes(item.exerciseId);
}

function sanitize(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;

  /* Старые сохранения прошлой версии сбрасывают прогресс, но не настройки. */
  const isCurrentVersion = raw.version === VERSION;

  const sessions = isCurrentVersion && Array.isArray(raw.sessions)
    ? raw.sessions.filter(isCurrentSession).slice(0, MAX_SESSIONS)
    : [];

  return {
    version: VERSION,
    sessions,
    totalSessions: isCurrentVersion
      ? Math.max(sessions.length, num(raw.totalSessions, sessions.length))
      : 0,
    streakDays: isCurrentVersion ? num(raw.streakDays) : 0,
    lastSessionDate:
      isCurrentVersion && typeof raw.lastSessionDate === "string"
        ? raw.lastSessionDate
        : null,
    records: isCurrentVersion ? sanitizeRecords(raw.records) : defaultRecords(),
    settings: {
      sound: Boolean(raw.settings && raw.settings.sound),
      reduceMotion: Boolean(raw.settings && raw.settings.reduceMotion),
    },
  };
}

export function loadState() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return defaultState();
    return sanitize(JSON.parse(raw));
  } catch (error) {
    console.warn("Не удалось прочитать сохранение.", error);
    return defaultState();
  }
}

export function saveState(state) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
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

/* Обновляет рекорды по частям сессии. Возвращает список улучшенных упражнений. */
function applyOne(records, { exerciseId, volume = 0, accuracy = 0 }) {
  const record = records[exerciseId];
  if (!record) return false;
  let improved = false;
  if (volume > record.volume) {
    record.volume = volume;
    improved = true;
  }
  if (exerciseId === "partiya" && accuracy > record.accuracy) {
    record.accuracy = accuracy;
    if (volume >= record.volume) improved = improved || accuracy > 0;
  }
  return improved;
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
    return Math.max(0, Math.min(1, volume / VOLUME_MAX[id]));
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

export function plural(number, one, few, many) {
  const mod10 = number % 10;
  const mod100 = number % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
