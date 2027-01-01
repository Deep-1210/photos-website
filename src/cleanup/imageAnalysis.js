/**
 * Looks at small copies of photos, on this device, to find near-duplicates and blurry shots.
 * - "Difference hash": a 64-bit fingerprint of the picture's layout; near-identical shots differ by a few bits.
 * - Sharpness: how strongly the brightness changes between neighbouring pixels (variance of the Laplacian).
 */
import { getMediaUrl } from '../utils/imageHelpers.js';

const SIZE = 256;
const SMALL_ORIGINAL = 4 * 1024 * 1024;
const results = new Map(); // photo id → analysis, kept for the session

async function fetchSmall(photo, apiKey, signal) {
  const attempt = async (url, options) => {
    const response = await fetch(url, { ...options, signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.blob();
  };
  try {
    return await attempt(`https://lh3.googleusercontent.com/d/${encodeURIComponent(photo.id)}=w${SIZE}-h${SIZE}`, { mode: 'cors', referrerPolicy: 'no-referrer' });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    if (photo.size && photo.size <= SMALL_ORIGINAL) return attempt(getMediaUrl(photo, apiKey), { mode: 'cors' });
    throw error;
  }
}

function grayscale(ctx, width, height) {
  const { data } = ctx.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) gray[i] = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
  return gray;
}

function differenceHash(bitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, 9, 8);
  const gray = grayscale(ctx, 9, 8);
  let high = 0;
  let low = 0;
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const bit = gray[y * 9 + x] > gray[y * 9 + x + 1] ? 1 : 0;
      const index = y * 8 + x;
      if (index < 32) high = (high << 1) | bit;
      else low = (low << 1) | bit;
    }
  }
  return [high >>> 0, low >>> 0];
}

function sharpness(bitmap) {
  const scale = Math.min(1, SIZE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(3, Math.round(bitmap.width * scale));
  const height = Math.max(3, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, width, height);
  const gray = grayscale(ctx, width, height);
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const value = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width];
      sum += value;
      sumSquares += value * value;
      count += 1;
    }
  }
  const mean = sum / count;
  return sumSquares / count - mean * mean;
}

/** { hash: [hi, lo], sharpness, ratio } or null if the photo couldn't be read. */
export async function analysePhoto(photo, apiKey, signal) {
  if (results.has(photo.id)) return results.get(photo.id);
  let bitmap;
  try {
    bitmap = await createImageBitmap(await fetchSmall(photo, apiKey, signal));
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    return null;
  }
  const result = { hash: differenceHash(bitmap), sharpness: sharpness(bitmap), ratio: bitmap.width / bitmap.height };
  bitmap.close?.();
  results.set(photo.id, result);
  return result;
}

function bitCount(value) {
  let v = value - ((value >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

const hamming = (a, b) => bitCount(a[0] ^ b[0]) + bitCount(a[1] ^ b[1]);

export const DUPLICATE_BITS = 6; // of 64

/** Groups of near-identical photos: [[{ photo, analysis }, ...], ...], biggest first. */
export function findDuplicateGroups(items) {
  const parent = items.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i].analysis;
      const b = items[j].analysis;
      if (Math.abs(a.ratio - b.ratio) / Math.max(a.ratio, b.ratio) > 0.08) continue;
      if (hamming(a.hash, b.hash) <= DUPLICATE_BITS) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  items.forEach((item, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(item);
  });
  return [...groups.values()].filter((group) => group.length > 1).sort((a, b) => b.length - a.length);
}

/** Which photo of a group to keep: favourites and featured first, then people, captions, sharpness and size. */
export function keepRank(item, favoriteIds) {
  const { photo, analysis } = item;
  return (
    (favoriteIds?.has(photo.id) ? 1000 : 0) +
    (photo.featured ? 500 : 0) +
    (photo.cover ? 400 : 0) +
    (photo.people?.length || 0) * 20 +
    (photo.caption ? 10 : 0) +
    Math.log1p(analysis.sharpness) * 6 +
    ((photo.width || 0) * (photo.height || 0)) / 4e6
  );
}

export const BLUR_LEVELS = [
  { key: 'fewer', label: 'Only very blurry', threshold: 40 },
  { key: 'normal', label: 'Blurry', threshold: 85 },
  { key: 'more', label: 'Slightly soft too', threshold: 150 },
];
