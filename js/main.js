/* Точка входа: связывает экраны, упражнения на память, настройки и хранение. */
document.getElementById("boot-error")?.remove();

import { announce, setReducedMotion } from "./a11y.js";
import { VOLUME_MAX, VOLUME_MIN, sessionIndexOf, volumeShare } from "./game/config.js";
import { EXERCISES, EXERCISE_LIST } from "./game/exercises.js";
import {
  buildDailySession,
  buildSession,
  metricRows,
  recommendationFor,
  volumeLabel,
  volumeUnit,
} from "./game/scoring.js";
import { currentScreen, showScreen, toast } from "./ui/screens.js";
import {
  STORAGE_KEY,
  clearProgress,
  currentStreakDays,
  formatDate,
  loadState,
  memoryIndex,
  recordSession,
  saveState,
} from "./storage.js";

const byId = (id) => document.getElementById(id);

const elements = {
  stage: byId("stage"),
  time: byId("hud-time"),
  timeBar: byId("hud-time-bar"),
  level: byId("hud-level"),
  levelLabel: byId("hud-level-label"),
  metric: byId("hud-metric"),
  metricLabel: byId("hud-metric-label"),
  round: byId("hud-round"),
  hint: byId("hud-hint"),
  question: byId("game-question"),
  feedback: byId("feedback"),
  point: byId("nb-point"),
  ticks: byId("nb-ticks"),
  answerMatch: byId("nb-match"),
  answerNew: byId("nb-new"),
  sbSlot: byId("sb-slot"),
  sbStatus: byId("sb-status"),
  sbAnswer: byId("sb-answer"),
  sbPalette: byId("sb-palette"),
  sbUndo: byId("sb-undo"),
  rkGrid: byId("rk-grid"),
  rkStatus: byId("rk-status"),
  rkCheck: byId("rk-check"),
};

const scenes = {
  partiya: byId("scene-partiya"),
  sborka: byId("scene-sborka"),
  raskladka: byId("scene-raskladka"),
};

const pauseDialog = byId("pause-dialog");
const confirmDialog = byId("confirm-dialog");
const soundInput = byId("setting-sound");
const motionInput = byId("setting-motion");
const slowInput = byId("setting-slow");

const DAILY_PLAN = [
  { id: "partiya", options: { trials: 18, capMs: 150000 } },
  { id: "sborka", options: { rounds: 3, capMs: 150000 } },
  { id: "raskladka", options: { rounds: 4, capMs: 150000 } },
];

let state = loadState();
let exercise = null;
let dailyRun = null;
let pendingNav = null;
let lastRun = { type: "single", id: "partiya" };
let audioContext = null;

/* Звук: выключен по умолчанию, включается только в настройках. */
function initAudio() {
  if (!state.settings.sound) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioContext) audioContext = new Ctx();
    if (audioContext.state === "suspended") audioContext.resume();
  } catch (error) {
    console.warn("Звук недоступен.", error);
  }
}

function playTone(kind) {
  if (!state.settings.sound || !audioContext) return;
  const map = {
    correct: { freq: 880, type: "sine", gain: 0.05, duration: 0.1 },
    wrong: { freq: 200, type: "square", gain: 0.045, duration: 0.14 },
    level: { freq: 640, type: "sine", gain: 0.04, duration: 0.12 },
    pick: { freq: 520, type: "triangle", gain: 0.04, duration: 0.07 },
  };
  const tone = map[kind];
  if (!tone) return;

  try {
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = tone.type;
    oscillator.frequency.value = tone.freq;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(tone.gain, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + tone.duration + 0.02);
  } catch (error) {
    console.warn("Не удалось воспроизвести звук.", error);
  }
}

function handleEvent(type) {
  if (type === "correct") playTone("correct");
  if (type === "wrong") playTone("wrong");
  if (type === "level") playTone("level");
  if (type === "pick") playTone("pick");
}

/* Запуск упражнения или «Тренировки дня» */
function startOptions(id, base = {}) {
  const record = (state.records[id] && state.records[id].volume) || 0;
  const startLevel = Math.min(VOLUME_MAX[id], Math.max(VOLUME_MIN[id], record - 1));
  return { ...base, startLevel, slowMode: state.settings.slowMode };
}

function startExercise(id) {
  initAudio();
  if (pauseDialog.open) pauseDialog.close();
  pendingNav = null;

  if (id === "daily") {
    dailyRun = { index: 0, results: [] };
    lastRun = { type: "daily", id: "daily" };
    const first = DAILY_PLAN[0];
    launchEngine(first.id, startOptions(first.id, first.options));
    return;
  }

  if (!EXERCISES[id]) return;
  dailyRun = null;
  lastRun = { type: "single", id };
  launchEngine(id, startOptions(id));
}

function launchEngine(id, options) {
  if (exercise) {
    exercise.stop();
    exercise = null;
  }

  const spec = EXERCISES[id];
  Object.entries(scenes).forEach(([key, scene]) => {
    scene.hidden = key !== id;
  });

  elements.feedback.className = "feedback";
  elements.feedback.textContent = "Тренировка начнётся через мгновение";
  elements.hint.textContent = `${spec.hint} · Esc — пауза`;

  showScreen("game", { focus: false });

  exercise = new spec.engine({
    elements,
    options,
    onEnd: onEngineEnd,
    onEvent: handleEvent,
  });
  exercise.start();
  elements.stage.focus({ preventScroll: true });
  announce(`${spec.title}. ${spec.description}`);
}

function commitSession(session) {
  state = loadState();
  const outcome = recordSession(state, session);
  const saved = saveState(state);
  return { outcome, saved };
}

function onEngineEnd(result) {
  exercise = null;

  if (dailyRun) {
    dailyRun.results.push(result);
    dailyRun.index += 1;
    if (dailyRun.index < DAILY_PLAN.length) {
      const next = DAILY_PLAN[dailyRun.index];
      launchEngine(next.id, startOptions(next.id, next.options));
      return;
    }

    const parts = dailyRun.results.map((item) => ({
      exerciseId: item.exerciseId,
      exerciseTitle: item.exerciseTitle,
      volume: item.volume,
      accuracy: item.accuracy,
      durationMs: item.durationMs,
    }));
    dailyRun = null;

    const session = buildDailySession(parts);
    session.index = sessionIndexOf(session);
    const { outcome, saved } = commitSession(session);
    const overall = memoryIndex(state.records);
    renderResult(session, outcome);
    showScreen("result");
    announce(`Тренировка дня завершена. Индекс тренировки ${session.index}, общий индекс памяти ${overall} из 100.`);
    if (!saved) toast("Не удалось сохранить прогресс. Проверьте настройки браузера.", "danger");
    return;
  }

  const session = buildSession(result);
  session.index = sessionIndexOf(session);
  const { outcome, saved } = commitSession(session);
  renderResult(session, outcome);
  showScreen("result");
  announce(`${session.exerciseTitle} завершена. Объём памяти: ${volumeLabel(session.exerciseId, session.volume)}.`);
  if (!saved) toast("Не удалось сохранить прогресс. Проверьте настройки браузера.", "danger");
}

/* Пауза */
function openPause() {
  if (!exercise || !exercise.running || exercise.paused) return;
  exercise.pause();
  const stats = exercise.getStats();
  byId("pause-time").textContent = stats.time;
  byId("pause-level-label").textContent = stats.levelLabel;
  byId("pause-level").textContent = stats.level;
  byId("pause-metric-label").textContent = stats.metricLabel;
  byId("pause-metric").textContent = stats.metric;
  pauseDialog.showModal();
  announce("Пауза. Время и показ остановлены.");
}

function resumeExercise() {
  pendingNav = null;
  if (pauseDialog.open) pauseDialog.close();
  if (exercise && exercise.running) {
    exercise.resume();
    elements.stage.focus({ preventScroll: true });
  }
  announce("Продолжаем тренировку.");
}

function navigate(target) {
  showScreen(target);
  if (target === "progress") renderProgress();
}

function exitExercise() {
  if (pauseDialog.open) pauseDialog.close();
  if (exercise) {
    exercise.stop();
    exercise = null;
  }
  dailyRun = null;
  const target = pendingNav || "exercises";
  pendingNav = null;
  navigate(target);
  toast("Тренировка прервана. Результат не записан.", "warning");
}

/* Результат */
function buildMetricRow(row) {
  const item = document.createElement("div");
  item.className = "metric";

  const head = document.createElement("div");
  head.className = "metric__row";
  const label = document.createElement("span");
  label.className = "metric__label";
  label.textContent = row.label;
  const value = document.createElement("span");
  value.className = "metric__value";
  value.textContent = row.value;
  head.append(label, value);
  item.appendChild(head);

  if (row.bar !== null && row.bar !== undefined) {
    const bar = document.createElement("div");
    bar.className = "metric__bar";
    const fill = document.createElement("span");
    fill.style.setProperty("--value", `${Math.max(0, Math.min(100, row.bar))}%`);
    bar.appendChild(fill);
    item.appendChild(bar);
  }

  const hint = document.createElement("span");
  hint.className = "metric__hint";
  hint.textContent = row.hint;

  item.appendChild(hint);
  return item;
}

function dailyRows(session) {
  return session.parts.map((part) => ({
    label: part.exerciseTitle,
    value: volumeLabel(part.exerciseId, part.volume),
    bar: Math.round(volumeShare(part.exerciseId, part.volume) * 100),
    hint: `${part.accuracy}% точности · ${volumeUnit(part.exerciseId)}`,
  }));
}

function dailyRecommendation(session) {
  const score = (part) => volumeShare(part.exerciseId, part.volume) * 0.7 + ((part.accuracy || 0) / 100) * 0.3;
  const weakest = [...session.parts].sort((a, b) => score(a) - score(b))[0];
  return `Слабее всего: «${weakest.exerciseTitle}». ${recommendationFor(weakest)}`;
}

function renderResult(session, outcome) {
  const isDaily = session.mode === "daily";
  byId("result-mode").textContent = isDaily
    ? "Тренировка дня · три упражнения"
    : session.exerciseTitle;

  const volumeEl = byId("result-volume");
  if (isDaily) {
    byId("result-volume-label").textContent = "Индекс тренировки";
    volumeEl.textContent = String(session.index);
    byId("result-unit").textContent = "из 100 · оценка по сегодняшним упражнениям";
  } else {
    byId("result-volume-label").textContent = "Объём памяти";
    volumeEl.textContent = volumeLabel(session.exerciseId, session.volume);
    byId("result-unit").textContent = volumeUnit(session.exerciseId);
  }

  byId("result-record").hidden = !outcome.isRecord;

  const delta = byId("result-delta");
  if (isDaily) {
    const prev = memoryIndex(outcome.before);
    const now = memoryIndex(state.records);
    delta.textContent =
      now > prev
        ? `Общий индекс памяти вырос: было ${prev}, стало ${now}.`
        : `Общий индекс памяти: ${now} из 100.`;
  } else {
    const prev = (outcome.before[session.exerciseId] && outcome.before[session.exerciseId].volume) || 0;
    if (outcome.isRecord) {
      delta.textContent =
        prev > 0
          ? `Было ${volumeLabel(session.exerciseId, prev)} — теперь ${volumeLabel(session.exerciseId, session.volume)}`
          : "Первый результат — уже рекорд.";
    } else if (prev > 0) {
      delta.textContent = `Личный рекорд: ${volumeLabel(session.exerciseId, prev)}.`;
    } else if (session.volume > 0) {
      delta.textContent = "Хорошее начало. Рекорд обновится, когда превысите этот результат.";
    } else {
      delta.textContent = "Пока без засчитанного объёма. Попробуйте ещё раз: важна точность.";
    }
  }

  const metrics = byId("result-metrics");
  metrics.replaceChildren();
  const rows = isDaily ? dailyRows(session) : metricRows(session);
  rows.forEach((row) => metrics.appendChild(buildMetricRow(row)));

  byId("result-recommendation").textContent = isDaily
    ? dailyRecommendation(session)
    : recommendationFor(session);
}

/* Прогресс */
function renderRecords() {
  const grid = byId("progress-records");
  grid.replaceChildren();
  EXERCISE_LIST.forEach((id) => {
    const spec = EXERCISES[id];
    const record = state.records[id];
    let value = "—";
    if (record.volume > 0) {
      value =
        id === "partiya" && record.accuracy > 0
          ? `${volumeLabel(id, record.volume)} · ${record.accuracy}%`
          : volumeLabel(id, record.volume);
    }

    const card = document.createElement("div");
    card.className = "record-card";

    const name = document.createElement("strong");
    name.className = "record-card__name";
    name.textContent = spec.title;

    const mem = document.createElement("span");
    mem.className = "record-card__mem";
    mem.textContent = spec.memory;

    const val = document.createElement("span");
    val.className = `record-card__value mono${record.volume > 0 ? "" : " is-empty"}`;
    val.textContent = value;

    card.append(name, mem, val);
    grid.appendChild(card);
  });
}

function renderChart() {
  const latest = state.sessions.slice(0, 10);
  const chartBlock = document.querySelector(".chart-block");
  if (chartBlock) chartBlock.hidden = latest.length < 2;

  const chart = byId("progress-chart");
  chart.replaceChildren();

  if (!latest.length) {
    const note = document.createElement("p");
    note.className = "chart__empty";
    note.textContent = "Данных пока нет.";
    chart.appendChild(note);
    return;
  }

  const chronological = [...latest].reverse();
  chronological.forEach((session) => {
    const index = sessionIndexOf(session);
    const bar = document.createElement("div");
    bar.className = "chart__bar";
    bar.title = `${formatDate(session.date)}: индекс ${index}`;
    const fill = document.createElement("div");
    fill.className = "chart__fill";
    fill.style.setProperty("--height", `${Math.max(3, index)}%`);
    bar.appendChild(fill);
    chart.appendChild(bar);
  });

  chart.setAttribute(
    "aria-label",
    `Индекс памяти за последние тренировки: ${chronological.map((s) => sessionIndexOf(s)).join(", ")}`
  );
}

function renderHistory() {
  const history = byId("history-list");
  history.replaceChildren();

  state.sessions.slice(0, 10).forEach((session) => {
    const row = document.createElement("li");
    row.className = "history__row";

    const mode = document.createElement("div");
    mode.className = "history__mode";
    const modeName = document.createElement("strong");
    modeName.textContent = session.exerciseTitle;
    const date = document.createElement("span");
    date.textContent = formatDate(session.date);
    mode.append(modeName, date);

    const volumeText =
      session.mode === "daily"
        ? `индекс ${sessionIndexOf(session)}`
        : volumeLabel(session.exerciseId, session.volume);

    const cells = [
      ["Объём", volumeText],
      ["Точность", `${session.accuracy}%`],
    ];

    row.appendChild(mode);
    cells.forEach(([labelText, valueText]) => {
      const cell = document.createElement("div");
      cell.className = "history__cell";
      const cellLabel = document.createElement("span");
      cellLabel.className = "history__cell-label";
      cellLabel.textContent = labelText;
      const cellValue = document.createElement("span");
      cellValue.className = "history__cell-value";
      cellValue.textContent = valueText;
      cell.append(cellLabel, cellValue);
      row.appendChild(cell);
    });

    history.appendChild(row);
  });
}

function renderProgress() {
  const total = state.totalSessions;
  byId("progress-index").textContent = String(memoryIndex(state.records));
  byId("progress-streak").textContent = String(currentStreakDays(state));
  byId("progress-total").textContent = String(total);

  const empty = byId("progress-empty");
  const data = byId("progress-data");
  const recordsSection = document.querySelector(".records");

  empty.hidden = total > 0;
  data.hidden = total === 0;
  if (recordsSection) recordsSection.hidden = total === 0;

  renderRecords();
  if (total === 0) return;

  renderChart();
  renderHistory();
}

/* Настройки */
function applyMotionSetting() {
  setReducedMotion(state.settings.reduceMotion);
}

function syncSettingsInputs() {
  soundInput.checked = state.settings.sound;
  motionInput.checked = state.settings.reduceMotion;
  if (slowInput) slowInput.checked = Boolean(state.settings.slowMode);
}

/* Навигация */
document.querySelectorAll("[data-nav]").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.preventDefault();
    const target = button.dataset.nav;
    if (!target || target === "game") return;
    if (exercise && exercise.running) {
      pendingNav = target;
      openPause();
      return;
    }
    dailyRun = null;
    navigate(target);
  });
});

/* Мобильное меню */
const navToggle = byId("nav-toggle");
const siteNav = byId("site-nav");
if (navToggle && siteNav) {
  const setNavOpen = (open) => {
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
    siteNav.classList.toggle("is-open", open);
  };
  navToggle.addEventListener("click", () => {
    setNavOpen(navToggle.getAttribute("aria-expanded") !== "true");
  });
  siteNav.addEventListener("click", (event) => {
    if (event.target.closest("[data-nav]")) setNavOpen(false);
  });
  document.addEventListener("click", (event) => {
    if (!siteNav.classList.contains("is-open")) return;
    if (siteNav.contains(event.target) || navToggle.contains(event.target)) return;
    setNavOpen(false);
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && siteNav.classList.contains("is-open")) {
      setNavOpen(false);
      navToggle.focus();
    }
  });
}

document.querySelectorAll("[data-start]").forEach((button) => {
  button.addEventListener("click", () => startExercise(button.dataset.start));
});

byId("btn-pause").addEventListener("click", openPause);
byId("pause-resume").addEventListener("click", resumeExercise);
byId("pause-exit").addEventListener("click", exitExercise);

pauseDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  resumeExercise();
});

pauseDialog.addEventListener("click", (event) => {
  if (event.target === pauseDialog) resumeExercise();
});

document.querySelector("[data-again]").addEventListener("click", () => {
  startExercise(lastRun.id);
});

window.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    currentScreen() === "game" &&
    exercise &&
    exercise.running &&
    !exercise.paused
  ) {
    event.preventDefault();
    openPause();
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) openPause();
});

window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY) return;
  state = loadState();
  applyMotionSetting();
  syncSettingsInputs();
  if (currentScreen() === "progress") renderProgress();
});

/* Настройки: тумблеры и сброс */
soundInput.addEventListener("change", () => {
  const checked = soundInput.checked;
  state = loadState();
  state.settings.sound = checked;
  const saved = saveState(state);
  if (state.settings.sound) {
    initAudio();
    playTone("correct");
  }
  announce(state.settings.sound ? "Звук включён." : "Звук выключен.");
  if (!saved) toast("Не удалось сохранить настройку.", "danger");
});

motionInput.addEventListener("change", () => {
  const checked = motionInput.checked;
  state = loadState();
  state.settings.reduceMotion = checked;
  applyMotionSetting();
  const saved = saveState(state);
  announce(
    state.settings.reduceMotion
      ? "Декоративные анимации отключены."
      : "Декоративные анимации включены."
  );
  if (!saved) toast("Не удалось сохранить настройку.", "danger");
});

if (slowInput) {
  slowInput.addEventListener("change", () => {
    const checked = slowInput.checked;
    state = loadState();
    state.settings.slowMode = checked;
    const saved = saveState(state);
    announce(
      state.settings.slowMode
        ? "Медленный показ деталей включён."
        : "Обычная скорость показа деталей."
    );
    if (!saved) toast("Не удалось сохранить настройку.", "danger");
  });
}

byId("btn-reset").addEventListener("click", () => {
  confirmDialog.returnValue = "";
  confirmDialog.showModal();
});

byId("confirm-cancel").addEventListener("click", () => {
  confirmDialog.close("cancel");
});

confirmDialog.addEventListener("close", () => {
  if (confirmDialog.returnValue !== "confirm") return;
  state = loadState();
  clearProgress(state);
  const saved = saveState(state);
  renderProgress();
  toast("Прогресс сброшен.", "success");
  announce("История тренировок, рекорды и серия дней удалены.");
  if (!saved) toast("Не удалось сохранить сброс.", "danger");
});

/* Старт приложения */
applyMotionSetting();
syncSettingsInputs();
renderProgress();
showScreen("onboarding", { focus: false });
if (state.migratedFrom) {
  saveState(state);
  toast("Формат прогресса обновился, старые результаты сброшены. Настройки сохранены.", "warning");
}
