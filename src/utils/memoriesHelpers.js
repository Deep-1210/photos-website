const DAY_MS = 24 * 60 * 60 * 1000;
const NEARBY_DAYS = 3;

/** Days between two calendar dates, ignoring the year (wraps around New Year). */
function dayOfYearDistance(a, b) {
  const thisYear = new Date(2000, a.getMonth(), a.getDate());
  const other = new Date(2000, b.getMonth(), b.getDate());
  const diff = Math.abs(Math.round((thisYear - other) / DAY_MS));
  return Math.min(diff, 366 - diff);
}

/**
 * Photos taken on today's date in earlier years. When there are none, photos from the same week.
 * Uses the date taken only (upload dates say little about when a moment happened).
 * @returns {{ mode: 'day' | 'week', groups: Array<{ year: number, yearsAgo: number, photos: Array }> } | null}
 */
export function buildOnThisDay(photos, today = new Date()) {
  const currentYear = today.getFullYear();
  const past = photos.filter((photo) => photo.takenAt && photo.takenAt.getFullYear() < currentYear);
  let mode = 'day';
  let matches = past.filter((photo) => dayOfYearDistance(photo.takenAt, today) === 0);
  if (!matches.length) {
    mode = 'week';
    matches = past.filter((photo) => dayOfYearDistance(photo.takenAt, today) <= NEARBY_DAYS);
  }
  if (!matches.length) return null;

  const byYear = new Map();
  for (const photo of matches) {
    const year = photo.takenAt.getFullYear();
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push(photo);
  }
  const groups = [...byYear.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, list]) => ({ year, yearsAgo: currentYear - year, photos: list.sort((a, b) => a.takenAt - b.takenAt) }));
  return { mode, groups };
}

export const yearsAgoLabel = (years) => (years === 1 ? '1 year ago' : `${years} years ago`);
