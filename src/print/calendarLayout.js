/**
 * Photo calendar: picks a photo for each month and draws the cover and the twelve month pages.
 * Layout is worked out in millimetres (like the photo book), so the thumbnails, the large preview
 * and the printed PDF are the same page at different resolutions.
 *
 * images: (id) => { main, width, height } | null (from the video ImageStore, already turned)
 */
import { PAGE_SIZES, THEMES } from '../book/bookLayout.js';
import { SERIF, drawFitted, drawSmallCaps, ellipsize, fitFont, photoScore, sans, serif, setSpacing } from './printUtils.js';

export { PAGE_SIZES as CALENDAR_SIZES, THEMES as CALENDAR_THEMES };

const MARGIN = 12;
const ACCENT = { white: '#b5472f', cream: '#a2452c', black: '#f1a58c' };
const RULE = { white: 'rgba(28,25,23,0.12)', cream: 'rgba(59,47,37,0.15)', black: 'rgba(245,240,234,0.14)' };

const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });
const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

export const monthLabel = (month) => monthName.format(new Date(2024, month, 1));
/** Short weekday names, Sunday first (2023-01-01 was a Sunday). */
const WEEKDAYS = Array.from({ length: 7 }, (_, day) => weekdayName.format(new Date(2023, 0, 1 + day)));

/** Next year from November on (calendars are made ahead), otherwise this year. */
export function defaultCalendarYear(now = new Date()) {
  return now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();
}

/* ---------- Page geometry ---------- */

const layoutKind = (size) => (size.widthMm > size.heightMm * 1.1 ? 'wide' : size.widthMm === size.heightMm ? 'square' : 'tall');

function monthGeometry(size) {
  const W = size.widthMm;
  const H = size.heightMm;
  const kind = layoutKind(size);
  if (kind === 'wide') {
    // Photo on the left, the month on the right.
    const photo = { x: MARGIN, y: MARGIN, w: W * 0.54 - MARGIN, h: H - MARGIN * 2 };
    const left = photo.x + photo.w + 10;
    return { photo, header: { x: left, y: MARGIN + 2, w: W - MARGIN - left, h: 20 }, grid: { x: left, y: MARGIN + 28, w: W - MARGIN - left, h: H - MARGIN * 2 - 28 } };
  }
  const photoH = H * (kind === 'square' ? 0.47 : 0.52);
  const photo = { x: MARGIN, y: MARGIN, w: W - MARGIN * 2, h: photoH };
  const headerY = photo.y + photo.h + (kind === 'square' ? 4 : 7);
  const headerH = kind === 'square' ? 13 : 17;
  const gridY = headerY + headerH + 2;
  return { photo, header: { x: MARGIN, y: headerY, w: W - MARGIN * 2, h: headerH }, grid: { x: MARGIN, y: gridY, w: W - MARGIN * 2, h: H - MARGIN + 2 - gridY } };
}

function coverGeometry(size) {
  const W = size.widthMm;
  const H = size.heightMm;
  const kind = layoutKind(size);
  if (kind === 'wide') return { photo: { x: MARGIN, y: MARGIN, w: W * 0.6 - MARGIN, h: H - MARGIN * 2 }, text: { x: W * 0.6 + (W * 0.4 - MARGIN) / 2, y: H / 2, w: W * 0.4 - MARGIN * 2.5 } };
  const photo = { x: MARGIN, y: MARGIN, w: W - MARGIN * 2, h: H * (kind === 'square' ? 0.62 : 0.68) };
  return { photo, text: { x: W / 2, y: photo.y + photo.h + (H - photo.y - photo.h - MARGIN) * 0.5, w: W - MARGIN * 3 } };
}

/** Width ÷ height of the photo box on a month page / the cover (used to prefer photos that fit). */
export const monthPhotoShape = (sizeKey) => {
  const { photo } = monthGeometry(PAGE_SIZES[sizeKey] || PAGE_SIZES.a4);
  return photo.w / photo.h;
};
const coverPhotoShape = (sizeKey) => {
  const { photo } = coverGeometry(PAGE_SIZES[sizeKey] || PAGE_SIZES.a4);
  return photo.w / photo.h;
};

/* ---------- Choosing photos ---------- */

/** Photos for the month (taken in that month, any year) best first, then every other photo best first. */
export function monthCandidates(photos, month, sizeKey = 'a4') {
  const shape = monthPhotoShape(sizeKey);
  const scored = photos.filter((photo) => !photo.isVideo).map((photo, index) => ({ photo, index, score: photoScore(photo, shape) }));
  const byScore = (a, b) => b.score - a.score || a.index - b.index;
  const inMonth = scored.filter((entry) => entry.photo.displayDate?.getMonth() === month).sort(byScore);
  const others = scored.filter((entry) => entry.photo.displayDate?.getMonth() !== month).sort(byScore);
  return [...inMonth, ...others].map((entry) => entry.photo);
}

/**
 * A cover photo and one photo per month: each month prefers its best photo taken in that month
 * (any year), otherwise the best photo left over. No photo is used twice unless there are fewer
 * than 13 photos.
 * @returns {{ cover: object|null, months: Array<object|null> }}
 */
export function pickCalendarPhotos(photos, sizeKey = 'a4') {
  const stills = photos.filter((photo) => !photo.isVideo);
  if (!stills.length) return { cover: null, months: Array(12).fill(null) };
  const shape = monthPhotoShape(sizeKey);
  const scoreOf = new Map(stills.map((photo) => [photo.id, photoScore(photo, shape)]));
  const byScore = (a, b) => scoreOf.get(b.id) - scoreOf.get(a.id);
  const buckets = Array.from({ length: 12 }, () => []);
  stills.forEach((photo) => photo.displayDate && buckets[photo.displayDate.getMonth()].push(photo));
  buckets.forEach((bucket) => bucket.sort(byScore));

  const used = new Set();
  let cover = null;
  if (stills.length > 12) {
    // The best photo overall, unless it is the only one its month has.
    const coverShape = coverPhotoShape(sizeKey);
    const ranked = [...stills].sort((a, b) => photoScore(b, coverShape) - photoScore(a, coverShape));
    cover = ranked.find((photo) => !photo.displayDate || buckets[photo.displayDate.getMonth()].length > 1) || ranked[0];
    used.add(cover.id);
  }

  const months = buckets.map((bucket) => {
    const photo = bucket.find((candidate) => !used.has(candidate.id)) || null;
    if (photo) used.add(photo.id);
    return photo;
  });
  const leftovers = [...stills].sort(byScore).filter((photo) => !used.has(photo.id));
  months.forEach((photo, month) => {
    if (photo) return;
    const next = leftovers.shift();
    if (next) {
      months[month] = next;
      used.add(next.id);
    }
  });
  // Fewer than 13 photos: reuse them in turn.
  const ranked = [...stills].sort(byScore);
  let reuse = 0;
  months.forEach((photo, month) => {
    if (!photo) months[month] = ranked[reuse++ % ranked.length];
  });
  if (!cover) cover = leftovers[0] || ranked[0];
  return { cover, months };
}

/** The pages: a cover, then January … December. */
export function calendarPages(picks) {
  return [{ type: 'cover', photo: picks.cover }, ...picks.months.map((photo, month) => ({ type: 'month', month, photo }))];
}

/* ---------- Events ---------- */

/**
 * Birthdays and anniversaries in the month, by day: Map<day, [{ kind, name, label, icon }]>.
 * A 29 February date shows on the 28th in other years.
 */
export function eventsForMonth(events, year, month) {
  const days = new Date(year, month + 1, 0).getDate();
  const result = new Map();
  for (const event of events || []) {
    if (!event?.name || Number(event.month) !== month + 1) continue;
    let day = Math.round(Number(event.day));
    if (!(day >= 1 && day <= 31)) continue;
    if (day > days) {
      if (month === 1 && day === 29) day = 28;
      else continue;
    }
    const name = String(event.name).trim();
    const years = event.year ? year - Number(event.year) : 0;
    const anniversary = event.kind === 'anniversary';
    if (anniversary && event.year && years < 0) continue; // before it happened
    const icon = anniversary ? '💍' : '🎂';
    const label = anniversary && years > 0 ? `${icon} ${name} · ${years} yr${years === 1 ? '' : 's'}` : `${icon} ${name}`;
    if (!result.has(day)) result.set(day, []);
    result.get(day).push({ kind: anniversary ? 'anniversary' : 'birthday', name, label, icon });
  }
  return result;
}

/* ---------- Drawing ---------- */

function drawPhotoBox(ctx, image, box, p, theme) {
  if (!image) {
    ctx.fillStyle = theme.empty;
    ctx.fillRect(p(box.x), p(box.y), p(box.w), p(box.h));
    return;
  }
  drawFitted(ctx, image.main, image.width, image.height, p(box.x), p(box.y), p(box.w), p(box.h), 'cover');
}

function drawCover(ctx, page, p, size, theme, accent, { images, title, year }) {
  const { photo, text } = coverGeometry(size);
  drawPhotoBox(ctx, page.photo && images(page.photo.id), photo, p, theme);
  const wide = layoutKind(size) === 'wide';
  const yearSize = Math.min(size.widthMm, size.heightMm) * (wide ? 0.16 : 0.13);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.ink;
  const yearText = String(year);
  const usedYear = fitFont(ctx, yearText, p(text.w), p(yearSize), (s) => `600 ${s}px ${SERIF}`);
  const titleText = title || 'Our year';
  const titleSize = Math.min(size.widthMm, size.heightMm) * (wide ? 0.06 : 0.052);
  ctx.font = serif(p(titleSize));
  const usedTitle = fitFont(ctx, titleText, p(text.w), p(titleSize), (s) => serif(s));
  const gap = usedYear * 0.12;
  const block = usedTitle + gap + usedYear * 0.8;
  const top = p(text.y) - block / 2;
  ctx.fillStyle = theme.ink;
  ctx.font = serif(usedTitle);
  ctx.fillText(titleText, p(text.x), top + usedTitle / 2);
  ctx.font = `600 ${usedYear}px ${SERIF}`;
  ctx.fillStyle = accent;
  ctx.fillText(yearText, p(text.x), top + usedTitle + gap + usedYear * 0.4);
  ctx.restore();
  drawSmallCaps(ctx, 'Calendar', p(text.x), top + block + p(4.5), p(2.6), theme.muted, p(text.w));
}

function drawMonth(ctx, page, p, size, theme, accent, rule, { images, title, year, weekStart, showEventNames, events }) {
  const { photo, header, grid } = monthGeometry(size);
  drawPhotoBox(ctx, page.photo && images(page.photo.id), photo, p, theme);
  const wide = layoutKind(size) === 'wide';

  // Month name, with the year (and the calendar's title) on the right.
  ctx.save();
  ctx.fillStyle = theme.ink;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const name = monthLabel(page.month);
  const nameSize = fitFont(ctx, name, p(header.w * 0.66), p(header.h * (wide ? 0.82 : 0.9)), (s) => serif(s));
  const baseline = p(header.y) + nameSize * 0.82;
  ctx.fillText(name, p(header.x), baseline);
  ctx.restore();
  const right = p(header.x + header.w);
  drawSmallCaps(ctx, String(year), right, baseline - p(1.2) - p(1.9), p(3.6), accent, p(header.w * 0.3), 'right');
  if (title) drawSmallCaps(ctx, title, right, baseline - p(1.2) + p(2.2), p(2.2), theme.muted, p(header.w * 0.3), 'right');

  // Grid: weekday row, then 4–6 weeks.
  const first = new Date(year, page.month, 1).getDay();
  const mondayFirst = weekStart !== 'sunday';
  const offset = mondayFirst ? (first + 6) % 7 : first;
  const days = new Date(year, page.month + 1, 0).getDate();
  const rows = Math.ceil((offset + days) / 7);
  const headH = wide ? 7 : 6.5;
  const colW = grid.w / 7;
  const rowH = (grid.h - headH) / rows;
  const dayOfColumn = (col) => (mondayFirst ? (col + 1) % 7 : col);
  const weekend = (col) => {
    const day = dayOfColumn(col);
    return day === 0 || day === 6;
  };

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  setSpacing(ctx, p(0.35));
  const headSize = Math.min(p(2.6), p(colW) * 0.2);
  ctx.font = sans(headSize, 600);
  for (let col = 0; col < 7; col += 1) {
    ctx.fillStyle = weekend(col) ? accent : theme.muted;
    const label = WEEKDAYS[dayOfColumn(col)].toUpperCase().replace('.', '');
    ctx.fillText(ellipsize(ctx, label, p(colW - 2)), p(grid.x + col * colW + 1.2), p(grid.y + headH / 2));
  }
  ctx.restore();

  const monthEvents = events;
  const numberSize = Math.min(p(rowH * 0.36), p(colW * 0.3), p(5.2));
  const eventSize = Math.min(p(2.35), p(rowH * 0.17));
  for (let row = 0; row < rows; row += 1) {
    const y = grid.y + headH + row * rowH;
    ctx.fillStyle = rule;
    ctx.fillRect(p(grid.x), p(y), p(grid.w), Math.max(1, p(0.25)));
    for (let col = 0; col < 7; col += 1) {
      const day = row * 7 + col - offset + 1;
      if (day < 1 || day > days) continue;
      const x = grid.x + col * colW;
      const dayEvents = monthEvents.get(day) || [];
      const color = weekend(col) ? accent : theme.ink;
      ctx.save();
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.font = `600 ${numberSize}px ${SERIF}`;
      ctx.fillStyle = color;
      ctx.fillText(String(day), p(x + 1.2), p(y + 1.3));
      if (dayEvents.length) {
        if (showEventNames) {
          // As many labels as fit under the number; "+2" for the rest.
          ctx.font = sans(eventSize, 600);
          ctx.fillStyle = accent;
          const lineH = eventSize * 1.25;
          const top = p(y + 1.3) + numberSize * 1.05;
          const room = Math.max(1, Math.floor((p(y + rowH) - top - p(0.6)) / lineH));
          const shown = dayEvents.length > room ? dayEvents.slice(0, room - 1) : dayEvents;
          shown.forEach((event, i) => ctx.fillText(ellipsize(ctx, event.label, p(colW - 2)), p(x + 1.2), top + i * lineH));
          if (shown.length < dayEvents.length) ctx.fillText(`+${dayEvents.length - shown.length} more`, p(x + 1.2), top + shown.length * lineH);
        } else {
          ctx.font = sans(Math.min(numberSize * 0.62, p(3.2)), 500);
          ctx.textAlign = 'right';
          ctx.fillText([...new Set(dayEvents.map((event) => event.icon))].join(''), p(x + colW - 1.2), p(y + 1.6));
        }
      }
      ctx.restore();
    }
  }
  ctx.fillStyle = rule;
  ctx.fillRect(p(grid.x), p(grid.y + grid.h) - Math.max(1, p(0.25)), p(grid.w), Math.max(1, p(0.25)));
}

/**
 * Draw one calendar page at width × height pixels.
 * options: { sizeKey, themeKey, images, title, year, weekStart: 'monday'|'sunday', showEventNames, events }
 */
export function drawCalendarPage(ctx, page, { width, sizeKey = 'a4', themeKey = 'white', images, title = '', year, weekStart = 'monday', showEventNames = true, events = [] }) {
  const size = PAGE_SIZES[sizeKey] || PAGE_SIZES.a4;
  const theme = THEMES[themeKey] || THEMES.white;
  const accent = ACCENT[themeKey] || ACCENT.white;
  const k = width / size.widthMm;
  const p = (mm) => mm * k;
  ctx.save();
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, width, Math.round(size.heightMm * k));
  if (page.type === 'cover') drawCover(ctx, page, p, size, theme, accent, { images, title: title.trim(), year });
  else
    drawMonth(ctx, page, p, size, theme, accent, RULE[themeKey] || RULE.white, {
      images,
      title: title.trim(),
      year,
      weekStart,
      showEventNames,
      events: eventsForMonth(events, year, page.month),
    });
  ctx.restore();
}
