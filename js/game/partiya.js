/* «Партия» — рабочая память (n-back).
   Детали идут через контрольную точку по одной. Игрок решает, совпадает ли
   текущая деталь с той, что была N шагов назад. Уровень N растёт при
   точности ≥ 80% и падает при ошибках. */
import { Exercise } from "./base.js";
import { VOLUME_MAX } from "./config.js";
import { paintPart } from "./dom.js";
import { PARTS, randomType } from "./parts.js";

const DEFAULT_TRIALS = 30;
const MATCH_CHANCE = 0.3;
const WINDOW_MS = { 1: 3000, 2: 2700, 3: 2300 };
const WARM_MS = 1100;
const FEEDBACK_MS = 520;
const GAP_MS = 260;
const WINDOW_SIZE = 8;
const MIN_ANSWERS_PER_LEVEL = WINDOW_SIZE;
const PASS_ACCURACY = 0.6;

function stepsWord(n) {
  if (n === 1) return "1 шаг";
  return `${n} шага`;
}

export class Partiya extends Exercise {
  get exerciseId() {
    return "partiya";
  }

  get exerciseTitle() {
    return "Партия";
  }

  _setup() {
    this.trials = this.options.trials || DEFAULT_TRIALS;
    this.slowFactor = this.options.slowMode ? 1.5 : 1;
    this.n = Math.min(VOLUME_MAX.partiya, Math.max(1, this.options.startLevel || 1));
    this.maxN = this.n;
    this.trial = 0;
    this.answered = 0;
    this.correct = 0;
    this.rtSum = 0;
    this.rtCount = 0;
    this.seq = [];
    this.window = [];
    this.levelStats = {
      1: { answered: 0, correct: 0 },
      2: { answered: 0, correct: 0 },
      3: { answered: 0, correct: 0 },
    };
    this.state = "idle";
    this.phaseMs = 0;
    this.currentMatch = null;

    this.el.point.replaceChildren();
    this.el.ticks.replaceChildren();
    this.el.point.className = "nb__point";
    this._message("");
    this._feedback("Смотрите на детали. Отвечайте кнопками ниже.", "");
    this.el.answerMatch.addEventListener("click", this._onMatch = () => this._answer(true));
    this.el.answerNew.addEventListener("click", this._onNew = () => this._answer(false));
    this._updateHud();
    this._nextTrial();
  }

  _cleanup() {
    this.el.answerMatch.removeEventListener("click", this._onMatch);
    this.el.answerNew.removeEventListener("click", this._onNew);
  }

  _windowMs() {
    return (WINDOW_MS[this.n] || WINDOW_MS[1]) * this.slowFactor;
  }

  _nextTrial() {
    if (this.answered >= this.trials) {
      this._finish(this._result());
      return;
    }

    const t = this.trial;
    const refIndex = t - this.n;
    let type;
    let isMatch = null;

    if (refIndex >= 0) {
      if (Math.random() < MATCH_CHANCE) {
        type = this.seq[refIndex];
        isMatch = true;
      } else {
        const ref = this.seq[refIndex];
        do {
          type = randomType();
        } while (type === ref);
        isMatch = false;
      }
    } else {
      type = randomType();
    }

    this.seq.push(type);
    this.trial += 1;
    this.currentMatch = isMatch;
    this._renderPoint(type);

    if (isMatch === null) {
      this._setAnswerEnabled(false);
      this.state = "warmup";
      this.phaseMs = WARM_MS * this.slowFactor;
      this._message(`Запоминайте. Сравнение начнётся с ${this.n + 1}-й детали.`);
    } else {
      this._setAnswerEnabled(true);
      this.state = "await";
      this.phaseMs = this._windowMs();
      this._message(`Совпадает с деталью, что была ${stepsWord(this.n)} назад?`);
    }
  }

  _track(correct) {
    const stat = this.levelStats[this.n];
    if (!stat) return;
    stat.answered += 1;
    if (correct) stat.correct += 1;
  }

  _creditedN() {
    for (let n = VOLUME_MAX.partiya; n >= 1; n -= 1) {
      const stat = this.levelStats[n];
      if (stat && stat.answered >= MIN_ANSWERS_PER_LEVEL && stat.correct / stat.answered >= PASS_ACCURACY) {
        return n;
      }
    }
    return 0;
  }

  _answer(value) {
    if (!this.running || this.paused || this.state !== "await") return;
    const correct = value === this.currentMatch;
    const reaction = this._windowMs() - this.phaseMs;

    if (correct) {
      this.correct += 1;
      this.el.point.classList.add("is-correct");
      this._emit("correct");
    } else {
      this.el.point.classList.add("is-wrong");
      this._emit("wrong");
    }

    this.rtSum += reaction;
    this.rtCount += 1;
    this.answered += 1;
    this._track(correct);
    const levelMsg = this._adapt(correct);
    const baseMsg = correct
      ? `Верно · ${Math.round(reaction)} мс`
      : "Ошибка. Сверяйтесь с деталью N шагов назад.";
    this._feedback(levelMsg ? `${baseMsg} ${levelMsg}` : baseMsg, correct ? "hit" : "bad");
    this._updateHud();
    this._setAnswerEnabled(false);

    this.state = "feedback";
    this.phaseMs = FEEDBACK_MS;
  }

  _adapt(correct) {
    this.window.push(correct ? 1 : 0);
    if (this.window.length < WINDOW_SIZE) return "";

    const accuracy = this.window.reduce((sum, value) => sum + value, 0) / this.window.length;
    this.window = [];

    if (accuracy >= 0.8 && this.n < VOLUME_MAX.partiya) {
      this.n += 1;
      this.maxN = Math.max(this.maxN, this.n);
      this.el.ticks.replaceChildren();
      this._emit("level", { n: this.n });
      return `Уровень выше: ${this.n}-back.`;
    }
    if (accuracy < 0.5 && this.n > 1) {
      this.n -= 1;
      this._emit("level", { n: this.n });
      return `Уровень ниже: ${this.n}-back.`;
    }
    return "";
  }

  _renderPoint(type) {
    this.el.point.className = "nb__point";
    this.el.point.replaceChildren();
    const icon = document.createElement("span");
    icon.className = "part-icon";
    paintPart(icon, type);
    this.el.point.appendChild(icon);
    this.el.point.setAttribute("aria-label", `Деталь: ${PARTS[type].name}`);
    this._announce(PARTS[type].name);
    this._renderTicks();
  }

  /* Дорожка памяти: отмечает, на сколько шагов назад смотреть, без подсказки. */
  _renderTicks() {
    const ticks = this.el.ticks;
    ticks.replaceChildren();
    for (let i = 0; i < this.n; i += 1) {
      const tick = document.createElement("span");
      tick.className = "nb__tick";
      if (i === 0) tick.classList.add("nb__tick--ref");
      ticks.appendChild(tick);
    }
    const label = document.createElement("span");
    label.className = "nb__tick-label";
    label.textContent = `${this.n}-back`;
    ticks.appendChild(label);
  }

  _setAnswerEnabled(enabled) {
    this.el.answerMatch.disabled = !enabled;
    this.el.answerNew.disabled = !enabled;
  }

  _updateHud() {
    const accuracy = this.answered ? Math.round((this.correct / this.answered) * 100) : 0;
    this._renderHud({
      levelLabel: "Память",
      level: `${this.n}-back`,
      metricLabel: "Точность",
      metric: `${accuracy}%`,
    });
    this._renderRound(`Деталь ${Math.min(this.answered + 1, this.trials)} / ${this.trials}`);
  }

  _update(dt) {
    if (this.state === "idle") return;
    this.phaseMs -= dt;
    if (this.phaseMs > 0) return;

    if (this.state === "await") {
      /* Время истекло без ответа — засчитываем как ошибку. */
      this.answered += 1;
      this.el.point.classList.add("is-wrong");
      this._emit("wrong");
      this._track(false);
      const levelMsg = this._adapt(false);
      this._feedback(
        levelMsg ? `Пропуск: нужно было ответить. ${levelMsg}` : "Пропуск: нужно было ответить.",
        "bad"
      );
      this._updateHud();
      this._setAnswerEnabled(false);
      this.state = "feedback";
      this.phaseMs = FEEDBACK_MS;
      return;
    }

    if (this.state === "warmup" || this.state === "feedback") {
      this.el.point.className = "nb__point";
      this.state = "gap";
      this.phaseMs = GAP_MS;
      return;
    }

    if (this.state === "gap") {
      this._nextTrial();
    }
  }

  _result() {
    const accuracy = this.answered ? Math.round((this.correct / this.answered) * 100) : 0;
    const credited = this._creditedN();
    return {
      exerciseId: "partiya",
      exerciseTitle: "Партия",
      volume: credited,
      level: credited,
      n: credited,
      maxReachedN: this.maxN,
      finalN: this.n,
      accuracy,
      correct: this.correct,
      answered: this.answered,
      trials: this.answered,
      avgRt: this.rtCount ? Math.round(this.rtSum / this.rtCount) : 0,
      durationMs: Math.round(this.elapsed),
    };
  }

  getStats() {
    const accuracy = this.answered ? Math.round((this.correct / this.answered) * 100) : 0;
    return {
      time: this.el.time ? this.el.time.textContent : "",
      levelLabel: "Память",
      level: `${this.n}-back`,
      metricLabel: "Точность",
      metric: `${accuracy}%`,
    };
  }

  _onKey(event) {
    if (!this._isGameKey(event)) return;
    if (!this.running || this.paused || this.state !== "await") return;
    if (event.code === "ArrowLeft" || event.code === "KeyF") {
      event.preventDefault();
      this._answer(true);
    } else if (event.code === "ArrowRight" || event.code === "KeyJ") {
      event.preventDefault();
      this._answer(false);
    }
  }
}
