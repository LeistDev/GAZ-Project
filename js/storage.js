/* Хранение прогресса и настроек в localStorage. Без бэкенда. */
const KEY = "gaz-fuel-v1";
const VERSION = 1;
const MAX_SESSIONS = 50;

export function defaultState() {
  return {
    version: VERSION,
    sessions: [],
    totalSessions: 0,
    bestScore: 0,
    streakDays: 0,
    lastSessionDate: null,
    settings: {
      sound: false,
      reduceMotion: false,
    },
  };
}

function sanitize(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;

  const sessions = Array.isArray(raw.sessions)
    ? raw.sessions.filter((item) => item && typeof item === "object").slice(0, MAX_SESSIONS)
    : [];

  return {
    version: VERSION,
    sessions,
    totalSessions: Number.isFinite(raw.totalSessions)
      ? raw.totalSessions
      : sessions.length,
    bestScore: Number.isFinite(raw.bestScore) ? raw.bestScore : 0,
    streakDays: Number.isFinite(raw.streakDays) ? raw.streakDays : 0,
    lastSessionDate: typeof raw.lastSessionDate === "string" ? raw.lastSessionDate : null,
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
  state.bestScore = 0;
  state.streakDays = 0;
  state.lastSessionDate = null;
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

export function recordSession(state, session) {
  const previousBest = state.bestScore;
  state.sessions.unshift(session);
  state.sessions = state.sessions.slice(0, MAX_SESSIONS);
  state.totalSessions += 1;
  state.bestScore = Math.max(previousBest, session.score);
  state.streakDays = nextStreakDays(state.lastSessionDate, state.streakDays);
  state.lastSessionDate = dateKey();
  return {
    isRecord: session.score > previousBest && session.score > 0,
    previousBest,
  };
}

/* Текущая серия: если последняя смена была раньше вчера, серия сгорела. */
export function currentStreakDays(state) {
  if (!state.lastSessionDate) return 0;
  const today = dateKey();
  if (state.lastSessionDate === today || state.lastSessionDate === shiftDateKey(-1)) {
    return state.streakDays;
  }
  return 0;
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