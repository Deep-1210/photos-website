/**
 * On-device face finding and recognition (face-api, running on TensorFlow.js in the browser).
 * Photos are downloaded at a modest size, faces are found, and each face becomes a list of 128
 * numbers ("descriptor"); faces of the same person have descriptors close together.
 */
import { getMediaUrl } from '../utils/imageHelpers.js';
import { readFaces, saveFaces } from './faceCache.js';

const SCAN_SIZE = 1024; // long edge the photo is scanned at
const MIN_FACE = 28; // px at scan size; smaller faces are too blurry to recognise
const CROP = 112;
const SMALL_ORIGINAL = 6 * 1024 * 1024;

let enginePromise = null;

/** Load the library and the three models (about 12 MB, cached by the browser after the first time). */
export function loadFaceEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const faceapi = await import('@vladmandic/face-api');
      await faceapi.tf.ready();
      const base = `${import.meta.env.BASE_URL}models/face`;
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(base),
        faceapi.nets.faceLandmark68Net.loadFromUri(base),
        faceapi.nets.faceRecognitionNet.loadFromUri(base),
      ]);
      return faceapi;
    })();
    enginePromise.catch(() => {
      enginePromise = null;
    });
  }
  return enginePromise;
}

async function fetchPhoto(photo, apiKey, signal) {
  const attempt = async (url, options) => {
    const response = await fetch(url, { ...options, signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.blob();
  };
  try {
    return await attempt(`https://lh3.googleusercontent.com/d/${encodeURIComponent(photo.id)}=w${SCAN_SIZE}-h${SCAN_SIZE}`, { mode: 'cors', referrerPolicy: 'no-referrer' });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    // The original file works too, if it isn't huge.
    if (photo.size && photo.size <= SMALL_ORIGINAL) return attempt(getMediaUrl(photo, apiKey), { mode: 'cors' });
    throw error;
  }
}

/** The photo drawn on a canvas at scan size, turned like it is on the site. */
async function photoCanvas(photo, apiKey, signal) {
  const bitmap = await createImageBitmap(await fetchPhoto(photo, apiKey, signal));
  const scale = Math.min(1, SCAN_SIZE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const rotate = photo.rotate || 0;
  const quarter = rotate === 90 || rotate === 270;
  const canvas = document.createElement('canvas');
  canvas.width = quarter ? h : w;
  canvas.height = quarter ? w : h;
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  bitmap.close?.();
  return canvas;
}

function cropFace(canvas, box) {
  const pad = Math.max(box.width, box.height) * 0.45;
  const size = Math.max(box.width, box.height) + pad * 2;
  const x = box.x + box.width / 2 - size / 2;
  const y = box.y + box.height / 2 - size / 2;
  const crop = document.createElement('canvas');
  crop.width = CROP;
  crop.height = CROP;
  crop.getContext('2d').drawImage(canvas, x, y, size, size, 0, 0, CROP, CROP);
  return crop.toDataURL('image/jpeg', 0.82);
}

/**
 * Faces in a photo: [{ descriptor: number[], crop: dataURL, box: {x,y,width,height} (0–1) }].
 * Uses the saved result when the photo was scanned before. Returns null if the photo couldn't be read.
 */
export async function facesInPhoto(faceapi, photo, apiKey, signal) {
  const saved = await readFaces(photo);
  if (saved) return saved;
  let canvas;
  try {
    canvas = await photoCanvas(photo, apiKey, signal);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    return null;
  }
  const results = await faceapi
    .detectAllFaces(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.6, maxResults: 30 }))
    .withFaceLandmarks()
    .withFaceDescriptors();
  const faces = results
    .filter((result) => result.detection.box.width >= MIN_FACE && result.detection.box.height >= MIN_FACE)
    .map((result) => {
      const { box } = result.detection;
      return {
        descriptor: Array.from(result.descriptor, (value) => Math.round(value * 1e5) / 1e5),
        crop: cropFace(canvas, box),
        box: { x: box.x / canvas.width, y: box.y / canvas.height, width: box.width / canvas.width, height: box.height / canvas.height },
      };
    });
  await saveFaces(photo, faces);
  return faces;
}

export function distance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export const MATCH_DISTANCE = 0.5; // below this, probably the same person
export const STRONG_DISTANCE = 0.42;
