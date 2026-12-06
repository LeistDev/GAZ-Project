/* Общая основа упражнений: цикл через requestAnimationFrame, пауза,
   таймер сессии, HUD, фидбек. Пауза замораживает время и анимации. */
import { announce } from "../a11y.js";
import { clamp01, formatClock } from "./dom.js";

export class Exercise {
  constructor({ elements, onEnd, onEvent, options = {} }) {
    this.el = elements;
    this.onEnd = onEnd;
    this.onEvent = onEvent || (() => {});
    this.options = options;

    this.running = false;
    this.paused = false;
    this.elapsed = 0;
    this.capMs = options.capMs || 180000;

    this._raf = null;
    this._lastTs = 0;
    this._tick = this._tick.bind(this);
    this._onKey = this._onKey.bind(this);
  }

  get exerciseId() {
    return "base";
  }

  get exerciseTitle() {
    return "Тренировка";
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.elapsed = 0;
    this._lastTs = 0;
    this.el.stage.classList.remove("is-paused");
    this._message("");
    this._setup();
    this._addListeners();
    this._renderTime();
    this._raf = requestAnimationFrame(this._tick);
  }

  /* Переопределяют наследники. */
  _setup() {}
  _update() {}
  _cleanup() {}
  _timeUp() {
    this._finish(this._result());
  }
  _result() {
    return { exerciseId: this.exerciseId, volume: 0, accuracy: 0 };
  }
  _onKey() {}

  _tick(timestamp) {
    if (!this.running) return;

    if (!this.paused) {
      if (!this._lastTs) this._lastTs = timestamp;
      const dt = Math.min(timestamp - this._lastTs, 1000);
      this._lastTs = timestamp;
      this.elapsed += dt;
      this._renderTime();
      this._update(dt);
      if (!this.running) return;
      if (this.elapsed >= this.capMs) {
        this._timeUp();
        return;
      }
    }

    this._raf = requestAnimationFrame(this._tick);
  }

  pause() {
    if (!this.running || this.paused) return false;
    this.paused = true;
    this.el.stage.classList.add("is-paused");
    return true;
  }

  resume() {
    if (!this.running || !this.paused) return false;
    this._lastTs = 0;
    this.paused = false;
    this.el.stage.classList.remove("is-paused");
    return true;
  }

  stop() {
    this._teardown();
  }

  _teardown() {
    this.running = false;
    this.paused = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    this._removeListeners();
    this.el.stage.classList.remove("is-paused");
    this._cleanup();
  }

  _finish(result) {
    if (!this.running) return;
    this._teardown();
    if (this.onEnd) this.onEnd(result || this._result());
  }

  _addListeners() {
    window.addEventListener("keydown", this._onKey);
  }

  _removeListeners() {
    window.removeEventListener("keydown", this._onKey);
  }

  _renderTime() {
    const remaining = Math.max(0, this.capMs - this.elapsed);
    if (this.el.time) this.el.time.textContent = formatClock(remaining);
    if (this.el.timeBar) {
      this.el.timeBar.style.transform = `scaleX(${clamp01(remaining / this.capMs)})`;
    }
  }

  _renderHud({ levelLabel, level, metricLabel, metric }) {
    if (this.el.levelLabel && levelLabel) this.el.levelLabel.textContent = levelLabel;
    if (this.el.level && level !== undefined) this.el.level.textContent = level;
    if (this.el.metricLabel && metricLabel) this.el.metricLabel.textContent = metricLabel;
    if (this.el.metric && metric !== undefined) this.el.metric.textContent = metric;
  }

  _feedback(text, tone = "", { speak = Boolean(tone) } = {}) {
    const element = this.el.feedback;
    if (!element) return;
    element.textContent = text;
    element.className = `feedback${tone ? ` is-${tone}` : ""}`;
    if (speak) this._announce(text);
  }

  _focusInto(element) {
    if (!element) return;
    const active = document.activeElement;
    const lost = !active || active === document.body;
    if (lost || this.el.stage.contains(active)) {
      element.focus({ preventScroll: true });
    }
  }

  _isGameKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return false;
    if (event.target && event.target.closest("input, textarea, select, dialog[open]")) return false;
    return true;
  }

  _message(text) {
    const element = this.el.question;
    if (!element) return;
    element.textContent = text;
    element.hidden = !text;
  }

  _renderRound(text) {
    if (this.el.round) this.el.round.textContent = text;
  }

  _emit(type, payload) {
    this.onEvent(type, payload);
  }

  _announce(message) {
    announce(message);
  }

  getStats() {
    return {
      time: formatClock(Math.max(0, this.capMs - this.elapsed)),
      levelLabel: "Уровень",
      level: 0,
      metricLabel: "Точность",
      metric: "0%",
    };
  }
}
