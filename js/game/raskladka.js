/* «Раскладка» — зрительно-пространственная память.
   На сетке слотов часть ячеек занята деталями. Показ краткий, затем детали
   скрываются — игрок отмечает, где они были. Число деталей и размер сетки
   растут при успехе. Проверка — по кнопке «Проверить», чтобы случайный
   мимо-тап не засчитывался как ошибка памяти. */
import { Exercise } from "./base.js";
import { VOLUME_MAX } from "./config.js";
import { paintPart } from "./dom.js";
import { PARTS, randomType } from "./parts.js";

const LEVELS = [
  { cols: 3, count: 3 },
  { cols: 3, count: 4 },
  { cols: 4, count: 5 },
  { cols: 4, count: 6 },
  { cols: 4, count: 7 },
  { cols: 4, count: 8 },
];

console.assert(LEVELS[LEVELS.length - 1].count === VOLUME_MAX.raskladka, "LEVELS должен доходить до VOLUME_MAX.raskladka");

const DEFAULT_ROUNDS = 6;
const CHECK_MS = 1700;

export class Raskladka extends Exercise {
  get exerciseId() {
    return "raskladka";
  }

  get exerciseTitle() {
    return "Раскладка";
  }

  _setup() {
    this.rounds = this.options.rounds || DEFAULT_ROUNDS;
    this.slowFactor = this.options.slowMode ? 1.5 : 1;
    const startCount = this.options.startLevel || LEVELS[0].count;
    const found = LEVELS.findIndex((level) => level.count >= startCount);
    this.levelIndex = found === -1 ? LEVELS.length - 1 : found;
    this.round = 0;
    this.bestCorrect = 0;
    this.correctTotal = 0;
    this.targetTotal = 0;
    this.targets = new Map();
    this.marks = new Set();
    this.state = "idle";
    this.phaseMs = 0;

    this.el.rkGrid.addEventListener("click", this._onGridClick = (event) => this._onCell(event));
    this.el.rkCheck.disabled = true;
    this.el.rkCheck.addEventListener("click", this._onCheck = () => this._enterCheck());
    this._updateHud();
    this._startRound();
  }

  _cleanup() {
    this.el.rkGrid.removeEventListener("click", this._onGridClick);
    this.el.rkCheck.removeEventListener("click", this._onCheck);
  }

  _level() {
    return LEVELS[Math.min(this.levelIndex, LEVELS.length - 1)];
  }

  _startRound() {
    const { cols, count } = this._level();
    this.cols = cols;
    this.count = count;
    this.marks = new Set();
    this.targets = new Map();

    const total = cols * cols;
    const pool = [...Array(total).keys()];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    pool.slice(0, count).forEach((index) => this.targets.set(index, randomType()));

    this._focusInto(this.el.stage);
    this._buildGrid();
    this.el.rkCheck.disabled = true;

    const showMs = Math.min(3600, 1400 + count * 260) * this.slowFactor;
    this.state = "show";
    this.phaseMs = showMs;
    this._status("Запомните, где детали.", "");
    this._feedback(`Сетка ${cols}×${cols}, ${count} ${this._plural(count)}.`, "");
    this._updateHud();
    this._renderRound(`Раунд ${this.round + 1} / ${this.rounds} · ${count} ${this._plural(count)}`);
  }

  _plural(count) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return "деталь";
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "детали";
    return "деталей";
  }

  _buildGrid() {
    const grid = this.el.rkGrid;
    grid.replaceChildren();
    grid.style.setProperty("--cols", String(this.cols));
    grid.classList.toggle("rk-grid--wide", this.cols >= 4);

    const total = this.cols * this.cols;
    for (let index = 0; index < total; index += 1) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "rk-cell";
      cell.dataset.index = String(index);
      cell.style.setProperty("--i", String(index));

      const type = this.targets.get(index);
      if (type) {
        cell.classList.add("is-target");
        const icon = document.createElement("span");
        icon.className = "part-icon";
        paintPart(icon, type);
        cell.appendChild(icon);
        cell.setAttribute("aria-label", `Ячейка ${index + 1}: ${PARTS[type].name}`);
      } else {
        cell.setAttribute("aria-label", `Ячейка ${index + 1}: пусто`);
      }

      grid.appendChild(cell);
    }
  }

  _enterInput() {
    this.state = "input";
    this.marks = new Set();
    this.el.rkCheck.disabled = true;
    this.el.rkGrid.querySelectorAll(".rk-cell").forEach((cell) => {
      cell.classList.remove("is-target");
      cell.classList.add("is-empty");
      cell.querySelector(".part-icon")?.remove();
      cell.setAttribute("aria-label", `Ячейка ${Number(cell.dataset.index) + 1}`);
      cell.setAttribute("aria-pressed", "false");
    });
    this._status(`Отметьте ${this.count} ${this._plural(this.count)}: 0 из ${this.count}`, "");
    this._feedback("Отмечайте ячейки, где были детали. Затем — «Проверить».", "");
    this._focusInto(this.el.rkGrid.querySelector(".rk-cell"));
  }

  _onCell(event) {
    const cell = event.target.closest(".rk-cell");
    if (!cell) return;
    const index = Number(cell.dataset.index);
    if (this.state !== "input") return;

    if (this.marks.has(index)) {
      this.marks.delete(index);
      cell.classList.remove("is-marked");
      cell.setAttribute("aria-pressed", "false");
    } else {
      if (this.marks.size >= this.count) return;
      this.marks.add(index);
      cell.classList.add("is-marked");
      cell.setAttribute("aria-pressed", "true");
      this._emit("pick");
    }

    const ready = this.marks.size === this.count;
    this.el.rkCheck.disabled = !ready;
    this._status(
      ready
        ? `Готово: ${this.count} ${this._plural(this.count)}. Нажмите «Проверить».`
        : `Отметьте ${this.count} ${this._plural(this.count)}: ${this.marks.size} из ${this.count}`,
      ""
    );
  }

  _enterCheck() {
    if (this.state !== "input" || this.marks.size !== this.count) return;
    this.el.rkCheck.disabled = true;
    this.state = "check";
    this.phaseMs = CHECK_MS;

    let correct = 0;
    this.el.rkGrid.querySelectorAll(".rk-cell").forEach((cell) => {
      const index = Number(cell.dataset.index);
      const type = this.targets.get(index);
      const isTarget = Boolean(type);
      const isMarked = this.marks.has(index);
      const n = index + 1;
      if (isTarget && isMarked) {
        cell.classList.add("is-correct");
        cell.setAttribute("aria-label", `Ячейка ${n}: верно, ${PARTS[type].name}`);
        correct += 1;
      } else if (isMarked) {
        cell.classList.add("is-wrong");
        cell.setAttribute("aria-label", `Ячейка ${n}: ошибка, было пусто`);
      } else if (isTarget) {
        cell.classList.add("is-missed");
        cell.setAttribute("aria-label", `Ячейка ${n}: пропущена, ${PARTS[type].name}`);
      }
      cell.disabled = true;
    });

    this.correctTotal += correct;
    this.targetTotal += this.count;
    this.bestCorrect = Math.max(this.bestCorrect, correct);
    this._updateHud();

    const isLast = this.round + 1 >= this.rounds;
    const perfect = correct === this.count;
    if (perfect) {
      this._status(`Верно: ${correct} из ${this.count}.`, "hit");
      this._feedback(
        isLast
          ? "Все позиции восстановлены. Считаем результат."
          : "Все позиции восстановлены. Дальше сложнее.",
        "hit"
      );
      this._emit("correct");
      this.levelIndex = Math.min(this.levelIndex + 1, LEVELS.length - 1);
    } else {
      this._status(`Верно ${correct} из ${this.count}.`, "bad");
      this._feedback(
        isLast
          ? "Часть позиций перепутана. Это был последний раунд."
          : "Часть позиций перепутана. Следующая раскладка той же сложности.",
        "bad"
      );
      this._emit("wrong");
    }
  }

  _endCheck() {
    this.round += 1;
    if (this.round >= this.rounds) {
      this._finish(this._result());
      return;
    }
    this._startRound();
  }

  _status(text, tone) {
    if (!this.el.rkStatus) return;
    this.el.rkStatus.textContent = text;
    this.el.rkStatus.className = `rk__status${tone ? ` is-${tone}` : ""}`;
  }

  _updateHud() {
    this._renderHud({
      levelLabel: "Деталей",
      level: String(this.count),
      metricLabel: "Верно",
      metric: `${this.bestCorrect}`,
    });
  }

  _update(dt) {
    if (this.state === "show") {
      this.phaseMs -= dt;
      if (this.phaseMs > 0) return;
      this._enterInput();
      return;
    }
    if (this.state === "check") {
      this.phaseMs -= dt;
      if (this.phaseMs > 0) return;
      this._endCheck();
    }
  }

  _result() {
    const accuracy = this.targetTotal
      ? Math.round((this.correctTotal / this.targetTotal) * 100)
      : 0;
    return {
      exerciseId: "raskladka",
      exerciseTitle: "Раскладка",
      volume: this.bestCorrect,
      level: this.bestCorrect,
      positions: this.bestCorrect,
      accuracy,
      rounds: this.round,
      correctTotal: this.correctTotal,
      targetTotal: this.targetTotal,
      durationMs: Math.round(this.elapsed),
    };
  }

  getStats() {
    return {
      time: this.el.time ? this.el.time.textContent : "",
      levelLabel: "Деталей",
      level: String(this.count),
      metricLabel: "Верно",
      metric: String(this.bestCorrect),
    };
  }

  _onKey(event) {
    if (!this._isGameKey(event)) return;
    if (!this.running || this.paused || this.state !== "input") return;
    if (event.code === "Enter" || event.code === "NumpadEnter") {
      if (this.marks.size === this.count) {
        event.preventDefault();
        this._enterCheck();
      }
      return;
    }
    const cell = document.activeElement;
    if (!cell || !cell.classList.contains("rk-cell")) return;

    const index = Number(cell.dataset.index);
    const row = Math.floor(index / this.cols);
    const col = index % this.cols;
    let next = null;

    if (event.code === "ArrowRight" && col < this.cols - 1) next = index + 1;
    if (event.code === "ArrowLeft" && col > 0) next = index - 1;
    if (event.code === "ArrowDown" && row < this.cols - 1) next = index + this.cols;
    if (event.code === "ArrowUp" && row > 0) next = index - this.cols;
    if (next === null) return;

    event.preventDefault();
    const target = this.el.rkGrid.querySelector(`.rk-cell[data-index="${next}"]`);
    if (target) target.focus();
  }
}
