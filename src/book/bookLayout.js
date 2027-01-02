/**
 * Photo book: splits photos into pages and draws each page onto a canvas. Layout is worked out in
 * millimetres, so the thumbnails, the large preview and the printed PDF are the same page at
 * different resolutions.
 *
 * images: (id) => { main, width, height } | null (from the video ImageStore, already turned)
 */

export const PAGE_SIZES = {
  a4: { label: 'A4 portrait', short: 'A4', widthMm: 210, heightMm: 297 },
  a4l: { label: 'A4 landscape', short: 'A4 wide', widthMm: 297, heightMm: 210 },
  square: { label: 'Square 20 × 20 cm', short: 'Square', widthMm: 200, heightMm: 200 },
};

export const THEMES = {
  white: { label: 'White', paper: '#ffffff', ink: '#1c1917', muted: 'rgba(28,25,23,0.55)', empty: 'rgba(28,25,23,0.07)' },
  cream: { label: 'Cream', paper: '#f4ecdf', ink: '#3b2f25', muted: 'rgba(59,47,37,0.6)', empty: 'rgba(59,47,37,0.08)' },
  black: { label: 'Black', paper: '#141211', ink: '#f5f0ea', muted: 'rgba(245,240,234,0.55)', empty: 'rgba(245,240,234,0.08)' },
};

export const MAX_BOOK_PHOTOS = 200;

const MARGIN = 12; // print-safe on home printers and print shops alike
const GAP = 4;
const CAPTION_BAND = 7;
const HEADING_BAND = 10;
// Photos per page, cycled so the book has a rhythm, with a single "hero" page now and then.
const PATTERN = [3, 2, 4, 3, 1, 2, 4, 3, 2];

const SERIF = '"Cormorant Garamond", Georgia, serif';
const SANS = 'Inter, "Segoe UI", system-ui, sans-serif';

export const mmToPt = (mm) => (mm / 25.4) * 72;

const monthYear = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const monthOnly = new Intl.DateTimeFormat(undefined, { month: 'long' });
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const monthKey = (date) => (date ? `${date.getFullYear()}-${date.getMonth()}` : 'undated');

/** Oldest first; undated photos go at the end, in the order given. */
export function sortByDate(photos) {
  return photos
    .map((photo, index) => ({ photo, index }))
    .sort((a, b) => {
      const da = a.photo.displayDate;
      const db = b.photo.displayDate;
      if (da && db) return da - db || a.index - b.index;
      if (da || db) return da ? -1 : 1;
      return a.index - b.index;
    })
    .map((entry) => entry.photo);
}

/** "June – October 2025", "June 2024 – March 2025" or "June 2025". */
export function bookDateRange(photos) {
  const dates = photos.map((photo) => photo.displayDate).filter(Boolean).sort((a, b) => a - b);
  if (!dates.length) return '';
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (monthKey(first) === monthKey(last)) return monthYear.format(first);
  if (first.getFullYear() === last.getFullYear()) return `${monthOnly.format(first)} – ${monthYear.format(last)}`;
  return `${monthYear.format(first)} – ${monthYear.format(last)}`;
}

function ratioOf(photo) {
  if (photo.aspectRatio > 0) return photo.aspectRatio;
  if (photo.width && photo.height) {
    const turned = photo.rotate === 90 || photo.rotate === 270;
    return turned ? photo.height / photo.width : photo.width / photo.height;
  }
  return 1.5; // most camera photos
}

/** Every way to split n photos into ordered groups: 3 → [3], [1,2], [2,1], [1,1,1]. */
function compositions(n) {
  if (n === 0) return [[]];
  const result = [];
  for (let first = 1; first <= n; first += 1) for (const rest of compositions(n - first)) result.push([first, ...rest]);
  return result;
}

const sum = (list) => list.reduce((a, b) => a + b, 0);

/** Rows of equal-height photos, scaled down together until they fit the box. No cropping. */
function layoutRows(ratios, caps, groups, box) {
  let index = 0;
  const rows = groups.map((count) => {
    const row = { ratios: ratios.slice(index, index + count), start: index, cap: caps.slice(index, index + count).some(Boolean) };
    index += count;
    return row;
  });
  const heights = rows.map((row) => (box.w - GAP * (row.ratios.length - 1)) / sum(row.ratios));
  const fixed = GAP * (rows.length - 1) + rows.filter((row) => row.cap).length * CAPTION_BAND;
  const scale = Math.min(1, (box.h - fixed) / sum(heights));
  if (scale <= 0) return null;
  const total = scale * sum(heights) + fixed;
  let y = box.y + (box.h - total) / 2;
  const items = [];
  rows.forEach((row, r) => {
    const h = heights[r] * scale;
    const rowWidth = sum(row.ratios) * h + GAP * (row.ratios.length - 1);
    let x = box.x + (box.w - rowWidth) / 2;
    row.ratios.forEach((ratio, i) => {
      items.push({ index: row.start + i, x, y, w: ratio * h, h, band: row.cap });
      x += ratio * h + GAP;
    });
    y += h + (row.cap ? CAPTION_BAND : 0) + GAP;
  });
  return items;
}

/** Columns of photos, all columns the same height (like rows, turned). */
function layoutColumns(ratios, caps, groups, box) {
  let index = 0;
  const columns = groups.map((count) => {
    const rs = ratios.slice(index, index + count);
    const cs = caps.slice(index, index + count);
    const column = { ratios: rs, caps: cs, start: index, a: sum(rs.map((r) => 1 / r)), f: GAP * (count - 1) + cs.filter(Boolean).length * CAPTION_BAND };
    index += count;
    return column;
  });
  // Column width w = (T − fixed) / Σ(1/r); solve for the height T that fills the width.
  const free = box.w - GAP * (columns.length - 1);
  let height = (free + sum(columns.map((c) => c.f / c.a))) / sum(columns.map((c) => 1 / c.a));
  height = Math.min(height, box.h);
  const widths = columns.map((c) => (height - c.f) / c.a);
  if (widths.some((w) => w <= 0)) return null;
  const totalWidth = sum(widths) + GAP * (columns.length - 1);
  let x = box.x + (box.w - totalWidth) / 2;
  const items = [];
  columns.forEach((column, c) => {
    const w = widths[c];
    let y = box.y + (box.h - height) / 2;
    column.ratios.forEach((ratio, i) => {
      const h = w / ratio;
      items.push({ index: column.start + i, x, y, w, h, band: column.caps[i] });
      y += h + (column.caps[i] ? CAPTION_BAND : 0) + GAP;
    });
    x += w + GAP;
  });
  return items;
}

/** How well a layout uses the page: covered area, less a penalty when one photo is tiny next to another. */
function score(items, box) {
  const areas = items.map((item) => item.w * item.h);
  const fill = sum(areas) / (box.w * box.h);
  const balance = Math.min(...areas) / Math.max(...areas);
  return fill * Math.min(1, 0.55 + balance);
}

/** A single photo, as large as the box allows; cropped a little to fill it when the shapes are close. */
function heroLayout(ratio, cap, box) {
  const h = box.h - (cap ? CAPTION_BAND : 0);
  const boxRatio = box.w / h;
  if (Math.max(ratio / boxRatio, boxRatio / ratio) < 1.3) {
    return { items: [{ index: 0, x: box.x, y: box.y, w: box.w, h, band: cap, fit: 'fill' }], score: 0.95 };
  }
  const w = Math.min(box.w, h * ratio);
  const ph = w / ratio;
  const total = ph + (cap ? CAPTION_BAND : 0);
  const items = [{ index: 0, x: box.x + (box.w - w) / 2, y: box.y + (box.h - total) / 2, w, h: ph, band: cap, fit: 'fill' }];
  return { items, score: score(items, box) };
}

/** The best arrangement of these photos in the box. */
export function bestLayout(photos, box, captioned) {
  const ratios = photos.map(ratioOf);
  const caps = photos.map(captioned);
  if (photos.length === 1) return heroLayout(ratios[0], caps[0], box);
  let best = null;
  for (const groups of compositions(photos.length)) {
    const candidates = [layoutRows(ratios, caps, groups, box)];
    if (groups.some((count) => count > 1)) candidates.push(layoutColumns(ratios, caps, groups, box));
    for (const items of candidates) {
      if (!items) continue;
      const value = score(items, box);
      if (!best || value > best.score) best = { items, score: value };
    }
  }
  return best;
}

function contentBox(size, heading) {
  const top = MARGIN + (heading ? HEADING_BAND : 0);
  return { x: MARGIN, y: top, w: size.widthMm - MARGIN * 2, h: size.heightMm - top - MARGIN };
}

/** Plan one page starting at chunk[start]: how many photos, and where they go. */
function planPage(chunk, start, rhythm, box, captioned) {
  const remaining = chunk.length - start;
  const layoutFor = (count) => ({ count, ...bestLayout(chunk.slice(start, start + count), box, captioned) });
  // Photos marked as favourites get a page to themselves.
  if (chunk[start].featured) return layoutFor(1);
  let want = Math.min(PATTERN[rhythm % PATTERN.length], remaining);
  const featuredAt = chunk.slice(start + 1, start + want).findIndex((photo) => photo.featured);
  if (featuredAt >= 0) want = featuredAt + 1;
  let plan = layoutFor(want);
  // One more or one fewer photo sometimes suits the shapes much better (e.g. three portraits in a row).
  const options = [];
  if (want >= 2 && want < Math.min(4, remaining) && featuredAt < 0 && !chunk[start + want].featured) options.push(want + 1);
  if (want >= 3) options.push(want - 1);
  for (const count of options) {
    const other = layoutFor(count);
    if (other.score > plan.score + 0.12) plan = other;
  }
  return plan;
}

/**
 * Split photos into pages: a cover, content pages in date order (a new page when the month
 * changes, if dates are shown) and a closing page. Positions are in millimetres.
 *
 * @returns {Array<{ type: 'cover', photo } | { type: 'photos', heading, items: [{ photo, x, y, w, h, band, fit }] } | { type: 'closing' }>}
 */
export function paginate(photos, { sizeKey = 'a4', showCaptions = true, showDates = true } = {}) {
  const size = PAGE_SIZES[sizeKey] || PAGE_SIZES.a4;
  const sorted = sortByDate(photos);
  if (!sorted.length) return [];
  const coverPhoto = sorted.find((photo) => photo.cover) || sorted.find((photo) => photo.featured) || sorted[0];
  const pages = [{ type: 'cover', photo: coverPhoto }];
  const captioned = (photo) => Boolean(showCaptions && photo.caption?.trim());

  const chunks = [];
  for (const photo of sorted) {
    const key = showDates ? monthKey(photo.displayDate) : 'all';
    const last = chunks[chunks.length - 1];
    if (last && last.key === key) last.photos.push(photo);
    else chunks.push({ key, photos: [photo], label: showDates && photo.displayDate ? monthYear.format(photo.displayDate) : null });
  }

  let rhythm = 0;
  for (const chunk of chunks) {
    let start = 0;
    while (start < chunk.photos.length) {
      const heading = start === 0 ? chunk.label : null;
      const plan = planPage(chunk.photos, start, rhythm, contentBox(size, heading), captioned);
      const group = chunk.photos.slice(start, start + plan.count);
      pages.push({
        type: 'photos',
        heading,
        items: plan.items.map(({ index, ...rect }) => ({ fit: 'contain', ...rect, photo: group[index] })),
      });
      start += plan.count;
      rhythm += 1;
    }
  }
  pages.push({ type: 'closing' });
  return pages;
}

/** The photos a page needs decoded before it can be drawn. */
export function pagePhotos(page) {
  if (page.type === 'cover') return [page.photo];
  if (page.type === 'photos') return page.items.map((item) => item.photo);
  return [];
}

/* ---------- Drawing ---------- */

function drawImage(ctx, image, x, y, w, h, fit, empty) {
  if (!image) {
    ctx.fillStyle = empty;
    ctx.fillRect(x, y, w, h);
    return;
  }
  const ratio = image.width / image.height;
  // The layout may have guessed the shape (unknown size in Drive); don't crop a wrong guess.
  const cover = fit === 'fill' && Math.max(ratio / (w / h), w / h / ratio) < 1.35;
  const scale = cover ? Math.max(w / image.width, h / image.height) : Math.min(w / image.width, h / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image.main, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

function setSpacing(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

/** Shrink a font until the text fits; returns the size used. */
function fitFont(ctx, text, maxWidth, size, font) {
  let current = size;
  ctx.font = font(current);
  while (current > 4 && ctx.measureText(text).width > maxWidth) {
    current *= 0.93;
    ctx.font = font(current);
  }
  return current;
}

function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low ? `${text.slice(0, low).trimEnd()}…` : '';
}

const serif = (size) => `italic 600 ${size}px ${SERIF}`;
const sans = (weight) => (size) => `${weight} ${size}px ${SANS}`;

function drawSmallCaps(ctx, text, x, y, size, color, maxWidth, align = 'center') {
  if (!text) return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  setSpacing(ctx, size * 0.22);
  fitFont(ctx, text.toUpperCase(), maxWidth, size, sans(600));
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.restore();
}

function drawCover(ctx, page, p, size, theme, { images, title, subtitle }) {
  const W = size.widthMm;
  const H = size.heightMm;
  const wide = W > H * 1.1;
  const photoBox = wide ? { x: MARGIN, y: MARGIN, w: W * 0.6 - MARGIN, h: H - MARGIN * 2 } : { x: MARGIN, y: MARGIN, w: W - MARGIN * 2, h: H * (W === H ? 0.64 : 0.68) };
  const image = images(page.photo.id);
  if (image) {
    // The cover is always filled edge to edge inside the margins.
    const scale = Math.max(p(photoBox.w) / image.width, p(photoBox.h) / image.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(p(photoBox.x), p(photoBox.y), p(photoBox.w), p(photoBox.h));
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    const dw = image.width * scale;
    const dh = image.height * scale;
    ctx.drawImage(image.main, p(photoBox.x + photoBox.w / 2) - dw / 2, p(photoBox.y + photoBox.h / 2) - dh / 2, dw, dh);
    ctx.restore();
  } else {
    ctx.fillStyle = theme.empty;
    ctx.fillRect(p(photoBox.x), p(photoBox.y), p(photoBox.w), p(photoBox.h));
  }
  const text = wide
    ? { x: W * 0.6 + (W * 0.4 - MARGIN) / 2, y: H / 2, width: W * 0.4 - MARGIN * 2.5 }
    : { x: W / 2, y: photoBox.y + photoBox.h + (H - photoBox.y - photoBox.h - MARGIN) * 0.44, width: W - MARGIN * 3 };
  const titleSize = Math.min(W, H) * (wide ? 0.085 : 0.095);
  ctx.save();
  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const used = fitFont(ctx, title || 'Photo book', p(text.width), p(titleSize), serif);
  ctx.fillText(title || 'Photo book', p(text.x), p(text.y));
  ctx.restore();
  if (subtitle) drawSmallCaps(ctx, subtitle, p(text.x), p(text.y) + used * 0.95, p(3.4), theme.muted, p(text.width));
}

function drawClosing(ctx, p, size, theme, { title }) {
  const W = size.widthMm;
  const H = size.heightMm;
  ctx.save();
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = p(0.3);
  ctx.beginPath();
  ctx.moveTo(p(W / 2 - 8), p(H / 2 - 14));
  ctx.lineTo(p(W / 2 + 8), p(H / 2 - 14));
  ctx.stroke();
  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitFont(ctx, title || 'Photo book', p(W - MARGIN * 4), p(Math.min(W, H) * 0.06), serif);
  ctx.fillText(title || 'Photo book', p(W / 2), p(H / 2 - 2));
  ctx.restore();
  drawSmallCaps(ctx, 'Made with Memories', p(W / 2), p(H / 2 + 9), p(2.8), theme.muted, p(W - MARGIN * 4));
}

function drawCaption(ctx, item, p, theme, showDates) {
  const caption = item.photo.caption?.trim() || '';
  const date = showDates && item.photo.displayDate ? shortDate.format(item.photo.displayDate) : '';
  if (!caption) return;
  const maxWidth = p(item.w);
  const y = p(item.y + item.h + CAPTION_BAND * 0.48);
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = sans(500)(p(2.9));
  ctx.fillStyle = theme.ink;
  const text = ellipsize(ctx, caption, maxWidth);
  ctx.fillText(text, p(item.x), y);
  if (date && text === caption) {
    const used = ctx.measureText(text).width;
    ctx.font = sans(400)(p(2.6));
    const extra = `  ·  ${date}`;
    if (used + ctx.measureText(extra).width <= maxWidth) {
      ctx.fillStyle = theme.muted;
      ctx.fillText(extra, p(item.x) + used, y);
    }
  }
  ctx.restore();
}

/**
 * Draw one page at `width` × `height` pixels.
 * options: { sizeKey, themeKey, images, title, subtitle, pageNumber, showCaptions, showDates }
 */
export function drawPage(ctx, page, { width, height, sizeKey = 'a4', themeKey = 'white', images, title = '', subtitle = '', pageNumber = 0, showCaptions = true, showDates = true }) {
  const size = PAGE_SIZES[sizeKey] || PAGE_SIZES.a4;
  const theme = THEMES[themeKey] || THEMES.white;
  const k = width / size.widthMm;
  // Millimetres → pixels. Text is sized in pixels too (not ctx.scale), so small type stays crisp.
  const p = (mm) => mm * k;
  ctx.save();
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, width, height);
  if (page.type === 'cover') drawCover(ctx, page, p, size, theme, { images, title: title.trim(), subtitle: subtitle.trim() });
  else if (page.type === 'closing') drawClosing(ctx, p, size, theme, { title: title.trim() });
  else {
    if (page.heading) drawSmallCaps(ctx, page.heading, p(MARGIN), p(MARGIN + 3), p(3), theme.muted, p(size.widthMm - MARGIN * 2), 'left');
    for (const item of page.items) {
      drawImage(ctx, images(item.photo.id), p(item.x), p(item.y), p(item.w), p(item.h), item.fit, theme.empty);
      if (showCaptions && item.band) drawCaption(ctx, item, p, theme, showDates);
    }
    if (pageNumber) {
      ctx.fillStyle = theme.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = sans(500)(p(2.7));
      ctx.fillText(String(pageNumber), p(size.widthMm / 2), p(size.heightMm - 6.5));
    }
  }
  ctx.restore();
}
