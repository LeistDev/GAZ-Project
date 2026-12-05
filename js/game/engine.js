/* Игровой цикл: спавн, движение ленты, правила, пауза, метрики. */
import { announce } from "../a11y.js";
import {
  PARTS,
  RULE_CYCLE,
  createRule,
  describePart,
  nextRuleKind,
} from "./rules.js";
import { makePart } from "./spawner.js";
import { hitPoints } from "./scoring.js";

const SVG_NS = "http://www.w3.org/2000/svg";

export const MODES = {
  shift: {
    id: "shift",
    title: "Смена",
    rounds: 4,
    roundMs: 45000,
    level: 1,
    ruleMs: 14000,
    travelMs: 5400,
  },
  warmup: {
    id: "warmup",
    title: "Разминка",
    rounds: 2,
    roundMs: 60000,
    level: 1,
    ruleMs: 18000,
    travelMs: 6100,
  },
  challenge: {
    id: "challenge",
    title: "Испытание",
    rounds: 1,
    roundMs: 60000,
    level: 3,
    ruleMs: 10000,
    travelMs: 4500,
  },
};

function svgUse(href, className) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", href);
  svg.appendChild(use);
  return svg;
}

function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

const scoreFormat = new Intl.NumberFormat("ru-RU");

export class Game {
  constructor({ modeId, elements, onEnd, onEvent }) {
    this.mode = MODES[modeId] || MODES.shift;
    this.elements = elements;
    this.onEnd = onEnd;
    this.onEvent = onEvent || (() => {});

    this.running = false;
    this.paused = false;
    this.parts = [];
    this.selectedId = null;

    this._tick = this._tick.bind(this);
    this._onKey = this._onKey.bind(this);
    this._onResize = this._onResize.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);

    this._timers = new Set();
  }

  start() {
    if (this.running) return;

    this.running = true;
    this.paused = false;
    this.parts = [];
    this.selectedId = null;
    this.elements.parts.replaceChildren();
    this.elements.belt.classList.remove("is-miss", "is-hit");
    this.elements.ruleCard.classList.remove("is-changing");

    this.beltWidth = this.elements.parts.clientWidth || 800;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.hits = 0;
    this.misses = 0;
    this.falseAlarms = 0;
    this.rtSum = 0;
    this.rtCount = 0;
    this.swHits = 0;
    this.swMiss = 0;
    this.swFA = 0;
    this.switchUntil = 0;

    this.roundIndex = 0;
    this.roundElapsed = 0;
    this.totalElapsed = 0;
    this.roundHits = 0;
    this.roundMiss = 0;
    this.roundFA = 0;
    this.level = this.mode.level;
    this.nextRuleAt = this.mode.ruleMs;
    this.ruleWarned = false;
    this.lastTs = 0;
    this.lastHud = -1;
    this.spawnTimer = 900;

    this._nextKind = RULE_CYCLE[0];
    this._changeRule(true);

    this.elements.beltHint.hidden = false;
    this.elements.beltHint.textContent = "Приготовьтесь…";
    this._feedback("Нажимайте только целевые детали.", "");
    this.elements.stage.classList.remove("is-paused");

    this._renderHud();
    this._renderRound();
    this._renderTime();
    this._addListeners();

    this._raf = requestAnimationFrame(this._tick);
  }

  pause() {
    if (!this.running || this.paused) return false;
    this.paused = true;
    this.pausedAt = performance.now();
    this.elements.stage.classList.add("is-paused");
    return true;
  }

  resume() {
    if (!this.running || !this.paused) return false;
    const delta = performance.now() - this.pausedAt;
    this.parts.forEach((part) => {
      part.spawnTs += delta;
    });
    this.lastTs = 0;
    this.paused = false;
    this.elements.stage.classList.remove("is-paused");
    return true;
  }

  stop() {
    this.running = false;
    this.paused = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    this._removeListeners();
    this._clearTimers();
    this.parts.forEach((part) => part.el.remove());
    this.parts = [];
    this.selectedId = null;
    this.elements.stage.classList.remove("is-paused");
  }

  _finish() {
    this.running = false;
    this.paused = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    this._removeListeners();
    this._clearTimers();
    this.parts.forEach((part) => part.el.remove());
    this.parts = [];
    this.selectedId = null;
    this.elements.stage.classList.remove("is-paused");

    if (this.onEnd) {
      this.onEnd({
        mode: this.mode,
        score: this.score,
        level: this.level,
        completedRounds: this.mode.rounds,
        stats: {
          hits: this.hits,
          misses: this.misses,
          falseAlarms: this.falseAlarms,
          rtSum: this.rtSum,
          rtCount: this.rtCount,
          swHits: this.swHits,
          swMiss: this.swMiss,
          swFA: this.swFA,
          bestStreak: this.bestStreak,
        },
      });
    }
  }

  _addListeners() {
    window.addEventListener("keydown", this._onKey);
    window.addEventListener("resize", this._onResize);
    this.elements.parts.addEventListener("pointerdown", this._onPointerDown);
  }

  _removeListeners() {
    window.removeEventListener("keydown", this._onKey);
    window.removeEventListener("resize", this._onResize);
    this.elements.parts.removeEventListener("pointerdown", this._onPointerDown);
  }

  _clearTimers() {
    this._timers.forEach((timer) => window.clearTimeout(timer));
    this._timers.clear();
  }

  _later(callback, delay) {
    const timer = window.setTimeout(() => {
      this._timers.delete(timer);
      callback();
    }, delay);
    this._timers.add(timer);
    return timer;
  }

  _tick(timestamp) {
    if (!this.running) return;

    if (!this.paused) {
      if (!this.lastTs) this.lastTs = timestamp;
      const dt = Math.min(timestamp - this.lastTs, 80);
      this.lastTs = timestamp;
      this._update(dt);
      if (!this.running) return;
    }

    this._raf = requestAnimationFrame(this._tick);
  }

  _update(dt) {
    this.roundElapsed += dt;
    this.totalElapsed += dt;

    if (
      !this.ruleWarned &&
      this.nextRuleAt - this.roundElapsed <= 900 &&
      this.mode.roundMs - this.roundElapsed > 2500
    ) {
      this.ruleWarned = true;
      this._feedback("Скоро новое правило…", "warning");
    }

    if (
      this.roundElapsed >= this.nextRuleAt &&
      this.mode.roundMs - this.roundElapsed > 2200
    ) {
      this.nextRuleAt = Math.max(
        this.nextRuleAt + this.mode.ruleMs,
        this.roundElapsed + 1200
      );
      this.ruleWarned = false;
      this._changeRule(false);
    }

    this.spawnTimer -= dt;
    const maxParts = this._maxParts();
    if (this.spawnTimer <= 0 && this.parts.length < maxParts) {
      this._spawn();
      this.spawnTimer = this._spawnInterval(maxParts);
    }

    for (const part of [...this.parts]) {
      part.x -= (part.speed * dt) / 1000;
      part.el.style.transform = `translate3d(${part.x}px, -50%, 0)`;
      if (part.x + part.size < 0) {
        this._exitPart(part);
      }
    }

    if (this.roundElapsed - this.lastHud >= 80) {
      this._renderTime();
      this.lastHud = this.roundElapsed;
    }

    if (this.roundElapsed >= this.mode.roundMs) {
      this._endRound();
    }
  }

  _travelMs() {
    return Math.max(3200, this.mode.travelMs - (this.level - 1) * 380);
  }

  _maxParts() {
    const base = Math.max(3, Math.min(6, Math.round(this.beltWidth / 190) + 1));
    const bonus = Math.floor((this.level - 1) / 2);
    const ceiling = this.beltWidth < 520 ? 4 : 6;
    return Math.min(ceiling, base + bonus);
  }

  _spawnInterval(maxParts) {
    return Math.max(620, this._travelMs() / maxParts);
  }

  _spawn() {
    const activeTargets = this.parts.filter(
      (part) => !part.tapped && this._isTarget(part)
    ).length;

    let forceTarget = null;
    if (activeTargets === 0) forceTarget = true;
    else if (activeTargets >= 2) forceTarget = false;
    else forceTarget = Math.random() < 0.55;

    const spec = makePart(this.rule, {
      forceTarget,
      defectChance: this.rule.kind === "defect" ? 0.34 : 0.16,
    });

    const element = document.createElement("button");
    element.type = "button";
    element.className = `part is-${spec.type}`;
    element.tabIndex = -1;
    element.setAttribute("aria-label", describePart(spec));
    element.appendChild(svgUse(PARTS[spec.type].symbol));
    if (spec.defective) {
      const defect = document.createElement("span");
      defect.className = "part__defect";
      defect.appendChild(svgUse("#part-crack"));
      element.appendChild(defect);
    }

    this.elements.parts.appendChild(element);
    const size = element.offsetWidth || 56;
    const id = `p${Date.now().toString(36)}${Math.round(Math.random() * 9999)}`;
    element.dataset.id = id;

    const speed =
      (this.beltWidth / (this._travelMs() / 1000)) * (0.95 + Math.random() * 0.1);

    const part = {
      id,
      type: spec.type,
      defective: spec.defective,
      warm: spec.warm,
      el: element,
      size,
      speed,
      x: this.beltWidth - size,
      spawnTs: performance.now(),
      tapped: false,
    };

    element.style.transform = `translate3d(${part.x}px, -50%, 0)`;
    this.parts.push(part);
    this.elements.beltHint.hidden = true;
  }

  _isTarget(part) {
    return this.rule.test({
      type: part.type,
      warm: part.warm,
      defective: part.defective,
    });
  }

  _tap(part) {
    if (!this.running || this.paused || part.tapped) return;
    part.tapped = true;

    if (this._isTarget(part)) {
      const reaction = Math.max(0, performance.now() - part.spawnTs);
      const nextStreak = this.streak + 1;
      const points = hitPoints({
        reactionMs: reaction,
        travelMs: this._travelMs(),
        streak: nextStreak,
      });

      this.hits += 1;
      this.roundHits += 1;
      this.streak = nextStreak;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.score += points;
      this.rtSum += reaction;
      this.rtCount += 1;
      if (this.totalElapsed <= this.switchUntil) this.swHits += 1;

      part.el.classList.add("is-hit");
      this._popup(part, `+${points}`, "");
      this._feedback(`Попадание · ${Math.round(reaction)} мс`, "hit");
      this._emit("hit", { reaction, points });
      this._removePart(part, 220);
    } else {
      this.falseAlarms += 1;
      this.roundFA += 1;
      this.streak = 0;
      this.score = Math.max(0, this.score - 50);
      if (this.totalElapsed <= this.switchUntil) this.swFA += 1;

      part.el.classList.add("is-wrong");
      this._popup(part, "−50", "bad");
      this._flashBelt("miss");
      this._feedback("Ложное нажатие: это не цель.", "bad");
      this._emit("false");
      this._removePart(part, 300);
    }

    this._renderHud();
  }

  _exitPart(part) {
    const index = this.parts.indexOf(part);
    if (index < 0) return;
    this.parts.splice(index, 1);
    part.el.remove();
    if (this.selectedId === part.id) this.selectedId = null;
    if (part.tapped) return;

    if (this._isTarget(part)) {
      this.misses += 1;
      this.roundMiss += 1;
      this.streak = 0;
      if (this.totalElapsed <= this.switchUntil) this.swMiss += 1;
      this._flashBelt("miss");
      this._feedback(`Пропуск: ${describePart(part)}`, "bad");
      this._emit("miss");
      this._renderHud();
    }
  }

  _removePart(part, delay) {
    const index = this.parts.indexOf(part);
    if (index >= 0) this.parts.splice(index, 1);
    if (this.selectedId === part.id) this.selectedId = null;
    if (delay) {
      this._later(() => part.el.remove(), delay);
    } else {
      part.el.remove();
    }
  }

  _popup(part, text, tone) {
    const popup = document.createElement("span");
    popup.className = `popup${tone ? ` popup--${tone}` : ""}`;
    popup.textContent = text;
    popup.style.left = `${part.x + part.size / 2}px`;
    popup.style.top = "38%";
    this.elements.parts.appendChild(popup);
    this._later(() => popup.remove(), 760);
  }

  _flashBelt(kind) {
    this.elements.belt.classList.remove("is-miss", "is-hit");
    void this.elements.belt.offsetWidth;
    this.elements.belt.classList.add(kind === "hit" ? "is-hit" : "is-miss");
    this._later(() => {
      this.elements.belt.classList.remove("is-miss", "is-hit");
    }, 180);
  }

  _endRound() {
    const decisions = this.roundHits + this.roundMiss + this.roundFA;
    const accuracy = decisions >= 3 ? this.roundHits / decisions : null;
    if (accuracy !== null && accuracy >= 0.85 && this.level < 5) {
      this.level += 1;
    }

    this.roundIndex += 1;
    if (this.roundIndex >= this.mode.rounds) {
      this._finish();
      return;
    }

    this.roundElapsed = 0;
    this.roundHits = 0;
    this.roundMiss = 0;
    this.roundFA = 0;
    this.nextRuleAt = this.mode.ruleMs;
    this.ruleWarned = false;
    this.spawnTimer = 700;

    this._renderRound();
    this._renderTime();
    this._renderHud();
    this._feedback(
      `Раунд ${this.roundIndex + 1} из ${this.mode.rounds}. ${
        this.level > this.mode.level ? "Темп выше." : "Продолжайте."
      }`,
      "warning"
    );
    this._emit("round", { round: this.roundIndex + 1, level: this.level });
  }

  _changeRule(silent) {
    const kind = this._nextKind || RULE_CYCLE[0];
    this._nextKind = nextRuleKind(kind);
    this.rule = createRule(kind);
    this._renderRule();

    if (silent) return;

    this.switchUntil = this.totalElapsed + 4000;
    this.elements.ruleCard.classList.add("is-changing");
    this._later(() => {
      this.elements.ruleCard.classList.remove("is-changing");
    }, 520);
    this._feedback(`Новое правило: ${this.rule.label}`, "warning");
    announce(`Новое правило: ${this.rule.label}`);
    this._emit("rule", { rule: this.rule });
  }

  _renderRule() {
    const rule = this.rule;
    this.elements.ruleText.textContent = rule.label;
    this.elements.ruleHint.textContent = rule.hint;
    this.elements.ruleCard.setAttribute(
      "aria-label",
      `Правило: ${rule.label}. ${rule.hint}`
    );

    const badge = this.elements.ruleBadge;
    badge.replaceChildren();

    if (rule.visual.type === "shape") {
      const icon = svgUse(
        PARTS[rule.visual.partType].symbol,
        `rule-shape rule-shape--${rule.visual.partType}`
      );
      badge.appendChild(icon);
      return;
    }

    if (rule.visual.type === "color") {
      const wrap = document.createElement("span");
      wrap.className = "rule-mini-parts";
      rule.visual.types.forEach((type) => {
        wrap.appendChild(
          svgUse(PARTS[type].symbol, `rule-mini rule-shape--${type}`)
        );
      });
      badge.appendChild(wrap);
      return;
    }

    badge.appendChild(svgUse("#part-crack", "rule-defect"));
  }

  _renderHud() {
    this.elements.score.textContent = scoreFormat.format(this.score);
    this.elements.streak.textContent = `×${this.streak}`;
  }

  _renderRound() {
    this.elements.round.textContent = `Раунд ${this.roundIndex + 1} / ${this.mode.rounds}`;
  }

  _renderTime() {
    const remaining = Math.max(0, this.mode.roundMs - this.roundElapsed);
    this.elements.time.textContent = formatClock(remaining);
    const ratio = remaining / this.mode.roundMs;
    this.elements.timeBar.style.transform = `scaleX(${ratio})`;
  }

  _feedback(text, tone) {
    const element = this.elements.feedback;
    element.textContent = text;
    element.className = `feedback${tone ? ` is-${tone}` : ""}`;
  }

  _emit(type, payload) {
    if (this.onEvent) this.onEvent(type, payload);
  }

  _onResize() {
    this.beltWidth = this.elements.parts.clientWidth || this.beltWidth;
  }

  _onPointerDown(event) {
    const element = event.target.closest(".part");
    if (!element) return;
    event.preventDefault();
    const part = this.parts.find((item) => item.el === element);
    if (part) this._tap(part);
  }

  _onKey(event) {
    if (!this.running || this.paused) return;

    if (event.code === "KeyA" || event.code === "ArrowLeft") {
      event.preventDefault();
      this._moveSelection(-1);
      return;
    }
    if (event.code === "KeyD" || event.code === "ArrowRight") {
      event.preventDefault();
      this._moveSelection(1);
      return;
    }
    if (event.code === "Space") {
      if (document.activeElement && document.activeElement.id === "btn-pause") {
        return;
      }
      event.preventDefault();
      this._tapSelected();
    }
  }

  _moveSelection(direction) {
    const list = this.parts
      .filter((part) => !part.tapped)
      .sort((a, b) => a.x - b.x);
    if (!list.length) return;

    let index = list.findIndex((part) => part.id === this.selectedId);
    if (index === -1) {
      index = direction > 0 ? 0 : list.length - 1;
    } else {
      index = (index + direction + list.length) % list.length;
    }
    this._select(list[index]);
  }

  _select(part) {
    this.parts.forEach((item) => {
      item.el.classList.toggle("is-selected", item.id === part.id);
    });
    this.selectedId = part.id;
    announce(`Выбрано: ${describePart(part)}`);
  }

  _tapSelected() {
    let part = this.parts.find((item) => item.id === this.selectedId);
    if (!part) {
      part = this.parts
        .filter((item) => !item.tapped)
        .sort((a, b) => a.x - b.x)[0];
    }
    if (part) this._tap(part);
  }
}