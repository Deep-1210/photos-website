/**
 * Helpers for the "photo grows out of its card" animation.
 * Any element showing a photo's thumbnail carries data-photo-thumb="<id>" and contains an <img>.
 */
const CLICK_MEMORY_MS = 1500;
const MIN_VISIBLE = 0.5;

export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const toRect = (rect) => ({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });

function thumbInfo(element) {
  const img = element.querySelector('img');
  const src = img?.currentSrc || img?.src;
  if (!src || !img.complete || !img.naturalWidth) return null;
  const rect = element.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
  return { src, rect: toRect(rect), radius };
}

function visibleFraction(rect) {
  const width = Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0);
  const height = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
  if (width <= 0 || height <= 0) return 0;
  return (width * height) / (rect.width * rect.height);
}

/** Remembers the last photo thumbnail that was clicked (set from a capture-phase click listener). */
export function rememberClickedThumb(ref, event) {
  const element = event.target instanceof Element ? event.target.closest('[data-photo-thumb]') : null;
  if (element) ref.current = { id: element.getAttribute('data-photo-thumb'), element, time: Date.now() };
}

/** The thumbnail just clicked for this photo, if any. */
export function takeClickedThumb(ref, id) {
  const last = ref.current;
  ref.current = null;
  if (!last || last.id !== id || Date.now() - last.time > CLICK_MEMORY_MS || !last.element.isConnected) return null;
  return thumbInfo(last.element);
}

/** The most visible on-screen thumbnail for this photo (at least half visible), if any. */
export function findVisibleThumb(id) {
  let best = null;
  let bestFraction = MIN_VISIBLE;
  for (const element of document.querySelectorAll(`[data-photo-thumb="${CSS.escape(id)}"]`)) {
    const fraction = visibleFraction(element.getBoundingClientRect());
    if (fraction >= bestFraction) {
      const info = thumbInfo(element);
      if (info) {
        best = info;
        bestFraction = fraction;
      }
    }
  }
  return best;
}

/** The viewer's photo area (the newest one, if two are crossfading). */
export function getViewerStage() {
  const stages = document.querySelectorAll('[data-viewer-stage]');
  return stages[stages.length - 1] || null;
}

/** Where a photo of this aspect ratio sits inside a box with object-fit: contain. */
export function fitRect(box, ratio) {
  let width = box.width;
  let height = width / ratio;
  if (height > box.height) {
    height = box.height;
    width = height * ratio;
  }
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height };
}

/** Wait (up to `timeout` ms) for the viewer to render its photo area. */
export function waitForViewerStage(timeout = 1500) {
  return new Promise((resolve) => {
    const start = performance.now();
    const check = () => {
      const stage = getViewerStage();
      const rect = stage?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) resolve(rect);
      else if (performance.now() - start > timeout) resolve(null);
      else requestAnimationFrame(check);
    };
    check();
  });
}
