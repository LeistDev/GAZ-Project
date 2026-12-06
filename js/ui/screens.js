/* Переход между экранами и тосты. Один <main>, без перезагрузки. */
import { focusHeading } from "../a11y.js";

const screens = new Map();
document.querySelectorAll("[data-screen]").forEach((screen) => {
  screens.set(screen.dataset.screen, screen);
});

let currentView = null;

export function currentScreen() {
  return currentView;
}

export function showScreen(name, options = {}) {
  const target = screens.get(name);
  if (!target) return false;

  screens.forEach((screen, key) => {
    screen.hidden = key !== name;
  });

  document.body.dataset.view = name;
  currentView = name;

  document.querySelectorAll(".nav-link").forEach((link) => {
    if (link.dataset.nav === name) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });

  window.scrollTo(0, 0);
  if (options.focus !== false) {
    focusHeading(target);
  }
  return true;
}

export function toast(message, tone = "info") {
  const containerId = tone === "danger" ? "toasts-alert" : "toasts";
  const container = document.getElementById(containerId);
  if (!container || !message) return;

  const item = document.createElement("div");
  item.className = `toast toast--${tone}`;
  item.textContent = message;
  container.appendChild(item);

  window.setTimeout(() => {
    item.classList.add("is-leaving");
    window.setTimeout(() => item.remove(), 240);
  }, 4000);
}