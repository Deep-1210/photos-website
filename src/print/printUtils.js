/**
 * Small helpers shared by the photo calendar and the poster: choosing "best" photos, drawing a
 * photo cropped into a box, and fitting text on a canvas.
 */

export const SERIF = '"Cormorant Garamond", Georgia, serif';
export const SANS = 'Inter, "Segoe UI", system-ui, sans-serif, "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji"';

export const serif = (size, weight = 600, style = 'italic') => `${style} ${weight} ${size}px ${SERIF}`;
export const sans = (size, weight = 500) => `${weight} ${size}px ${SANS}`;

/** Width ÷ height of the photo as shown (after turning); a camera-like guess when unknown. */
export function ratioOf(photo) {
  if (photo.aspectRatio > 0) return photo.aspectRatio;
  if (photo.width && photo.height) {
    const turned = photo.rotate === 90 || photo.rotate === 270;
    return turned ? photo.height / photo.width : photo.width / photo.height;
  }
  return 1.5;
}

/**
 * How good a photo is likely to be as the one big picture on a page: favourites (featured) first,
 * then photos with people, a caption, and plenty of pixels. `shape` is the box's width ÷ height:
 * photos close to that shape need less cropping.
 */
export function photoScore(photo, shape = 0) {
  let value = 0;
  if (photo.featured) value += 10;
  if (photo.cover) value += 3;
  const people = photo.people?.length || 0;
  value += Math.min(people, 4) * 1.2;
  if (photo.caption?.trim()) value += 1.5;
  const pixels = (photo.width || 0) * (photo.height || 0);
  if (pixels) value += Math.min(2.5, Math.max(0, Math.log2(pixels / 1e6) + 1)); // 0.5 MP → 0 … 8 MP → 2.5
  if (shape > 0) {
    const ratio = ratioOf(photo);
    const off = Math.max(ratio / shape, shape / ratio);
    value -= Math.min(3, (off - 1) * 2.2);
  }
  return value;
}

/** Newest first (undated last), keeping the given order for ties. */
export function newestFirst(photos) {
  return photos
    .map((photo, index) => ({ photo, index }))
    .sort((a, b) => {
      const da = a.photo.displayDate;
      const db = b.photo.displayDate;
      if (da && db) return db - da || a.index - b.index;
      if (da || db) return da ? -1 : 1;
      return a.index - b.index;
    })
    .map((entry) => entry.photo);
}

/** Oldest first (undated last). */
export function oldestFirst(photos) {
  const sorted = newestFirst(photos);
  const dated = sorted.filter((photo) => photo.displayDate).reverse();
  return [...dated, ...sorted.filter((photo) => !photo.displayDate)];
}

/**
 * Draw an image (anything with width/height that drawImage accepts) into a box.
 * fit 'cover' crops to fill the box; 'contain' shows it whole.
 */
export function drawFitted(ctx, source, sw, sh, x, y, w, h, fit = 'cover') {
  const scale = fit === 'cover' ? Math.max(w / sw, h / sh) : Math.min(w / sw, h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

export function setSpacing(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

/** Shrink a font until the text fits; returns the size used. */
export function fitFont(ctx, text, maxWidth, size, font) {
  let current = size;
  ctx.font = font(current);
  while (current > 4 && ctx.measureText(text).width > maxWidth) {
    current *= 0.93;
    ctx.font = font(current);
  }
  return current;
}

export function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low ? `${text.slice(0, low).trimEnd()}…` : '';
}

/** Letter-spaced capitals, centred (or aligned) on x, shrunk to fit. */
export function drawSmallCaps(ctx, text, x, y, size, color, maxWidth, align = 'center') {
  if (!text) return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  setSpacing(ctx, size * 0.22);
  fitFont(ctx, text.toUpperCase(), maxWidth, size, (s) => sans(s, 600));
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.restore();
}

export const safeFileName = (text, fallback, extension) =>
  `${(text || fallback).replace(/[\\/:*?"<>|]+/g, '_').trim() || fallback}.${extension}`;

/** Click a temporary link to save a blob URL. */
export function saveUrl(url, name) {
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
}

/** Canvas → JPEG bytes. */
export async function canvasJpeg(canvas, quality) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('The image could not be encoded');
  return { blob, bytes: new Uint8Array(await blob.arrayBuffer()) };
}
