/* «Сборка» — кратковременная память на порядок.
   Детали подсвечиваются по одной, игрок повторяет порядок. Длина растёт при
   успехе; за сессию несколько попыток, рекорд — самая длинная удержанная
   последовательность. */
import { Exercise } from "./base.js";
import { VOLUME_MAX } from "./config.js";
import { paintPart } from "./dom.js";
import { PARTS, PART_ORDER, randomType } from "./parts.js";

const DEFAULT_ROUNDS = 5;
const START_LENGTH = 3;
const MAX_LENGTH = VOLUME_MAX.sborka;
const SHOW_MS = 780;
const BLANK_MS = 220;
const CHECK_MS = 1600;

export class Sborka extends Exercise {
  get exerciseId() {
    return "sborka";
  }

  get exerciseTitle() {
    return "Сборка";
  }

  _setup() {
    this.rounds = this.options.rounds || DEFAULT_ROUNDS;
    this.slowFactor = this.options.slowMode ? 1.5 : 1;
    this.startLength = this.options.startLevel || this.options.startLength || START_LENGTH;
    this.length = this.startLength;
    this.round = 0;
    this.bestLength = 0;
    this.correctPicks = 0;
    this.totalPicks = 0;
    this.sequence = [];
    this.picks = [];
    this.presentIndex = 0;
    this.presentShowing = false;
    this.state = "idle";
    this.phaseMs = 0;

    this._buildPalette();
    this.el.sbAnswer.replaceChildren();
    this.el.sbSlot.replaceChildren();
    this.el.sbSlot.classList.remove("is-empty");
    this.el.sbUndo.disabled = true;
    this.el.sbUndo.onclick = () => this._undo();
    this._setPaletteEnabled(false);
    this._updateHud();
    this._startRound();
  }

  _cleanup() {
    this.el.sbUndo.onclick = null;
  }

  _buildPalette() {
    const palette = this.el.sbPalette;
    palette.replaceChildren();
    PART_ORDER.forEach((type, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.type = type;
      button.className = "sb-key";
      button.setAttribute(
        "aria-label",
        `${PARTS[type].name} (${PARTS[type].shapeHint}), клавиша ${index + 1}`
      );

      const icon = document.createElement("span");
      icon.className = "part-icon";
      paintPart(icon, type);

      const name = document.createElement("span");
      name.className = "sb-key__name";
      name.textContent = PARTS[type].name;

      const num = document.createElement("span");
      num.className = "sb-key__num mono";
      num.textContent = String(index + 1);

      button.append(icon, name, num);
      button.addEventListener("click", () => this._pick(type));
      palette.appendChild(button);
    });
  }

  _startRound() {
    this.sequence = this._makeSequence(this.length);
    this.picks = [];
    this.presentIndex = 0;
    this.presentShowing = true;
    this.state = "present";
    this.phaseMs = SHOW_MS * this.slowFactor;
    this.el.sbAnswer.replaceChildren();
    this.el.sbUndo.disabled = true;
    this._setPaletteEnabled(false);
    this._focusInto(this.el.stage);
    this._showSlot(this.sequence[0]);
    this._status(`Смотрите: деталь 1 из ${this.length}`, "");
    this._feedback(`Запоминайте порядок из ${this.length} ${this.length === 1 ? "детали" : "деталей"}.`, "");
    this._updateHud();
    this._renderRound(`Попытка ${this.round + 1} / ${this.rounds} · длина ${this.length}`);
  }

  _makeSequence(length) {
    const sequence = [];
    for (let i = 0; i < length; i += 1) {
      let type = randomType();
      let guard = 0;
      while (i > 0 && type === sequence[i - 1] && guard < 20) {
        type = randomType();
        guard += 1;
      }
      sequence.push(type);
    }
    return sequence;
  }

  _showSlot(type) {
    this.el.sbSlot.classList.remove("is-empty");
    this.el.sbSlot.replaceChildren();
    const icon = document.createElement("span");
    icon.className = "part-icon part-icon--lg";
    paintPart(icon, type);
    this.el.sbSlot.appendChild(icon);
    this.el.sbSlot.setAttribute("aria-label", `Деталь: ${PARTS[type].name}`);
    this._announce(`${this.presentIndex + 1}: ${PARTS[type].name}`);
  }

  _blankSlot() {
    this.el.sbSlot.classList.add("is-empty");
    this.el.sbSlot.replaceChildren();
    this.el.sbSlot.setAttribute("aria-label", "Пусто");
  }

  _enterInput() {
    this._blankSlot();
    this.state = "input";
    this.picks = [];
    this.el.sbAnswer.replaceChildren();
    this.el.sbUndo.disabled = true;
    this._setPaletteEnabled(true);
    this._status("Повторите порядок: 0 из " + this.length, "");
    this._feedback("Выбирайте детали в том порядке, как они появлялись.", "");
    this._focusInto(this.el.sbPalette.querySelector(".sb-key"));
  }

  _pick(type) {
    if (!this.running || this.paused || this.state !== "input") return;
    if (this.picks.length >= this.length) return;
    this.picks.push(type);
    this._appendChip(type, this.picks.length - 1);
    this.el.sbUndo.disabled = false;
    this._status(`Повторите порядок: ${this.picks.length} из ${this.length}`, "");
    this._emit("pick");
    if (this.picks.length === this.length) this._enterCheck();
  }

  _undo() {
    if (!this.running || this.paused || this.state !== "input" || !this.picks.length) return;
    this.picks.pop();
    this.el.sbAnswer.lastElementChild?.remove();
    this.el.sbUndo.disabled = this.picks.length === 0;
    this._status(`Повторите порядок: ${this.picks.length} из ${this.length}`, "");
  }

  _appendChip(type, index) {
    const chip = document.createElement("span");
    chip.className = "sb__chip";
    const num = document.createElement("span");
    num.className = "sb__chip__num mono";
    num.textContent = String(index + 1);
    const icon = document.createElement("span");
    icon.className = "part-icon";
    paintPart(icon, type);
    chip.append(num, icon);
    this.el.sbAnswer.appendChild(chip);
  }

  _enterCheck() {
    this._setPaletteEnabled(false);
    this.el.sbUndo.disabled = true;
    this.state = "check";
    this.phaseMs = CHECK_MS;

    let allCorrect = true;
    const chips = [...this.el.sbAnswer.children];
    chips.forEach((chip, index) => {
      const ok = this.picks[index] === this.sequence[index];
      chip.classList.add(ok ? "is-correct" : "is-wrong");
      if (!ok) allCorrect = false;
    });

    this.totalPicks += this.length;
    this.correctPicks += this.picks.filter((type, index) => type === this.sequence[index]).length;

    const isLast = this.round + 1 >= this.rounds;
    if (allCorrect) {
      this.bestLength = Math.max(this.bestLength, this.length);
      this._status(`Верно! Порядок из ${this.length} удержан.`, "hit");
      this._feedback(
        isLast
          ? "Последняя попытка пройдена. Считаем результат."
          : "Длина растёт: следующая последовательность длиннее.",
        "hit"
      );
      this._emit("correct");
      this.length = Math.min(MAX_LENGTH, this.length + 1);
    } else {
      this._status(
        isLast
          ? "Порядок не совпал. Это была последняя попытка."
          : "Порядок не совпал. Следующая попытка — той же длины.",
        "bad"
      );
      this._feedback(`Было: ${this.sequence.map((type) => PARTS[type].name).join(" · ")}`, "bad");
      this._emit("wrong");
    }

    this._updateHud();
  }

  _endCheck() {
    this.round += 1;
    if (this.round >= this.rounds) {
      this._finish(this._result());
      return;
    }
    this._startRound();
  }

  _setPaletteEnabled(enabled) {
    this.el.sbPalette.querySelectorAll(".sb-key").forEach((button) => {
      button.disabled = !enabled;
    });
  }

  _status(text, tone) {
    if (!this.el.sbStatus) return;
    this.el.sbStatus.textContent = text;
    this.el.sbStatus.className = `sb__status${tone ? ` is-${tone}` : ""}`;
  }

  _updateHud() {
    const accuracy = this.totalPicks
      ? Math.round((this.correctPicks / this.totalPicks) * 100)
      : 0;
    this._renderHud({
      levelLabel: "Длина",
      level: String(this.length),
      metricLabel: "Точность",
      metric: `${accuracy}%`,
    });
  }

  _update(dt) {
    if (this.state === "present") {
      this.phaseMs -= dt;
      if (this.phaseMs > 0) return;
      if (this.presentShowing) {
        this._blankSlot();
        this.presentShowing = false;
        this.phaseMs = BLANK_MS * this.slowFactor;
        return;
      }
      this.presentIndex += 1;
      if (this.presentIndex >= this.length) {
        this._enterInput();
        return;
      }
      this.presentShowing = true;
      this._showSlot(this.sequence[this.presentIndex]);
      this._status(`Смотрите: деталь ${this.presentIndex + 1} из ${this.length}`, "");
      this.phaseMs = SHOW_MS * this.slowFactor;
      return;
    }

    if (this.state === "check") {
      this.phaseMs -= dt;
      if (this.phaseMs > 0) return;
      this._endCheck();
    }
  }

  _result() {
    const accuracy = this.totalPicks
      ? Math.round((this.correctPicks / this.totalPicks) * 100)
      : 0;
    return {
      exerciseId: "sborka",
      exerciseTitle: "Сборка",
      volume: this.bestLength,
      level: this.bestLength,
      length: this.bestLength,
      accuracy,
      rounds: this.round,
      correctPicks: this.correctPicks,
      totalPicks: this.totalPicks,
      durationMs: Math.round(this.elapsed),
    };
  }

  getStats() {
    const accuracy = this.totalPicks
      ? Math.round((this.correctPicks / this.totalPicks) * 100)
      : 0;
    return {
      time: this.el.time ? this.el.time.textContent : "",
      levelLabel: "Длина",
      level: String(this.length),
      metricLabel: "Точность",
      metric: `${accuracy}%`,
    };
  }

  _onKey(event) {
    if (!this._isGameKey(event)) return;
    if (!this.running || this.paused || this.state !== "input") return;
    if (event.code === "Backspace") {
      event.preventDefault();
      this._undo();
      return;
    }
    const match = /^(Digit|Numpad)([1-5])$/.exec(event.code);
    if (!match) return;
    event.preventDefault();
    const type = PART_ORDER[Number(match[2]) - 1];
    if (type) this._pick(type);
  }
}
