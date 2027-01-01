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
        // (never the original of a video: that could be hundreds of megabytes)
        .catch(() => (photo.isVideo ? null : attempt(getMediaUrl(photo, this.apiKey), { mode: 'cors' })))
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
    const rotate = photo.rotate || 0;
    const stale = this.ready.get(photo.id);
    if (stale && stale.rotate !== rotate) {
      // Turned on the website since it was decoded.
      closeImages(stale);
      this.ready.delete(photo.id);
      this.decoded.delete(photo.id);
    }
    if (!this.decoded.has(photo.id)) {
      const look = this.look;
      const still = () =>
        this.fetchBlob(photo)
        .then((blob) => (blob ? createImageBitmap(blob) : null))
        .then((bitmap) => (bitmap ? gradeImage(bitmap, look, rotate) : null))
        .catch(() => null);
      // A video becomes a clip; if the browser can't play it, its poster frame is used as a still.
      const loaded = photo.isVideo ? this.loadVideo(photo).then((video) => (video ? makeClip(video, look) : still())) : still();
      const promise = loaded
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

  /** A <video> for a clip, loaded far enough to draw its first frame (or null if it can't be played). */
  loadVideo(photo) {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      let timer = 0;
      const finish = (ok) => {
        clearTimeout(timer);
        video.onloadeddata = null;
        video.onerror = null;
        if (!ok) video.removeAttribute('src');
        resolve(ok ? video : null);
      };
      video.crossOrigin = 'anonymous';
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.onloadeddata = () => finish(Boolean(video.videoWidth));
      video.onerror = () => finish(false);
      timer = setTimeout(() => finish(false), 25000);
      video.src = getMediaUrl(photo, this.apiKey);
    });
  }

  /** Show the clip's frame at `time` exactly (for export): seek, wait, copy the frame. */
  async seekClip(id, time) {
    const clip = this.ready.get(id);
    if (!clip?.video) return;
    const { video } = clip;
    if (!video.paused) video.pause();
    if (Math.abs(video.currentTime - time) > 0.004) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 4000);
        video.addEventListener('seeked', () => {
          clearTimeout(timer);
          resolve();
        }, { once: true });
        video.currentTime = time;
      });
    }
    clip.capture();
  }

  /** Keep clips roughly in time while the preview plays (or paused at the right frame). */
  syncClips(active, playing) {
    const activeIds = new Set(active.map((item) => item.id));
    this.ready.forEach((clip, id) => {
      if (clip?.video && !activeIds.has(id) && !clip.video.paused) clip.video.pause();
    });
    for (const { id, time } of active) {
      const clip = this.ready.get(id);
      if (!clip?.video) continue;
      const { video } = clip;
      const drift = Math.abs(video.currentTime - time);
      if (playing) {
        if (video.paused) {
          video.currentTime = time;
          video.play().catch(() => {});
        } else if (drift > 0.3) video.currentTime = time;
      } else if (!video.paused) video.pause();
      clip.capture();
    }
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
  if (value.video) {
    value.video.pause();
    value.video.removeAttribute('src');
    value.video.load();
  }
  value.main?.close?.();
}

/** Resize, turn, apply the colour look, and make the soft and backdrop versions. */
export function gradeImage(bitmap, look, rotate = 0) {
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const drawWidth = Math.max(1, Math.round(bitmap.width * scale));
  const drawHeight = Math.max(1, Math.round(bitmap.height * scale));
  const quarter = rotate === 90 || rotate === 270;
  const width = quarter ? drawHeight : drawWidth;
  const height = quarter ? drawWidth : drawHeight;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  if (look?.filter && supportsCanvasFilter()) ctx.filter = look.filter;
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(bitmap, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();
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
  return { main, soft, backdrop, width, height, rotate };
}

const CLIP_EDGE = 1280;

/** Canvases the renderer draws like a photo; capture() copies the video's current frame into them, graded. */
function makeClip(video, look) {
  const scale = Math.min(1, CLIP_EDGE / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.max(2, Math.round(video.videoWidth * scale));
  const height = Math.max(2, Math.round(video.videoHeight * scale));
  const main = makeCanvas(width, height);
  const soft = makeCanvas(Math.max(1, Math.round(width / 10)), Math.max(1, Math.round(height / 10)));
  const backdrop = makeCanvas(Math.max(1, Math.round(width / 40)), Math.max(1, Math.round(height / 40)));
  const ctx = main.getContext('2d');
  const softCtx = soft.getContext('2d');
  const backdropCtx = backdrop.getContext('2d');
  const filters = supportsCanvasFilter();
  const clip = {
    main,
    soft,
    backdrop,
    width,
    height,
    rotate: 0,
    video,
    capture() {
      if (video.readyState < 2) return;
      if (look?.filter && filters) ctx.filter = look.filter;
      ctx.drawImage(video, 0, 0, width, height);
      ctx.filter = 'none';
      if (look?.tint) {
        ctx.globalCompositeOperation = look.tint[1];
        ctx.fillStyle = look.tint[0];
        ctx.fillRect(0, 0, width, height);
      }
      if (look?.lift) {
        ctx.globalCompositeOperation = 'lighten';
        ctx.fillStyle = look.lift;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.globalCompositeOperation = 'source-over';
      softCtx.drawImage(main, 0, 0, soft.width, soft.height);
      if (filters) backdropCtx.filter = 'blur(1.5px) brightness(0.8) saturate(1.2)';
      backdropCtx.drawImage(soft, -2, -2, backdrop.width + 4, backdrop.height + 4);
    },
  };
  clip.capture();
  return clip;
}
