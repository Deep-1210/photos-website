import { LABEL_LINE, normalizeNames, parsePeople } from './peopleHelpers.js';

/**
 * A Drive file's description holds everything the site knows about a photo besides Drive's own data:
 *
 *   Lights at the gate on the first evening     ← caption (any other text)
 *   People: Ravi, Anita Shah                      ← who is in it
 *   Hidden: yes                                   ← kept off the website
 *
 * Editors can change any of it from the website or by hand in Drive.
 */
const HIDDEN_LINE = /^\s*hidden\s*[:\-–]\s*(.*)$/i;
const TRUTHY = /^(yes|y|true|1|on)$/i;
export const MAX_CAPTION_LENGTH = 500;

/** @returns {{ caption: string, people: string[], hidden: boolean }} */
export function parseDescription(description) {
  const captionLines = [];
  let hidden = false;
  for (const line of String(description || '').split(/\r?\n/)) {
    const hiddenMatch = HIDDEN_LINE.exec(line);
    if (hiddenMatch) hidden = hidden || TRUTHY.test(hiddenMatch[1].trim());
    else if (!LABEL_LINE.test(line)) captionLines.push(line);
  }
  return { caption: cleanCaption(captionLines.join('\n')), people: parsePeople(description), hidden };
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

/** Inverse of parseDescription: caption first, then the People and Hidden lines. */
export function composeDescription({ caption = '', people = [], hidden = false }) {
  const lines = [];
  const text = cleanCaption(caption);
  if (text) lines.push(text);
  const names = normalizeNames(people);
  if (names.length) lines.push(`People: ${names.join(', ')}`);
  if (hidden) lines.push('Hidden: yes');
  return lines.join('\n');
}

export function sameMeta(a, b) {
  return a.caption === b.caption && a.hidden === b.hidden && a.people.length === b.people.length && a.people.every((name, i) => name === b.people[i]);
}
