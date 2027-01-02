import { LABEL_LINE, normalizeNames, parsePeople } from './peopleHelpers.js';

/**
 * A Drive file's description holds everything the site knows about a photo besides Drive's own data:
 *
 *   Lights at the gate on the first evening     ← caption (any other text)
 *   People: Ravi, Anita Shah                      ← who is in it
 *   Hidden: yes                                   ← kept off the website
 *   Rotate: 90                                    ← turned clockwise on the website
 *   Featured: yes                                 ← shown first on the home page
 *   Album cover: yes                              ← its album's cover photo
 *   Date: 2024-06-12 18:30                        ← the date to show, when the camera's is wrong or missing
 *
 * Editors can change any of it from the website or by hand in Drive.
 */
const HIDDEN_LINE = /^\s*hidden\s*[:\-–]\s*(.*)$/i;
// Setting lines only count with a setting-like value, so a caption such as "Cover: our best night" stays a caption.
const ROTATE_LINE = /^\s*rotat(?:e|ion)\s*[:\-–]\s*(-?\d{1,3})\s*°?\s*$/i;
const FEATURED_LINE = /^\s*featured\s*[:\-–]\s*(yes|y|true|1|on|no|n|false|0|off)\s*$/i;
const COVER_LINE = /^\s*(?:album\s+)?cover\s*[:\-–]\s*(yes|y|true|1|on|no|n|false|0|off)\s*$/i;
const DATE_LINE = /^\s*date\s*[:\-–]\s*(\d{4}-\d{1,2}-\d{1,2}(?:[ T]\d{1,2}:\d{2})?)\s*$/i;
const TRUTHY = /^(yes|y|true|1|on)$/i;

/** "2024-6-3 9:05" → "2024-06-03 09:05" (or "" when it isn't a real date). Time is optional. */
export function normalizeDateSetting(value) {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(String(value || '').trim());
  if (!match) return '';
  const [, y, m, d, hh, mm] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d), Number(hh || 0), Number(mm || 0));
  if (date.getMonth() !== Number(m) - 1 || date.getDate() !== Number(d) || Number(hh || 0) > 23) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${y}-${pad(m)}-${pad(d)}${hh !== undefined ? ` ${pad(hh)}:${mm}` : ''}`;
}

/** The Date a date setting stands for, in local time (noon when no time is given, so time zones can't move the day). */
export function dateFromSetting(value) {
  const text = normalizeDateSetting(value);
  if (!text) return null;
  const [day, time] = text.split(' ');
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = time ? time.split(':').map(Number) : [12, 0];
  return new Date(y, m - 1, d, hh, mm);
}

/** Any angle → 0, 90, 180 or 270. */
export function normalizeRotation(value) {
  const degrees = Math.round((Number.parseFloat(value) || 0) / 90) * 90;
  return ((degrees % 360) + 360) % 360;
}
export const MAX_CAPTION_LENGTH = 500;

/** @returns {{ caption: string, people: string[], hidden: boolean, rotate: number, featured: boolean, cover: boolean, date: string }} */
export function parseDescription(description) {
  const captionLines = [];
  let hidden = false;
  let rotate = 0;
  let featured = false;
  let cover = false;
  let date = '';
  for (const line of String(description || '').split(/\r?\n/)) {
    let match;
    if ((match = HIDDEN_LINE.exec(line))) hidden = hidden || TRUTHY.test(match[1].trim());
    else if ((match = ROTATE_LINE.exec(line))) rotate = normalizeRotation(match[1]);
    else if ((match = FEATURED_LINE.exec(line))) featured = featured || TRUTHY.test(match[1].trim());
    else if ((match = COVER_LINE.exec(line))) cover = cover || TRUTHY.test(match[1].trim());
    else if ((match = DATE_LINE.exec(line)) && normalizeDateSetting(match[1])) date = normalizeDateSetting(match[1]);
    else if (!LABEL_LINE.test(line)) captionLines.push(line);
  }
  return { caption: cleanCaption(captionLines.join('\n')), people: parsePeople(description), hidden, rotate, featured, cover, date };
}

/** Fill in defaults and tidy every field, so two metas can be compared. */
export function normalizeMeta(meta) {
  return {
    caption: cleanCaption(meta.caption),
    people: normalizeNames(meta.people || []),
    hidden: Boolean(meta.hidden),
    rotate: normalizeRotation(meta.rotate),
    featured: Boolean(meta.featured),
    cover: Boolean(meta.cover),
    date: normalizeDateSetting(meta.date),
  };
}

/** Trim, drop blank lines at either end and squeeze runs of blank lines. */
export function cleanCaption(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_CAPTION_LENGTH);
}

/** Inverse of parseDescription: caption first, then one line per setting. */
export function composeDescription({ caption = '', people = [], hidden = false, rotate = 0, featured = false, cover = false, date = '' }) {
  const lines = [];
  const text = cleanCaption(caption);
  if (text) lines.push(text);
  const names = normalizeNames(people);
  if (names.length) lines.push(`People: ${names.join(', ')}`);
  if (hidden) lines.push('Hidden: yes');
  const angle = normalizeRotation(rotate);
  if (angle) lines.push(`Rotate: ${angle}`);
  if (featured) lines.push('Featured: yes');
  if (cover) lines.push('Album cover: yes');
  const when = normalizeDateSetting(date);
  if (when) lines.push(`Date: ${when}`);
  return lines.join('\n');
}

export function sameMeta(a, b) {
  return (
    a.caption === b.caption &&
    a.hidden === b.hidden &&
    (a.rotate || 0) === (b.rotate || 0) &&
    Boolean(a.featured) === Boolean(b.featured) &&
    Boolean(a.cover) === Boolean(b.cover) &&
    (a.date || '') === (b.date || '') &&
    a.people.length === b.people.length && a.people.every((name, i) => name === b.people[i])
  );
}
