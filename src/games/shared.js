import { useEffect, useRef, useState } from 'react';
import { lockScroll } from '../utils/scrollLock.js';

/** Shared bits for the full-screen games (PeopleQuiz, PhotoPuzzle). */

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function shuffled(items, random = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** 42_000 → "0:42", 3_725_000 → "1:02:05". */
export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) ?? fallback : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private mode / storage full: best scores just aren't kept
  }
}

export function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.(query).matches));
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return undefined;
    const update = () => setReduced(list.matches);
    list.addEventListener?.('change', update);
    return () => list.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Full-screen dialog behaviour: locks page scroll, Esc closes, focus moves into the dialog,
 * Tab stays inside it, and focus goes back to where it was on close.
 */
export function useDialog(onClose) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => lockScroll(), []);

  useEffect(() => {
    const previous = document.activeElement;
    const node = ref.current;
    const first = node?.querySelector('[data-autofocus]') || node;
    first?.focus?.({ preventScroll: true });
    return () => {
      if (previous && previous.isConnected && typeof previous.focus === 'function') previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current?.();
        return;
      }
      if (event.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!items.length) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      const active = document.activeElement;
      if (!ref.current.contains(active)) {
        event.preventDefault();
        firstItem.focus();
      } else if (event.shiftKey && (active === firstItem || active === ref.current)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && active === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, []);

  return ref;
}

/** Keys typed into a form control or pressed on a button shouldn't also drive the game. */
export function isTypingTarget(target) {
  return Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"]'));
}

export const canShareFiles = () => {
  try {
    return typeof navigator !== 'undefined' && Boolean(navigator.canShare?.({ files: [new File([new Blob()], 'a.jpg', { type: 'image/jpeg' })] }));
  } catch {
    return false;
  }
};

export const safeFileName = (name) => `${String(name || 'Memories').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Memories'}.jpg`;

export function canvasToJpeg(canvas, quality = 0.92) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/** Share a JPEG with the system share sheet when files can be shared, otherwise download it. */
export async function shareOrDownload(blob, name, { title, text, onToast } = {}) {
  if (!blob) {
    onToast?.('The image couldn’t be made');
    return;
  }
  const file = safeFileName(name);
  if (canShareFiles()) {
    try {
      await navigator.share({ files: [new File([blob], file, { type: 'image/jpeg' })], title, text });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return; // the person cancelled
      // otherwise fall through to a download
    }
  }
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: file });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  onToast?.('Image saved');
}

/** Draw an ImageStore image cropped to fill a box (optionally with rounded corners). */
export function drawCover(ctx, image, x, y, w, h, radius = 0) {
  ctx.save();
  ctx.beginPath();
  if (radius && ctx.roundRect) ctx.roundRect(x, y, w, h, radius);
  else ctx.rect(x, y, w, h);
  ctx.clip();
  if (image?.main) {
    const scale = Math.max(w / image.width, h / image.height);
    const dw = image.width * scale;
    const dh = image.height * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.main, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#2a2624';
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

export const serif = (size, italic = false) => `${italic ? 'italic ' : ''}600 ${Math.round(size)}px "Cormorant Garamond", Georgia, serif`;
export const sans = (size, weight = 600) => `${weight} ${Math.round(size)}px Inter, "Segoe UI", system-ui, sans-serif`;

/** Small uppercase label with letter spacing, centred at x. */
export function drawEyebrow(ctx, text, x, y, size) {
  ctx.save();
  ctx.font = sans(size);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(size * 0.22)}px`;
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.restore();
}
