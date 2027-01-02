/**
 * Photo poster: places up to 200 photos on one large sheet (grid, mosaic, heart or one big photo
 * in the middle) and draws it. Layout is in millimetres, so the small preview and the full-size
 * print are the same poster at different resolutions.
 *
 * images: (id) => { main, width, height } | null  (main: anything drawImage accepts, already turned)
 */
import { THEMES } from '../book/bookLayout.js';
import { drawFitted, drawSmallCaps, fitFont, photoScore, ratioOf, serif } from './printUtils.js';

export const MAX_POSTER_PHOTOS = 200;
export const POSTER_COUNTS = [24, 50, 100, 200];

export const POSTER_SIZES = {
  a3: { label: 'A3 · 29.7 × 42 cm', short: 'A3', widthMm: 297, heightMm: 420 },
  a2: { label: 'A2 · 42 × 59.4 cm', short: 'A2', widthMm: 420, heightMm: 594 },
  a1: { label: 'A1 · 59.4 × 84.1 cm', short: 'A1', widthMm: 594, heightMm: 841 },
  square: { label: 'Square · 60 × 60 cm', short: 'Square', widthMm: 600, heightMm: 600 },
};

export const POSTER_BACKGROUNDS = THEMES; // white, cream, black

/** Space between photos, as a share of the poster's short edge. */
export const POSTER_GAPS = {
  none: { label: 'None', value: 0 },
  thin: { label: 'Thin', value: 0.0035 },
  medium: { label: 'Medium', value: 0.008 },
  wide: { label: 'Wide', value: 0.016 },
};

export const POSTER_LAYOUTS = {
  grid: { label: 'Grid', hint: 'Even squares' },
  mosaic: { label: 'Mosaic', hint: 'Rows, uncropped shapes' },
  heart: { label: 'Heart', hint: 'Photos in a heart' },
  center: { label: 'Big center', hint: 'One photo large' },
};

const POSTER_DPI = 150;
const MAX_EDGE_PX = 7000;
const MAX_PIXELS = 40e6;

/** Poster size in millimetres, turned for landscape (a square stays square). */
export function posterDimensions(sizeKey, orientation = 'portrait') {
  const size = POSTER_SIZES[sizeKey] || POSTER_SIZES.a2;
  const wide = orientation === 'landscape' && size.widthMm !== size.heightMm;
  return { widthMm: wide ? size.heightMm : size.widthMm, heightMm: wide ? size.widthMm : size.heightMm };
}

/** Print size in pixels: ~150 DPI, capped at 7000 px on the long edge and 40 megapixels. */
export function posterPixels({ widthMm, heightMm }, dpi = POSTER_DPI) {
  const w = (widthMm / 25.4) * dpi;
  const h = (heightMm / 25.4) * dpi;
  const scale = Math.min(1, MAX_EDGE_PX / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));
  return { width: Math.round(w * scale), height: Math.round(h * scale), dpi: Math.round(dpi * scale) };
}

const sum = (list) => list.reduce((a, b) => a + b, 0);

/* ---------- Layouts (each returns cells in millimetres) ---------- */

function gridLayout(photos, box, gap) {
  const n = photos.length;
  let best = null;
  for (let cols = 1; cols <= n; cols += 1) {
    const rows = Math.ceil(n / cols);
    const s = Math.min((box.w - gap * (cols - 1)) / cols, (box.h - gap * (rows - 1)) / rows);
    const empty = cols * rows - n;
    // Bigger squares win, but a nearly empty last row counts against a grid.
    const value = s * (1 - (0.3 * empty) / cols);
    if (s > 0 && (!best || value > best.value * 1.0001 || (Math.abs(value - best.value) <= best.value * 0.0001 && empty < best.empty))) best = { cols, rows, s, empty, value };
  }
  if (!best) return { cells: [] };
  const { cols, rows, s } = best;
  const top = box.y + (box.h - (rows * s + gap * (rows - 1))) / 2;
  const cells = photos.map((photo, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols; // the last row is centred
    const rowWidth = inRow * s + gap * (inRow - 1);
    const left = box.x + (box.w - rowWidth) / 2;
    return { photo, x: left + (i % cols) * (s + gap), y: top + row * (s + gap), w: s, h: s };
  });
  return { cells };
}

/** Split ratios into k consecutive rows with sums as even as possible (linear partition). */
function partition(ratios, k) {
  const n = ratios.length;
  const prefix = [0];
  ratios.forEach((r, i) => prefix.push(prefix[i] + r));
  const ideal = prefix[n] / k;
  const cost = (i, j) => (prefix[j] - prefix[i] - ideal) ** 2;
  // best[j][m]: least cost for the first j photos in m rows.
  let previous = Array(n + 1).fill(Infinity);
  previous[0] = 0;
  const splits = [];
  for (let m = 1; m <= k; m += 1) {
    const current = Array(n + 1).fill(Infinity);
    const from = Array(n + 1).fill(0);
    for (let j = m; j <= n - (k - m); j += 1) {
      for (let i = m - 1; i < j; i += 1) {
        const value = previous[i] + cost(i, j);
        if (value < current[j]) {
          current[j] = value;
          from[j] = i;
        }
      }
    }
    splits.push(from);
    previous = current;
  }
  const bounds = [n];
  for (let m = k - 1; m >= 0; m -= 1) bounds.unshift(splits[m][bounds[0]]);
  return bounds; // k + 1 indices, 0 … n
}

function mosaicLayout(photos, box, gap) {
  const ratios = photos.map(ratioOf);
  const n = ratios.length;
  const total = sum(ratios);
  const guess = Math.round(Math.sqrt((box.h * total) / box.w)) || 1;
  let best = null;
  for (let k = Math.max(1, guess - 2); k <= Math.min(n, guess + 2); k += 1) {
    const bounds = partition(ratios, k);
    const rows = [];
    for (let r = 0; r < k; r += 1) {
      const start = bounds[r];
      const end = bounds[r + 1];
      const rowRatios = ratios.slice(start, end);
      rows.push({ start, end, h: (box.w - gap * (rowRatios.length - 1)) / sum(rowRatios) });
    }
    const height = sum(rows.map((row) => row.h)) + gap * (k - 1);
    const off = Math.abs(Math.log(height / box.h));
    if (rows.every((row) => row.h > 0) && (!best || off < best.off)) best = { rows, height, off };
  }
  if (!best) return { cells: [] };
  // Stretch the rows a little to fill the height (cropping photos by at most ~12%)…
  const free = box.h - gap * (best.rows.length - 1);
  const stretch = Math.min(1.12, Math.max(0.88, free / sum(best.rows.map((row) => row.h))));
  let height = sum(best.rows.map((row) => row.h * stretch)) + gap * (best.rows.length - 1);
  // …and if that isn't enough, shrink the whole mosaic around the centre.
  const shrink = Math.min(1, box.h / height);
  height *= shrink;
  const width = box.w * shrink;
  const left = box.x + (box.w - width) / 2;
  let y = box.y + (box.h - height) / 2;
  const cells = [];
  for (const row of best.rows) {
    const h = row.h * stretch * shrink;
    const baseH = row.h * shrink;
    let x = left;
    for (let i = row.start; i < row.end; i += 1) {
      const w = ratios[i] * baseH;
      cells.push({ photo: photos[i], x, y, w, h });
      x += w + gap * shrink;
    }
    y += h + gap * shrink;
  }
  return { cells };
}

// The classic heart curve, y pointing up.
const HEART = Array.from({ length: 240 }, (_, i) => {
  const t = (i / 240) * Math.PI * 2;
  return [16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)];
});
const HEART_BOUNDS = HEART.reduce((b, [x, y]) => ({ x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), y0: Math.min(b.y0, y), y1: Math.max(b.y1, y) }), { x0: 0, x1: 0, y0: 0, y1: 0 });

function insideHeart(x, y) {
  let inside = false;
  for (let i = 0, j = HEART.length - 1; i < HEART.length; j = i, i += 1) {
    const [xi, yi] = HEART[i];
    const [xj, yj] = HEART[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Square cells whose centres fall inside a heart filling the box. `squash` > 1 draws the heart
 * wider than the classic curve, < 1 taller (which also tunes how many cells it holds).
 */
function heartCells(box, gap, cols, squash = 1) {
  const hw = HEART_BOUNDS.x1 - HEART_BOUNDS.x0;
  const hh = HEART_BOUNDS.y1 - HEART_BOUNDS.y0;
  const shape = (hw / hh) * squash;
  const W = Math.min(box.w, box.h * shape);
  const H = W / shape;
  const sx = W / hw;
  const sy = H / hh;
  const x0 = box.x + (box.w - W) / 2;
  const y0 = box.y + (box.h - H) / 2;
  const pitch = (W + gap) / cols;
  const s = pitch - gap;
  if (s <= 0) return [];
  const rows = Math.floor((H + gap) / pitch);
  const top = y0 + (H - (rows * pitch - gap)) / 2;
  const cells = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = x0 + c * pitch;
      const y = top + r * pitch;
      const hx = HEART_BOUNDS.x0 + (x + s / 2 - x0) / sx;
      const hy = HEART_BOUNDS.y1 - (y + s / 2 - y0) / sy;
      if (insideHeart(hx, hy)) cells.push({ x, y, w: s, h: s });
    }
  }
  // Centre what was filled (the last row at the tip is often empty).
  if (cells.length) {
    const minY = Math.min(...cells.map((cell) => cell.y));
    const maxY = Math.max(...cells.map((cell) => cell.y + cell.h));
    const shift = box.y + (box.h - (maxY - minY)) / 2 - minY;
    cells.forEach((cell) => (cell.y += shift));
  }
  cells.coverage = (W * H) / (box.w * box.h);
  return cells;
}

/**
 * Fill `slots` with photos in order. Leftover slots get the best photos again; if that would mean
 * many repeats, fewer slots are used and the weakest photos are left out instead.
 */
function fillSlots(photos, options) {
  const n = photos.length;
  // options: ascending list of slot sets; pick the smallest with room for everyone unless too roomy.
  const enough = options.find((slots) => slots.length >= n);
  const fewer = [...options].reverse().find((slots) => slots.length < n);
  let slots = enough;
  if (!enough || (enough.length - n > Math.max(2, n * 0.1) && fewer && fewer.length >= n * 0.85)) slots = fewer || enough;
  if (!slots) return { cells: [] };
  let list = photos;
  let dropped = 0;
  if (slots.length < n) {
    // Leave out the weakest photos, keeping the order of the rest.
    const keep = new Set([...photos].sort((a, b) => photoScore(b) - photoScore(a)).slice(0, slots.length).map((photo) => photo.id));
    list = photos.filter((photo) => keep.has(photo.id));
    dropped = n - list.length;
  }
  const ranked = [...list].sort((a, b) => photoScore(b) - photoScore(a));
  const repeated = Math.max(0, slots.length - list.length);
  // Repeats are spread evenly through the poster rather than bunched at the end.
  let used = 0;
  let extra = 0;
  const cells = slots.map((slot, i) => {
    const isRepeat = repeated > 0 && Math.floor(((i + 1) * repeated) / slots.length) > Math.floor((i * repeated) / slots.length);
    const photo = isRepeat || used >= list.length ? ranked[extra++ % ranked.length] : list[used++];
    return { ...slot, photo };
  });
  return { cells, repeated, dropped };
}

function heartLayout(photos, box, gap) {
  const n = photos.length;
  // Odd column counts keep the dip at the top of the heart; past 14 columns it shows either way.
  // Each column count is tried with the heart a little taller or wider, to find a close fit.
  let enough = null; // fewest spare cells
  let fewer = null; // most cells, below n
  for (let cols = 5; cols <= 90; cols = cols < 14 ? cols + 2 : cols + 1) {
    let smallest = Infinity;
    for (const squash of [0.82, 0.9, 1, 1.1, 1.2]) {
      const cells = heartCells(box, gap, cols, squash);
      smallest = Math.min(smallest, cells.length);
      // Prefer the classic shape, and a heart that fills more of the poster.
      const penalty = Math.abs(Math.log(squash)) * 4 - cells.coverage * 6;
      if (cells.length >= n) {
        const value = cells.length - n + penalty;
        if (!enough || value < enough.value) enough = { cells, value };
      } else if (cells.length && (!fewer || cells.length - penalty > fewer.value)) fewer = { cells, value: cells.length - penalty };
    }
    if (smallest >= n) break; // every shape already holds everyone: finer grids only add spare cells
  }
  return fillSlots(photos, [fewer?.cells, enough?.cells].filter(Boolean));
}

function centerLayout(photos, box, gap) {
  if (photos.length === 1) return { cells: [{ photo: photos[0], ...box }] };
  // The hero: a favourite if there is one, else the strongest photo; the rest keep their order.
  const shape = box.w / box.h;
  const hero = [...photos].sort((a, b) => photoScore(b, shape) - photoScore(a, shape))[0];
  const rest = photos.filter((photo) => photo !== hero);
  const need = rest.length;
  let best = null;
  // Try grids of nearly square cells with a centred hero block; the best leaves (almost) no spare cells.
  for (let cols = 3; cols <= 60; cols += 1) {
    const pitchX = (box.w + gap) / cols;
    if (pitchX - gap <= 0) break;
    const around = Math.round((box.h + gap) / pitchX);
    for (let rows = Math.max(3, around - 1); rows <= around + 1; rows += 1) {
      const pitchY = (box.h + gap) / rows;
      if (pitchY - gap <= 0) continue;
      for (let hw = cols % 2 ? 1 : 2; hw <= cols - 2; hw += 2) {
        for (let hh = rows % 2 ? 1 : 2; hh <= rows - 2; hh += 2) {
          const heroShape = (hw * pitchX) / (hh * pitchY);
          const heroShare = (hw * hh) / (cols * rows);
          if (heroShape < 0.55 || heroShape > 1.8 || heroShare > 0.45 || (heroShare < 0.08 && hw * hh < 4)) continue;
          const small = cols * rows - hw * hh;
          if (small < need) continue;
          const value =
            (small - need) * 3 + Math.abs(heroShare - 0.22) * 40 + Math.abs(Math.log(pitchX / pitchY)) * 14 + Math.abs(Math.log(heroShape / ratioOf(hero))) * 2;
          if (!best || value < best.value) best = { value, cols, rows, hw, hh, pitchX, pitchY };
        }
      }
    }
  }
  if (!best) return gridLayout(photos, box, gap);
  const { cols, rows, hw, hh, pitchX, pitchY } = best;
  const c0 = (cols - hw) / 2;
  const r0 = (rows - hh) / 2;
  const slots = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (c >= c0 && c < c0 + hw && r >= r0 && r < r0 + hh) continue;
      slots.push({ x: box.x + c * pitchX, y: box.y + r * pitchY, w: pitchX - gap, h: pitchY - gap });
    }
  }
  const filled = fillSlots(rest, [slots]);
  const heroCell = { photo: hero, x: box.x + c0 * pitchX, y: box.y + r0 * pitchY, w: hw * pitchX - gap, h: hh * pitchY - gap, hero: true };
  return { ...filled, cells: [heroCell, ...filled.cells] };
}

const LAYOUTS = { grid: gridLayout, mosaic: mosaicLayout, heart: heartLayout, center: centerLayout };

/**
 * Plan the poster. photos: in the order they should appear (oldest first reads naturally).
 * @returns {{ widthMm, heightMm, margin, band: {x,y,w,h}|null, cells: [{ photo, x, y, w, h, hero? }], repeated, dropped }}
 */
export function layoutPoster(photos, { layout = 'grid', widthMm, heightMm, gapKey = 'thin', showTitle = false }) {
  const short = Math.min(widthMm, heightMm);
  const gap = short * (POSTER_GAPS[gapKey]?.value ?? POSTER_GAPS.thin.value);
  const margin = Math.max(gap, short * 0.035);
  const bandH = showTitle ? short * 0.1 : 0;
  const box = { x: margin, y: margin, w: widthMm - margin * 2, h: heightMm - margin * 2 - bandH };
  const result = photos.length ? (LAYOUTS[layout] || gridLayout)(photos, box, gap) : { cells: [] };
  return {
    widthMm,
    heightMm,
    margin,
    band: showTitle ? { x: margin, y: heightMm - margin - bandH, w: widthMm - margin * 2, h: bandH } : null,
    cells: result.cells,
    repeated: result.repeated || 0,
    dropped: result.dropped || 0,
  };
}

/** The photos the poster needs (each once), the large one first. */
export function posterPhotos(plan) {
  const seen = new Map();
  for (const cell of plan.cells) if (!seen.has(cell.photo.id)) seen.set(cell.photo.id, cell.photo);
  return [...seen.values()];
}

/* ---------- Drawing ---------- */

/** Background and the title band. k: pixels per millimetre. */
export function drawPosterBase(ctx, plan, { k, themeKey = 'white', title = '', subtitle = '' }) {
  const theme = POSTER_BACKGROUNDS[themeKey] || POSTER_BACKGROUNDS.white;
  const p = (mm) => mm * k;
  ctx.save();
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, Math.ceil(p(plan.widthMm)), Math.ceil(p(plan.heightMm)));
  ctx.restore();
  const band = plan.band;
  const titleText = title.trim();
  const subtitleText = subtitle.trim();
  if (!band || (!titleText && !subtitleText)) return;
  const cx = p(band.x + band.w / 2);
  const bandTop = p(band.y);
  const bandH = p(band.h);
  ctx.save();
  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleSize = titleText ? fitFont(ctx, titleText, p(band.w * 0.9), bandH * (subtitleText ? 0.46 : 0.56), (s) => serif(s)) : 0;
  const subSize = bandH * 0.13;
  const block = titleSize + (subtitleText ? subSize * 2.2 : 0);
  const top = bandTop + (bandH - block) / 2 + bandH * 0.04;
  if (titleText) ctx.fillText(titleText, cx, top + titleSize / 2);
  ctx.restore();
  if (subtitleText) drawSmallCaps(ctx, subtitleText, cx, top + titleSize + subSize * 1.3, subSize, theme.muted, p(band.w * 0.9));
}

/** One photo, cropped to fill its cell (an empty box if it couldn't be loaded). */
export function drawPosterCell(ctx, cell, image, { k, themeKey = 'white' }) {
  const theme = POSTER_BACKGROUNDS[themeKey] || POSTER_BACKGROUNDS.white;
  const x = cell.x * k;
  const y = cell.y * k;
  const w = cell.w * k;
  const h = cell.h * k;
  if (!image) {
    ctx.fillStyle = theme.empty;
    ctx.fillRect(x, y, w, h);
    return;
  }
  drawFitted(ctx, image.main, image.width, image.height, x, y, w, h, 'cover');
}

/** The whole poster at once (for the preview). */
export function drawPoster(ctx, plan, { width, themeKey, title, subtitle, images }) {
  const k = width / plan.widthMm;
  drawPosterBase(ctx, plan, { k, themeKey, title, subtitle });
  for (const cell of plan.cells) drawPosterCell(ctx, cell, images(cell.photo.id, cell), { k, themeKey });
}

/* ---------- Decoding ---------- */

const makeCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

/**
 * A turned, scaled copy of a decoded bitmap: `scale` of its (turned) size, never enlarged.
 * Returns { main, width, height } ready for drawPosterCell.
 */
export function scaledPhoto(bitmap, rotate = 0, scale = 1) {
  const s = Math.min(1, scale);
  const drawWidth = Math.max(1, Math.round(bitmap.width * s));
  const drawHeight = Math.max(1, Math.round(bitmap.height * s));
  const quarter = rotate === 90 || rotate === 270;
  const width = quarter ? drawHeight : drawWidth;
  const height = quarter ? drawWidth : drawHeight;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(width / 2, height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(bitmap, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  return { main: canvas, width, height };
}

/** Bitmap size after turning. */
export const turnedSize = (bitmap, rotate = 0) => (rotate === 90 || rotate === 270 ? { width: bitmap.height, height: bitmap.width } : { width: bitmap.width, height: bitmap.height });
