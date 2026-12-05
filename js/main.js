/* Точка входа: связывает экраны, игру, настройки и хранение. */
import { announce, setReducedMotion } from "./a11y.js";
import { Game, MODES } from "./game/engine.js";
import { buildSession, metricRows, recommendationFor } from "./game/scoring.js";
import { currentScreen, showScreen, toast } from "./ui/screens.js";
import {
  clearProgress,
  currentStreakDays,
  formatDate,
  loadState,
  plural,
  recordSession,
  saveState,
} from "./storage.js";

const byId = (id) => document.getElementById(id);

const elements = {
  stage: byId("stage"),
  belt: byId("belt"),
  parts: byId("belt-parts"),
  time: byId("hud-time"),
  timeBar: byId("hud-time-bar"),
  score: byId("hud-score"),
  streak: byId("hud-streak"),
  ruleCard: byId("hud-rule"),
  ruleBadge: byId("hud-rule-badge"),
  ruleText: byId("hud-rule-text"),
  ruleHint: byId("hud-rule-hint"),
  round: byId("hud-round"),
  beltHint: byId("belt-hint"),
  feedback: byId("feedback"),
};

const pauseDialog = byId("pause-dialog");
const confirmDialog = byId("confirm-dialog");
const soundInput = byId("setting-sound");
const motionInput = byId("setting-motion");

let state = loadState();
let game = null;
let activeMode = "shift";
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
    hit: { freq: 880, type: "sine", gain: 0.05, duration: 0.1 },
    false: { freq: 180, type: "square", gain: 0.045, duration: 0.14 },
    miss: { freq: 300, type: "triangle", gain: 0.05, duration: 0.12 },
    rule: { freq: 620, type: "sine", gain: 0.04, duration: 0.12 },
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

/* Игра */
function startGame(modeId) {
  if (!MODES[modeId]) return;
  activeMode = modeId;
  if (game) {
    game.stop();
    game = null;
  }
  initAudio();
  if (pauseDialog.open) pauseDialog.close();
  showScreen("game", { focus: false });
  elements.feedback.className = "feedback";
  elements.feedback.textContent = "Смена начнётся через мгновение";

  game = new Game({
    modeId,
    elements,
    onEnd: finishGame,
    onEvent: handleGameEvent,
  });
  game.start();
  elements.stage.focus({ preventScroll: true });
  announce(
    `Смена «${MODES[modeId].title}». Правило: ${game.rule.label}. Нажимайте только целевые детали.`
  );
}

function handleGameEvent(type, payload) {
  if (type === "hit") playTone("hit");
  if (type === "false") playTone("false");
  if (type === "miss") playTone("miss");
  if (type === "rule") {
    playTone("rule");
    toast(`Новое правило: ${payload.rule.label}`, "warning");
  }
}

function finishGame(result) {
  if (!result) return;
  const session = buildSession(result);
  const outcome = recordSession(state, session);
  const saved = saveState(state);
  renderResult(session, outcome);
  showScreen("result");
  announce(
    `Смена завершена. ${session.score} очков. Точность ${session.accuracy} процентов.`
  );
  if (!saved) {
    toast("Не удалось сохранить прогресс. Проверьте настройки браузера.", "danger");
  }
  game = null;
}

function openPause() {
  if (!game || !game.running || game.paused) return;
  game.pause();
  byId("pause-score").textContent = new Intl.NumberFormat("ru-RU").format(game.score);
  byId("pause-round").textContent = `${game.roundIndex + 1} / ${game.mode.rounds}`;
  byId("pause-streak").textContent = `×${game.streak}`;
  pauseDialog.showModal();
  announce("Пауза. Таймер и лента остановлены.");
}

function resumeGame() {
  if (pauseDialog.open) pauseDialog.close();
  if (game && game.running) {
    game.resume();
    elements.stage.focus({ preventScroll: true });
  }
  announce("Продолжаем смену.");
}

function exitGame() {
  if (pauseDialog.open) pauseDialog.close();
  if (game) {
    game.stop();
    game = null;
  }
  showScreen("modes");
  toast("Смена прервана. Результат не записан.", "warning");
}

/* Результат */
function renderResult(session, outcome) {
  byId("result-score").textContent = new Intl.NumberFormat("ru-RU").format(session.score);
  byId("result-mode").textContent = `${session.modeTitle} · ${session.rounds} ${plural(
    session.rounds,
    "раунд",
    "раунда",
    "раундов"
  )}`;

  const record = byId("result-record");
  record.hidden = !outcome.isRecord;

  const delta = byId("result-delta");
  if (outcome.isRecord) {
    delta.textContent =
      outcome.previousBest > 0
        ? `Было ${outcome.previousBest} — теперь ${session.score}`
        : "Первый результат — уже рекорд.";
  } else if (outcome.previousBest > 0) {
    delta.textContent = `До рекорда: ${Math.max(0, outcome.previousBest - session.score)}`;
  } else {
    delta.textContent = "Рекорд появится после первой смены.";
  }

  const metrics = byId("result-metrics");
  metrics.replaceChildren();
  metricRows(session).forEach((row) => {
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

    const bar = document.createElement("div");
    bar.className = "metric__bar";
    const fill = document.createElement("span");
    fill.style.setProperty("--value", `${Math.max(0, Math.min(100, row.bar))}%`);
    bar.appendChild(fill);

    const hint = document.createElement("span");
    hint.className = "metric__hint";
    hint.textContent = row.hint;

    item.append(head, bar, hint);
    metrics.appendChild(item);
  });

  byId("result-recommendation").textContent = recommendationFor(session);
}

/* Прогресс */
function renderProgress() {
  const total = state.totalSessions;
  const streak = currentStreakDays(state);
  byId("progress-best").textContent = new Intl.NumberFormat("ru-RU").format(state.bestScore);
  byId("progress-streak").textContent = String(streak);
  byId("progress-total").textContent = String(total);

  const empty = byId("progress-empty");
  const data = byId("progress-data");
  empty.hidden = total > 0;
  data.hidden = total === 0;

  if (total === 0) return;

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
  } else {
    const chronological = [...latest].reverse();
    const max = Math.max(1, ...chronological.map((session) => session.score));
    chronological.forEach((session) => {
      const bar = document.createElement("div");
      bar.className = "chart__bar";
      bar.title = `${formatDate(session.date)}: ${session.score} очков`;
      const fill = document.createElement("div");
      fill.className = "chart__fill";
      fill.style.setProperty(
        "--height",
        `${Math.max(3, Math.round((session.score / max) * 100))}%`
      );
      bar.appendChild(fill);
      chart.appendChild(bar);
    });
    chart.setAttribute(
      "aria-label",
      `Очки за последние смены: ${chronological
        .map((session) => session.score)
        .join(", ")}`
    );
  }

  const history = byId("history-list");
  history.replaceChildren();
  latest.forEach((session) => {
    const row = document.createElement("li");
    row.className = "history__row";

    const mode = document.createElement("div");
    mode.className = "history__mode";
    const modeName = document.createElement("strong");
    modeName.textContent = session.modeTitle;
    const date = document.createElement("span");
    date.textContent = formatDate(session.date);
    mode.append(modeName, date);

    const cells = [
      ["Очки", new Intl.NumberFormat("ru-RU").format(session.score)],
      ["Точность", `${session.accuracy}%`],
      ["Реакция", session.avgRt ? `${session.avgRt} мс` : "—"],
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

/* Настройки */
function applyMotionSetting() {
  setReducedMotion(state.settings.reduceMotion);
}

function syncSettingsInputs() {
  soundInput.checked = state.settings.sound;
  motionInput.checked = state.settings.reduceMotion;
}

/* Навигация */
document.querySelectorAll("[data-nav]").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.preventDefault();
    const target = button.dataset.nav;
    if (!target || target === "game") return;
    if (game) {
      game.stop();
      game = null;
    }
    showScreen(target);
    if (target === "progress") renderProgress();
  });
});

document.querySelectorAll("[data-start]").forEach((button) => {
  button.addEventListener("click", () => startGame(button.dataset.start));
});

byId("btn-pause").addEventListener("click", openPause);
byId("pause-resume").addEventListener("click", resumeGame);
byId("pause-exit").addEventListener("click", exitGame);

pauseDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  resumeGame();
});

pauseDialog.addEventListener("click", (event) => {
  if (event.target === pauseDialog) resumeGame();
});

document.querySelector("[data-again]").addEventListener("click", () => {
  startGame(activeMode);
});

window.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    currentScreen() === "game" &&
    game &&
    game.running &&
    !game.paused
  ) {
    event.preventDefault();
    openPause();
  }
});

/* Настройки: переключатели и сброс */
soundInput.addEventListener("change", () => {
  state.settings.sound = soundInput.checked;
  const saved = saveState(state);
  if (state.settings.sound) {
    initAudio();
    playTone("hit");
  }
  announce(state.settings.sound ? "Звук включён." : "Звук выключен.");
  if (!saved) toast("Не удалось сохранить настройку.", "danger");
});

motionInput.addEventListener("change", () => {
  state.settings.reduceMotion = motionInput.checked;
  applyMotionSetting();
  const saved = saveState(state);
  announce(
    state.settings.reduceMotion
      ? "Декоративные анимации отключены."
      : "Декоративные анимации включены."
  );
  if (!saved) toast("Не удалось сохранить настройку.", "danger");
});

byId("btn-reset").addEventListener("click", () => {
  confirmDialog.returnValue = "";
  confirmDialog.showModal();
});

byId("confirm-cancel").addEventListener("click", () => {
  confirmDialog.close("cancel");
});

confirmDialog.addEventListener("close", () => {
  if (confirmDialog.returnValue !== "confirm") return;
  clearProgress(state);
  const saved = saveState(state);
  renderProgress();
  toast("Прогресс сброшен.", "success");
  announce("История смен, рекорд и серия дней удалены.");
  if (!saved) toast("Не удалось сохранить сброс.", "danger");
});

/* Старт приложения */
applyMotionSetting();
syncSettingsInputs();
renderProgress();
showScreen("onboarding", { focus: false });