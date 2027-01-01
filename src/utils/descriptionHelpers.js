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
 *
 * Editors can change any of it from the website or by hand in Drive.
 */
const HIDDEN_LINE = /^\s*hidden\s*[:\-–]\s*(.*)$/i;
// Setting lines only count with a setting-like value, so a caption such as "Cover: our best night" stays a caption.
const ROTATE_LINE = /^\s*rotat(?:e|ion)\s*[:\-–]\s*(-?\d{1,3})\s*°?\s*$/i;
const FEATURED_LINE = /^\s*featured\s*[:\-–]\s*(yes|y|true|1|on|no|n|false|0|off)\s*$/i;
const COVER_LINE = /^\s*(?:album\s+)?cover\s*[:\-–]\s*(yes|y|true|1|on|no|n|false|0|off)\s*$/i;
const TRUTHY = /^(yes|y|true|1|on)$/i;

/** Any angle → 0, 90, 180 or 270. */
export function normalizeRotation(value) {
  const degrees = Math.round((Number.parseFloat(value) || 0) / 90) * 90;
  return ((degrees % 360) + 360) % 360;
}
export const MAX_CAPTION_LENGTH = 500;

/** @returns {{ caption: string, people: string[], hidden: boolean, rotate: number, featured: boolean, cover: boolean }} */
export function parseDescription(description) {
  const captionLines = [];
  let hidden = false;
  let rotate = 0;
  let featured = false;
  let cover = false;
  for (const line of String(description || '').split(/\r?\n/)) {
    let match;
    if ((match = HIDDEN_LINE.exec(line))) hidden = hidden || TRUTHY.test(match[1].trim());
    else if ((match = ROTATE_LINE.exec(line))) rotate = normalizeRotation(match[1]);
    else if ((match = FEATURED_LINE.exec(line))) featured = featured || TRUTHY.test(match[1].trim());
    else if ((match = COVER_LINE.exec(line))) cover = cover || TRUTHY.test(match[1].trim());
    else if (!LABEL_LINE.test(line)) captionLines.push(line);
  }
  return { caption: cleanCaption(captionLines.join('\n')), people: parsePeople(description), hidden, rotate, featured, cover };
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
export function composeDescription({ caption = '', people = [], hidden = false, rotate = 0, featured = false, cover = false }) {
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
  return lines.join('\n');
}

export function sameMeta(a, b) {
  return (
    a.caption === b.caption &&
    a.hidden === b.hidden &&
    (a.rotate || 0) === (b.rotate || 0) &&
    Boolean(a.featured) === Boolean(b.featured) &&
    Boolean(a.cover) === Boolean(b.cover) &&
    a.people.length === b.people.length && a.people.every((name, i) => name === b.people[i])
  );
}
