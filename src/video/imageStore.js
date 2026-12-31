import { getMediaUrl } from '../utils/imageHelpers.js';

const FETCH_SIZE = 2400;
const MAX_EDGE = 2200; // enough for 1080p frames with room to zoom and pan
const KEEP_DECODED = 8; // photos kept ready in memory at once
const FETCH_CONCURRENCY = 4;

const makeCanvas = (width, height) =>
  typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });

let filterSupport = null;
/** Canvas filters (used for colour looks) aren't available in every browser. */
export function supportsCanvasFilter() {
  if (filterSupport === null) {
    try {
      const ctx = makeCanvas(1, 1).getContext('2d');
      ctx.filter = 'blur(1px)';
      filterSupport = ctx.filter === 'blur(1px)';
    } catch {
      filterSupport = false;
    }
  }
  return filterSupport;
}

/**
 * Downloads photos (as image files, kept compressed), and decodes + colour-grades them on demand.
 * Each decoded photo has three versions: `main` (sharp), `soft` (slightly blurred, for dissolves)
 * and `backdrop` (very blurred, to fill the frame behind photos that don't match its shape).
 */
export class ImageStore {
  constructor({ apiKey, look }) {
    this.apiKey = apiKey;
    this.look = look;
    this.blobs = new Map(); // id → Promise<Blob|null>
    this.decoded = new Map(); // id → Promise<{ main, soft, backdrop, width, height } | null>
    this.ready = new Map(); // id → decoded value, for synchronous drawing
    this.order = []; // least recently used first
  }

  setLook(look) {
    if (look === this.look) return;
    this.look = look;
    this.decoded.clear();
    this.ready.forEach((value) => value && closeImages(value));
    this.ready.clear();
    this.order = [];
  }

  /** The photo file: a resized copy from Google's image server, or the original from Drive. */
  fetchBlob(photo) {
    if (!this.blobs.has(photo.id)) {
      const resized = `https://lh3.googleusercontent.com/d/${encodeURIComponent(photo.id)}=w${FETCH_SIZE}-h${FETCH_SIZE}`;
      const attempt = (url, options) =>
        fetch(url, options).then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.blob();
        });
      const promise = attempt(resized, { mode: 'cors', referrerPolicy: 'no-referrer' })
        .catch(() => attempt(getMediaUrl(photo, this.apiKey), { mode: 'cors' }))
        .catch(() => null);
      this.blobs.set(photo.id, promise);
    }
    return this.blobs.get(photo.id);
  }

  /** Download several photos ahead of time, reporting progress. */
  async preload(photos, onProgress, signal) {
    let done = 0;
    let next = 0;
    const worker = async () => {
      while (next < photos.length) {
        if (signal?.aborted) return;
        const photo = photos[next++];
        await this.fetchBlob(photo);
        done += 1;
        onProgress?.(done, photos.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(FETCH_CONCURRENCY, photos.length) }, worker));
  }

  decode(photo) {
    if (!this.decoded.has(photo.id)) {
      const look = this.look;
      const promise = this.fetchBlob(photo)
        .then((blob) => (blob ? createImageBitmap(blob) : null))
        .then((bitmap) => (bitmap ? gradeImage(bitmap, look) : null))
        .catch(() => null)
        .then((value) => {
          if (this.look !== look) {
            value && closeImages(value);
            return null;
          }
          this.ready.set(photo.id, value);
          this.touch(photo.id);
          return value;
        });
      this.decoded.set(photo.id, promise);
    }
    this.touch(photo.id);
    return this.decoded.get(photo.id);
  }

  touch(id) {
    this.order = this.order.filter((item) => item !== id);
    this.order.push(id);
  }

  /** Make sure these photos are decoded; drop the least recently used beyond the memory budget. */
  async ensure(photos) {
    const unique = [...new Map(photos.filter(Boolean).map((photo) => [photo.id, photo])).values()];
    await Promise.all(unique.map((photo) => this.decode(photo)));
    const keep = new Set(unique.map((photo) => photo.id));
    while (this.order.length > Math.max(KEEP_DECODED, keep.size)) {
      const victim = this.order.find((id) => !keep.has(id));
      if (!victim) break;
      this.order = this.order.filter((id) => id !== victim);
      const value = this.ready.get(victim);
      if (value) closeImages(value);
      this.ready.delete(victim);
      this.decoded.delete(victim);
    }
  }

  get(id) {
    return this.ready.get(id) || null;
  }

  dispose() {
    this.ready.forEach((value) => value && closeImages(value));
    this.ready.clear();
    this.decoded.clear();
    this.blobs.clear();
  }
}

function closeImages(value) {
  value.main?.close?.();
}

/** Resize, apply the colour look, and make the soft and backdrop versions. */
function gradeImage(bitmap, look) {
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  if (look?.filter && supportsCanvasFilter()) ctx.filter = look.filter;
  ctx.drawImage(bitmap, 0, 0, width, height);
  ctx.filter = 'none';
  bitmap.close?.();
  if (look?.tint) {
    ctx.globalCompositeOperation = look.tint[1];
    ctx.fillStyle = look.tint[0];
    ctx.fillRect(0, 0, width, height);
  }
  if (look?.lift) {
    // Lifted blacks, like faded film.
    ctx.globalCompositeOperation = 'lighten';
    ctx.fillStyle = look.lift;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.globalCompositeOperation = 'source-over';

  const soft = makeCanvas(Math.max(1, Math.round(width / 10)), Math.max(1, Math.round(height / 10)));
  const softCtx = soft.getContext('2d');
  softCtx.imageSmoothingQuality = 'high';
  softCtx.drawImage(canvas, 0, 0, soft.width, soft.height);

  const backdrop = makeCanvas(Math.max(1, Math.round(width / 40)), Math.max(1, Math.round(height / 40)));
  const backdropCtx = backdrop.getContext('2d');
  backdropCtx.imageSmoothingQuality = 'high';
  if (supportsCanvasFilter()) backdropCtx.filter = 'blur(1.5px) brightness(0.8) saturate(1.2)';
  backdropCtx.drawImage(soft, -2, -2, backdrop.width + 4, backdrop.height + 4);

  const main = canvas.transferToImageBitmap ? canvas.transferToImageBitmap() : canvas;
  return { main, soft, backdrop, width, height };
}
