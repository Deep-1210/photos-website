import { personKey } from './peopleHelpers.js';

/**
 * Birthdays and work anniversaries, kept as lines in the description of the main Drive folder:
 *   Birthday: Anita Shah, 14 March
 *   Birthday: Ravi, 2 October 1990
 *   Work anniversary: Ravi, 1 June 2019
 * Dates may also be written 1995-03-14, 14/03/1995 (day first), 14-03, March 14 or 14 Mar.
 * Any other text in the description is left alone.
 */

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KINDS = { birthday: 'Birthday', anniversary: 'Work anniversary' };
const LINE = /^\s*(birthday|birth\s*day|b'?day|dob|work\s*anniversary|anniversary|joined|joining\s*date)\s*[:\-–]\s*(.+?)\s*[,=|–]\s*(.+?)\s*$/i;

const monthIndex = (word) => {
  const w = word.toLowerCase().slice(0, 3);
  const i = MONTHS.findIndex((m) => m.toLowerCase().startsWith(w));
  return i < 0 ? 0 : i + 1;
};

const daysIn = (month, year = 2000) => new Date(year, month, 0).getDate();

function valid(month, day, year) {
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= daysIn(month, year || 2000))) return null;
  if (year && (year < 1900 || year > 2200)) return null;
  return year ? { month, day, year } : { month, day };
}

/** Parse one date in any of the accepted forms → { month, day, year? } or null. */
export function parseDayMonth(text) {
  const s = String(text || '').trim().replace(/(\d)(st|nd|rd|th)\b/gi, '$1');
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return valid(+m[2], +m[3], +m[1]);
  m = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}))?$/.exec(s); // day first, as written in India
  if (m) return valid(+m[2], +m[1], m[3] ? +m[3] : undefined);
  m = /^(\d{1,2})\s+([a-z]+)\.?,?(?:\s+(\d{4}))?$/i.exec(s);
  if (m && monthIndex(m[2])) return valid(monthIndex(m[2]), +m[1], m[3] ? +m[3] : undefined);
  m = /^([a-z]+)\.?\s+(\d{1,2}),?(?:\s+(\d{4}))?$/i.exec(s);
  if (m && monthIndex(m[1])) return valid(monthIndex(m[1]), +m[2], m[3] ? +m[3] : undefined);
  return null;
}

export const formatDayMonth = (date, { year = true } = {}) => (date ? `${date.day} ${MONTHS[date.month - 1]}${year && date.year ? ` ${date.year}` : ''}` : '');

const kindOf = (word) => (/anniv|join/i.test(word) ? 'anniversary' : 'birthday');

/** → Map(personKey → { name, birthday?, anniversary? }) */
export function parsePeopleDates(text) {
  const map = new Map();
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (!m) continue;
    const date = parseDayMonth(m[3]);
    const key = personKey(m[2]);
    if (!date || !key) continue;
    const entry = map.get(key) || { name: m[2].trim() };
    entry[kindOf(m[1])] = date;
    map.set(key, entry);
  }
  return map;
}

/** Replace one person's lines in the description text, keeping everything else. `dates` = { birthday?, anniversary? }. */
export function withPersonDates(text, name, dates) {
  const key = personKey(name);
  const kept = String(text || '')
    .split(/\r?\n/)
    .filter((line) => {
      const m = LINE.exec(line);
      return !(m && personKey(m[2]) === key && (kindOf(m[1]) in dates));
    });
  while (kept.length && !kept.at(-1).trim()) kept.pop();
  const added = Object.keys(KINDS)
    .filter((kind) => dates[kind])
    .map((kind) => `${KINDS[kind]}: ${name}, ${formatDayMonth(dates[kind])}`);
  return [...kept, ...added].join('\n').trim();
}

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** The next time (today or later) a yearly date comes round. 29 February is kept on 28 February in other years. */
function nextOccurrence({ month, day }, from) {
  const today = startOfDay(from);
  for (const year of [today.getFullYear(), today.getFullYear() + 1]) {
    const when = new Date(year, month - 1, Math.min(day, daysIn(month, year)));
    if (when >= today) return when;
  }
  return today;
}

/**
 * Birthdays and anniversaries from today to `days` ahead, soonest first.
 * → [{ personId, name, kind, date, when: Date, daysAway, years? }]
 */
export function upcomingCelebrations(peopleDates, { from = new Date(), days = 14, names } = {}) {
  const list = [];
  peopleDates.forEach((entry, personId) => {
    for (const kind of Object.keys(KINDS)) {
      const date = entry[kind];
      if (!date) continue;
      const when = nextOccurrence(date, from);
      const daysAway = Math.round((when - startOfDay(from)) / 86400000);
      if (daysAway > days) continue;
      const years = date.year ? when.getFullYear() - date.year : undefined;
      if (kind === 'anniversary' && years !== undefined && years < 1) continue;
      list.push({ personId, name: names?.get(personId) || entry.name, kind, date, when, daysAway, years });
    }
  });
  return list.sort((a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name));
}

/** For the photo calendar: [{ name, kind, month, day, year? }] */
export function calendarEvents(peopleDates, names) {
  const events = [];
  peopleDates.forEach((entry, personId) => {
    for (const kind of Object.keys(KINDS)) {
      if (entry[kind]) events.push({ name: names?.get(personId) || entry.name, kind, ...entry[kind] });
    }
  });
  return events;
}

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

/** "Anita’s birthday" / "Ravi’s 5th work anniversary" / "turns 30" */
export function celebrationTitle(item) {
  if (item.kind === 'birthday') return `${item.name}’s birthday`;
  return item.years ? `${item.name}’s ${ordinal(item.years)} work anniversary` : `${item.name}’s work anniversary`;
}

export function whenLabel(daysAway) {
  if (daysAway === 0) return 'Today';
  if (daysAway === 1) return 'Tomorrow';
  return `In ${daysAway} days`;
}
