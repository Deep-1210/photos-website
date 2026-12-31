export const PLACEHOLDER_IMAGE = `${import.meta.env.BASE_URL}placeholder.svg`;

const DEFAULT_THUMB_SIZE = 640;
const DEFAULT_FULL_SIZE = 2400;

/**
 * Replace the size suffix on a Drive thumbnailLink (e.g. "=s220") with the requested size.
 * Drive's "s" parameter bounds the longest edge and keeps the original aspect ratio.
 */
function resizeThumbnailLink(link, size) {
  if (!link) return null;
  if (/=s\d+(-[a-z0-9-]+)?$/i.test(link)) {
    return link.replace(/=s\d+(-[a-z0-9-]+)?$/i, `=s${size}`);
  }
  return link;
}

/** Ordered list of thumbnail URLs to try for the gallery (each is a fallback for the previous). */
export function getThumbnailSources(photo, size = DEFAULT_THUMB_SIZE) {
  return [
    resizeThumbnailLink(photo.thumbnailLink, size),
    `https://drive.google.com/thumbnail?id=${photo.id}&sz=w${size}`,
    `https://lh3.googleusercontent.com/d/${photo.id}=w${size}`,
  ].filter(Boolean);
}

export function getThumbnailUrl(photo, size = DEFAULT_THUMB_SIZE) {
  return getThumbnailSources(photo, size)[0];
}

/** Ordered list of high-resolution URLs, used only by the viewer and slideshow. */
export function getFullImageSources(photo, size = DEFAULT_FULL_SIZE) {
  return [
    `https://lh3.googleusercontent.com/d/${photo.id}=w${size}`,
    `https://drive.google.com/thumbnail?id=${photo.id}&sz=w${size}`,
    resizeThumbnailLink(photo.thumbnailLink, 1600),
  ].filter(Boolean);
}

export function getFullImageUrl(photo, size = DEFAULT_FULL_SIZE) {
  return getFullImageSources(photo, size)[0];
}

export function getDownloadUrl(photo) {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(photo.id)}`;
}

export function getDriveViewUrl(photo) {
  return photo.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(photo.id)}/view`;
}

/** Warm the browser cache for an image without rendering it. */
export function preloadImage(src) {
  if (!src || typeof Image === 'undefined') return;
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
}

/** EXIF times arrive as "YYYY:MM:DD HH:MM:SS"; turn them into a Date. */
function parseExifTime(value) {
  if (!value) return null;
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match.map(Number);
  const date = new Date(y, mo - 1, d, h, mi, s);
  return Number.isNaN(date.getTime()) || y < 1900 ? null : date;
}

function parseIsoDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Turn "IMG_2024-annual_day.jpg" into "IMG 2024 annual day". */
export function prettifyFileName(name = '') {
  const withoutExtension = name.replace(/\.[a-z0-9]{2,5}$/i, '');
  const cleaned = withoutExtension.replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return cleaned || name;
}

/** Width / height, honouring EXIF rotation. Returns null when dimensions are unknown. */
function computeAspectRatio(metadata) {
  const width = Number(metadata?.width);
  const height = Number(metadata?.height);
  if (!width || !height) return null;
  const rotated = metadata.rotation === 1 || metadata.rotation === 3;
  return rotated ? height / width : width / height;
}

/** Map a raw Drive file resource to the shape used across the UI. */
export function normalizePhoto(file) {
  const createdAt = parseIsoDate(file.createdTime);
  const takenAt = parseExifTime(file.imageMediaMetadata?.time);
  return {
    id: file.id,
    name: file.name,
    title: prettifyFileName(file.name),
    searchText: `${file.name} ${prettifyFileName(file.name)}`.toLowerCase(),
    mimeType: file.mimeType,
    createdAt,
    takenAt,
    displayDate: takenAt || createdAt,
    thumbnailLink: file.thumbnailLink || null,
    webViewLink: file.webViewLink || null,
    width: Number(file.imageMediaMetadata?.width) || null,
    height: Number(file.imageMediaMetadata?.height) || null,
    aspectRatio: computeAspectRatio(file.imageMediaMetadata),
    size: Number(file.size) || null,
    camera: [file.imageMediaMetadata?.cameraMake, file.imageMediaMetadata?.cameraModel]
      .filter(Boolean)
      .join(' ')
      .trim() || null,
  };
}

export function formatBytes(bytes) {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** "image/jpeg" → "JPEG" */
export function formatImageType(mimeType = '') {
  return mimeType.replace(/^image\//, '').replace(/^x-/, '').toUpperCase();
}

const longDateFormatter = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const shortDateFormatter = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const numberFormatter = new Intl.NumberFormat();

export function formatDate(date, { short = false } = {}) {
  if (!date) return '';
  return (short ? shortDateFormatter : longDateFormatter).format(date);
}

export function formatCount(value) {
  return numberFormatter.format(value || 0);
}
