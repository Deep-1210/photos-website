/**
 * Translated versions of a few English-only helpers that live in files outside the i18n work
 * (imageHelpers' formatMediaCount, albumHelpers' formatDateRange, memoriesHelpers' yearsAgoLabel).
 * Same signatures and the same English output; they follow the current language.
 */
import { getLanguage, getLocale, translatePlural } from './core.js';

const cache = new Map();
/** A cached Intl.DateTimeFormat for the current language (undefined locale in English, as before). */
export function dateFormatter(options, lang = getLanguage()) {
  const key = `${lang}|${JSON.stringify(options)}`;
  if (!cache.has(key)) cache.set(key, new Intl.DateTimeFormat(getLocale(lang), options));
  return cache.get(key);
}

/** "12 photos", "1 video", "12 photos · 3 videos" */
export function formatMediaCount(photoCount, videoCount = 0) {
  const parts = [];
  if (photoCount || !videoCount) parts.push(translatePlural(photoCount, '1 photo', '{count} photos'));
  if (videoCount) parts.push(translatePlural(videoCount, '1 video', '{count} videos'));
  return parts.join(' · ');
}

/** "Mar 2024", "Mar – Apr 2024", "Dec 2023 – Jan 2024" */
export function formatDateRange(start, end) {
  if (!start || !end) return '';
  const monthYear = dateFormatter({ month: 'short', year: 'numeric' });
  const monthOnly = dateFormatter({ month: 'short' });
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  if (sameMonth) return monthYear.format(start);
  if (start.getFullYear() === end.getFullYear()) return `${monthOnly.format(start)} – ${monthYear.format(end)}`;
  return `${monthYear.format(start)} – ${monthYear.format(end)}`;
}

/** "1 year ago", "3 years ago" */
export function yearsAgoLabel(years) {
  return translatePlural(years, '1 year ago', '{count} years ago');
}

/** "10:30 am" in the current language. */
export function formatTime(date) {
  return date ? dateFormatter({ hour: 'numeric', minute: '2-digit' }).format(date) : '';
}
