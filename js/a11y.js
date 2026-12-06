/* Доступность: анонсы, reduced motion. */
const liveRegion = document.getElementById("live-region");

export function announce(message) {
  if (!liveRegion || !message) return;
  liveRegion.textContent = "";
  window.setTimeout(() => {
    liveRegion.textContent = message;
  }, 30);
}

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function setReducedMotion(enabled) {
  document.documentElement.classList.toggle("reduce-motion", Boolean(enabled));
}

export function focusHeading(screen) {
  const heading = screen && screen.querySelector("h1");
  if (!heading) return;
  heading.setAttribute("tabindex", "-1");
  heading.focus({ preventScroll: true });
}