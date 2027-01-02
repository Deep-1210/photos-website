import { personKey } from './peopleHelpers.js';
import { dateFromSetting, parseDescription } from './descriptionHelpers.js';
import { translate } from '../i18n/core.js';
import { dateFormatter } from '../i18n/format.js';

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

/** The original file's bytes through the Drive API (CORS-enabled; used for zip downloads and music). */
export function getMediaUrl(item, apiKey) {
  return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;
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

/**
 * Map a raw Drive file resource (image or video) to the shape used across the UI.
 * `album` is the top-level subfolder the file lives in ({ id, name }), or null for the main folder.
 */
function parseLocation(location) {
  const latitude = Number(location?.latitude);
  const longitude = Number(location?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (latitude === 0 && longitude === 0) return null; // a common "no GPS" placeholder
  return { lat: latitude, lng: longitude };
}

function buildSearchText({ name, title, albumName, people, caption }) {
  return `${name} ${title} ${albumName || ''} ${people.join(' ')} ${caption || ''}`.toLowerCase();
}

export function normalizeMedia(file, album = null) {
  const isVideo = file.mimeType?.startsWith('video/') || false;
  const isAudio = file.mimeType?.startsWith('audio/') || false;
  const metadata = isVideo ? file.videoMediaMetadata : file.imageMediaMetadata;
  const createdAt = parseIsoDate(file.createdTime);
  const takenAt = isVideo ? null : parseExifTime(file.imageMediaMetadata?.time);
  const title = prettifyFileName(file.name);
  const { caption, people, hidden, rotate, featured, cover, date } = parseDescription(file.description);
  const baseAspectRatio = computeAspectRatio(metadata);
  return {
    id: file.id,
    name: file.name,
    title,
    searchText: buildSearchText({ name: file.name, title, albumName: album?.name, people, caption }),
    caption,
    hidden,
    people,
    peopleKeys: people.map(personKey),
    rotate: isVideo ? 0 : rotate,
    featured,
    cover,
    dateSetting: date, // "YYYY-MM-DD[ HH:MM]" set by an editor, or ''
    mimeType: file.mimeType,
    isVideo,
    isAudio,
    location: isVideo || isAudio ? null : parseLocation(file.imageMediaMetadata?.location),
    duration: isVideo ? Number(file.videoMediaMetadata?.durationMillis) || null : null,
    albumId: album?.id || null,
    albumName: album?.name || null,
    createdAt,
    takenAt,
    displayDate: dateFromSetting(date) || takenAt || createdAt,
    thumbnailLink: file.thumbnailLink || null,
    webViewLink: file.webViewLink || null,
    width: Number(metadata?.width) || null,
    height: Number(metadata?.height) || null,
    baseAspectRatio, // as stored, before any rotation set on the website
    aspectRatio: rotatedRatio(baseAspectRatio, isVideo ? 0 : rotate),
    size: Number(file.size) || null,
    camera: isVideo
      ? null
      : [file.imageMediaMetadata?.cameraMake, file.imageMediaMetadata?.cameraModel].filter(Boolean).join(' ').trim() || null,
  };
}

function rotatedRatio(ratio, rotate) {
  return ratio && (rotate === 90 || rotate === 270) ? 1 / ratio : ratio;
}

/** Width and height as shown on the website (swapped for photos turned a quarter). */
export function displaySize(photo) {
  const turned = photo.rotate === 90 || photo.rotate === 270;
  return turned ? { width: photo.height, height: photo.width } : { width: photo.width, height: photo.height };
}

/** A copy of a photo with new description details, keeping search text and shape in step. */
export function withMeta(photo, { caption, people, hidden, rotate = 0, featured = false, cover = false, date = '' }) {
  const angle = photo.isVideo ? 0 : rotate;
  return {
    ...photo,
    dateSetting: date,
    displayDate: dateFromSetting(date) || photo.takenAt || photo.createdAt,
    caption,
    hidden,
    rotate: angle,
    featured,
    cover,
    aspectRatio: rotatedRatio(photo.baseAspectRatio ?? photo.aspectRatio, angle),
    people,
    peopleKeys: people.map(personKey),
    searchText: buildSearchText({ ...photo, people, caption }),
  };
}

/** 83000 ms → "1:23" */
export function formatDuration(ms) {
  if (!ms) return '';
  const totalSeconds = Math.round(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

/** Grouping keys for browsing by date. */
export function getYearKey(photo) {
  return photo.displayDate ? String(photo.displayDate.getFullYear()) : 'undated';
}

export function getMonthKey(photo) {
  const date = photo.displayDate;
  return date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` : 'undated';
}

export function getMonthLabel(photo) {
  // Follows the site language (hi-IN / gu-IN); English keeps the browser's locale.
  return photo.displayDate ? dateFormatter({ month: 'long', year: 'numeric' }).format(photo.displayDate) : translate('Undated');
}

/** "12 photos", "1 video", "12 photos · 3 videos" */
export function formatMediaCount(photoCount, videoCount = 0) {
  const parts = [];
  if (photoCount || !videoCount) parts.push(`${numberFormatterShared.format(photoCount)} ${photoCount === 1 ? 'photo' : 'photos'}`);
  if (videoCount) parts.push(`${numberFormatterShared.format(videoCount)} ${videoCount === 1 ? 'video' : 'videos'}`);
  return parts.join(' · ');
}

const numberFormatterShared = new Intl.NumberFormat();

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

/** "image/jpeg" → "JPEG", "video/mp4" → "MP4" */
export function formatImageType(mimeType = '') {
  return mimeType.replace(/^(image|video)\//, '').replace(/^x-/, '').toUpperCase();
}

/** Drive's embeddable player for a video file. */
export function getVideoEmbedUrl(photo) {
  return `https://drive.google.com/file/d/${encodeURIComponent(photo.id)}/preview`;
}

const LONG_DATE = { day: 'numeric', month: 'long', year: 'numeric' };
const SHORT_DATE = { day: 'numeric', month: 'short', year: 'numeric' };
const numberFormatter = new Intl.NumberFormat();

export function formatDate(date, { short = false } = {}) {
  if (!date) return '';
  // Follows the site language (hi-IN / gu-IN); English keeps the browser's locale.
  return dateFormatter(short ? SHORT_DATE : LONG_DATE).format(date);
}

export function formatCount(value) {
  return numberFormatter.format(value || 0);
}
