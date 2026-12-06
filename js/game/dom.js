/* Небольшие DOM-помощники для игровых сцен. */
import { PARTS } from "./parts.js";

const SVG_NS = "http://www.w3.org/2000/svg";

export function svgUse(href, className) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const symbol = typeof href === "string" && href.startsWith("#")
    ? document.getElementById(href.slice(1))
    : null;
  const viewBox = symbol && symbol.getAttribute("viewBox");
  svg.setAttribute("viewBox", viewBox || "0 0 64 64");
  if (className) svg.setAttribute("class", className);
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", href);
  svg.appendChild(use);
  return svg;
}

/* Помещает силуэт детали внутрь элемента и ставит класс цвета. */
export function paintPart(element, type) {
  const spec = PARTS[type];
  if (!spec) return element;
  element.classList.add("part", spec.className);
  element.appendChild(svgUse(spec.symbol));
  return element;
}

export function formatClock(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}
