/**
 * Search photos by what is in them ("beach", "cake", "dog in the snow"), with no tags needed.
 *
 * Uses CLIP, an open model that places images and text in the same space: a photo and a phrase
 * that describes it end up close together. Everything runs in the visitor's browser: the library
 * is loaded from a CDN (so it adds nothing to the site's own download), the model (~150 MB) is
 * downloaded once and kept in the browser's cache, and each photo's "fingerprint" is kept in
 * IndexedDB, so only new photos are looked at on later visits. No photo leaves the device.
 */
import { getMediaUrl } from '../utils/imageHelpers.js';

const LIBRARY_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3';
const MODEL = 'Xenova/clip-vit-base-patch32';
const IMAGE_SIZE = 320; // CLIP looks at 224 px; a little extra keeps the centre crop sharp
const ORIGINAL_LIMIT = 6 * 1024 * 1024; // fall back to the original file only when it's small

// Cosine similarity between a photo and "a photo of …": real matches are usually 0.26–0.33,
// unrelated photos 0.15–0.22. Keep clear matches, and near-best ones when the best is modest.
const MIN_SCORE = 0.235;
const NEAR_BEST = 0.04;

let enginePromise = null;

/** Load the library and model once. onProgress(0…1) reports the model download. */
export function loadSmartSearch(onProgress) {
  if (!enginePromise) {
    enginePromise = (async () => {
      const lib = await import(/* @vite-ignore */ LIBRARY_URL);
      lib.env.allowLocalModels = false;
      const files = new Map(); // file → { loaded, total }
      const progress_callback = (event) => {
        if (event.status !== 'progress' || !event.total) return;
        files.set(event.file, { loaded: event.loaded, total: event.total });
        let loaded = 0;
        let total = 0;
        files.forEach((file) => {
          loaded += file.loaded;
          total += file.total;
        });
        onProgress?.(total ? loaded / total : 0);
      };
      const [tokenizer, processor, vision, text] = await Promise.all([
        lib.AutoTokenizer.from_pretrained(MODEL),
        lib.AutoProcessor.from_pretrained(MODEL),
        lib.CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', progress_callback }),
        lib.CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', progress_callback }),
      ]);
      return { lib, tokenizer, processor, vision, text };
    })().catch((error) => {
      enginePromise = null; // allow another try
      throw error;
    });
  }
  return enginePromise;
}

function normalize(values) {
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) sum += values[i] * values[i];
  const length = Math.sqrt(sum) || 1;
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i += 1) out[i] = values[i] / length;
  return out;
}

async function fetchImage(photo, apiKey) {
  const attempt = async (url, options) => {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.blob();
  };
  try {
    return await attempt(`https://lh3.googleusercontent.com/d/${encodeURIComponent(photo.id)}=w${IMAGE_SIZE}-h${IMAGE_SIZE}`, { mode: 'cors', referrerPolicy: 'no-referrer' });
  } catch {
    if (photo.size && photo.size > ORIGINAL_LIMIT) throw new Error('Photo too large to analyse');
    return attempt(getMediaUrl(photo, apiKey), { mode: 'cors' });
  }
}

/** The photo as pixels, turned the way the site shows it. */
async function photoPixels(photo, apiKey) {
  const bitmap = await createImageBitmap(await fetchImage(photo, apiKey));
  const scale = Math.min(1, IMAGE_SIZE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const rotate = photo.rotate || 0;
  const quarter = rotate === 90 || rotate === 270;
  const canvas = new OffscreenCanvas(quarter ? h : w, quarter ? w : h);
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  bitmap.close?.();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** A photo's fingerprint (unit vector), or null if it couldn't be read. */
export async function embedPhoto(engine, photo, apiKey) {
  try {
    const pixels = await photoPixels(photo, apiKey);
    const image = new engine.lib.RawImage(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height, 4).rgb();
    const inputs = await engine.processor(image);
    const { image_embeds: embeds } = await engine.vision(inputs);
    return normalize(embeds.data);
  } catch {
    return null;
  }
}

/** A search phrase's fingerprint. */
export async function embedQuery(engine, query) {
  const inputs = engine.tokenizer([`a photo of ${query.trim()}`], { padding: true, truncation: true });
  const { text_embeds: embeds } = await engine.text(inputs);
  return normalize(embeds.data);
}

/** Photo id → score for the photos that match, best first. */
export function rankPhotos(queryVector, index) {
  const scored = [];
  index.forEach((vector, id) => {
    if (!vector) return;
    let dot = 0;
    for (let i = 0; i < vector.length; i += 1) dot += vector[i] * queryVector[i];
    scored.push([id, dot]);
  });
  if (!scored.length) return new Map();
  scored.sort((a, b) => b[1] - a[1]);
  const cutoff = Math.max(MIN_SCORE, scored[0][1] - NEAR_BEST);
  return new Map(scored.filter(([, score]) => score >= cutoff).slice(0, 300));
}

// ---- Fingerprint cache (IndexedDB) ------------------------------------------------------------
const DB_NAME = 'memories-smart-search';
const STORE = 'embeddings';
let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(() => null);
  }
  return dbPromise;
}

export const indexKey = (photo) => `${photo.id}:${photo.rotate || 0}`;

/** Every saved fingerprint, as a Map of index key → Float32Array (null = couldn't be read). */
export async function readAllEmbeddings() {
  const db = await openDb();
  const result = new Map();
  if (!db) return result;
  await new Promise((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return resolve();
      result.set(cursor.key, cursor.value);
      cursor.continue();
    };
    request.onerror = () => resolve();
  });
  return result;
}

export async function saveEmbedding(photo, vector) {
  const db = await openDb();
  if (!db) return;
  await new Promise((resolve) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put(vector, indexKey(photo));
    transaction.oncomplete = resolve;
    transaction.onerror = resolve;
  });
}
