/**
 * Draws a photo collage onto a canvas. Every size is relative to the canvas, so the same
 * settings give the same picture at preview size and at export size.
 *
 * images: [{ main, width, height }] (from the video ImageStore, already colour-graded and turned)
 */

export const LAYOUTS = [
  { key: 'grid', name: 'Grid', hint: 'Clean rows with even gaps' },
  { key: 'polaroid', name: 'Polaroid', hint: 'Prints scattered on a table' },
  { key: 'filmstrip', name: 'Filmstrip', hint: 'Frames on a strip of film' },
  { key: 'story', name: 'Story', hint: 'One big photo, the rest below' },
];

export const SHAPES = {
  square: { label: 'Square', width: 1080, height: 1080 },
  portrait: { label: 'Portrait 4:5', width: 1080, height: 1350 },
  story: { label: 'Story 9:16', width: 1080, height: 1920 },
  landscape: { label: 'Landscape 3:2', width: 1620, height: 1080 },
};

export const BACKGROUNDS = [
  { key: 'white', color: '#ffffff', ink: '#1c1917' },
  { key: 'cream', color: '#f4ecdf', ink: '#3b2f25' },
  { key: 'blush', color: '#f6dfe1', ink: '#4a2a31' },
  { key: 'sage', color: '#dfe7dc', ink: '#26352a' },
  { key: 'black', color: '#141211', ink: '#f5f0ea' },
];

export const MAX_COLLAGE_PHOTOS = 9;

/** Small seeded random generator: the same shuffle number always gives the same collage. */
function seeded(seed) {
  let value = (seed * 2654435761) >>> 0 || 1;
  return () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return ((value >>> 0) % 100000) / 100000;
  };
}

/** Row patterns for n photos; the shuffle number picks a variant. */
const ROW_PATTERNS = {
  1: [[1]],
  2: [[2], [1, 1]],
  3: [[1, 2], [2, 1], [3]],
  4: [[2, 2], [1, 3], [3, 1]],
  5: [[2, 3], [3, 2], [1, 2, 2]],
  6: [[3, 3], [2, 2, 2], [1, 2, 3]],
  7: [[2, 3, 2], [3, 1, 3], [1, 3, 3]],
  8: [[3, 2, 3], [2, 3, 3], [2, 2, 2, 2]],
  9: [[3, 3, 3], [2, 3, 4], [4, 1, 4]],
};

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Draw an image filling the box (cropping the overflow), optionally with rounded corners. */
function drawCover(ctx, image, x, y, w, h, radius = 0) {
  ctx.save();
  if (radius > 0) {
    roundRect(ctx, x, y, w, h, radius);
    ctx.clip();
  } else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
  }
  if (image) {
    const scale = Math.max(w / image.width, h / image.height);
    const dw = image.width * scale;
    const dh = image.height * scale;
    ctx.drawImage(image.main, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = 'rgba(128,128,128,0.2)';
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

function fitText(ctx, text, maxWidth, size, font) {
  let current = size;
  ctx.font = font(current);
  while (current > 10 && ctx.measureText(text).width > maxWidth) {
    current *= 0.92;
    ctx.font = font(current);
  }
  return current;
}

const serif = (weight = 600, italic = true) => (size) => `${italic ? 'italic ' : ''}${weight} ${Math.round(size)}px "Cormorant Garamond", Georgia, serif`;
const sans = (weight = 600) => (size) => `${weight} ${Math.round(size)}px Inter, system-ui, sans-serif`;

function drawTitle(ctx, text, x, y, maxWidth, size, color, { align = 'center', font = serif() } = {}) {
  if (!text) return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  fitText(ctx, text, maxWidth, size, font);
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawGrid(ctx, W, H, images, { gap, title, ink, shuffle }) {
  const unit = Math.min(W, H);
  const outer = gap;
  const titleBand = title ? unit * 0.13 : 0;
  const patterns = ROW_PATTERNS[images.length] || ROW_PATTERNS[9];
  let rows = patterns[shuffle % patterns.length];
  // Wide canvases read better with columns than rows: transpose the pattern.
  const wide = W > H * 1.15;
  const areaX = outer;
  const areaY = outer;
  const areaW = W - outer * 2;
  const areaH = H - outer * 2 - titleBand;
  const radius = gap > 0 ? Math.min(gap * 0.7, unit * 0.025) : 0;
  let index = 0;
  if (wide) {
    const columnWidth = (areaW - gap * (rows.length - 1)) / rows.length;
    rows.forEach((count, c) => {
      const cellHeight = (areaH - gap * (count - 1)) / count;
      for (let r = 0; r < count; r += 1) {
        drawCover(ctx, images[index++], areaX + c * (columnWidth + gap), areaY + r * (cellHeight + gap), columnWidth, cellHeight, radius);
      }
    });
  } else {
    // Rows with one photo get more height.
    const weights = rows.map((count) => (count === 1 ? 1.5 : 1));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const free = areaH - gap * (rows.length - 1);
    let y = areaY;
    rows.forEach((count, r) => {
      const rowHeight = (free * weights[r]) / totalWeight;
      const cellWidth = (areaW - gap * (count - 1)) / count;
      for (let c = 0; c < count; c += 1) drawCover(ctx, images[index++], areaX + c * (cellWidth + gap), y, cellWidth, rowHeight, radius);
      y += rowHeight + gap;
    });
  }
  if (title) drawTitle(ctx, title, W / 2, H - outer - titleBand / 2, W * 0.86, unit * 0.075, ink);
}

function drawPolaroids(ctx, W, H, images, { title, ink, shuffle }) {
  const unit = Math.min(W, H);
  const random = seeded(shuffle + 7);
  const n = images.length;
  const columns = n <= 2 ? n : n <= 4 ? 2 : 3;
  const rows = Math.ceil(n / columns);
  const titleBand = title ? unit * 0.12 : 0;
  const cellW = W / columns;
  const cellH = (H - titleBand) / rows;
  const size = Math.min(cellW, cellH / 1.18) * (n === 1 ? 0.78 : 0.9);
  const border = size * 0.06;
  const bottom = size * 0.2;
  images.forEach((image, i) => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, n - row * columns);
    const offset = (columns - inRow) * cellW * 0.5; // centre a short last row
    const cx = offset + (i % columns) * cellW + cellW / 2 + (random() - 0.5) * cellW * 0.12;
    const cy = titleBand * 0.2 + row * cellH + cellH / 2 + (random() - 0.5) * cellH * 0.1;
    const angle = ((random() - 0.5) * 14 * Math.PI) / 180;
    const frameW = size;
    const frameH = size + bottom - border;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = unit * 0.03;
    ctx.shadowOffsetY = unit * 0.01;
    ctx.fillStyle = '#fbfaf7';
    ctx.fillRect(-frameW / 2, -frameH / 2, frameW, frameH);
    ctx.shadowColor = 'transparent';
    drawCover(ctx, image, -frameW / 2 + border, -frameH / 2 + border, frameW - border * 2, frameW - border * 2);
    // A little tape strip on some prints.
    if (random() > 0.45) {
      ctx.rotate((random() - 0.5) * 0.3);
      ctx.fillStyle = 'rgba(255,248,220,0.7)';
      ctx.fillRect(-frameW * 0.14, -frameH / 2 - unit * 0.012, frameW * 0.28, unit * 0.04);
    }
    ctx.restore();
  });
  if (title) drawTitle(ctx, title, W / 2, H - titleBand * 0.6, W * 0.86, unit * 0.08, ink);
}

function drawFilmstrip(ctx, W, H, images, { title, ink, shuffle }) {
  const unit = Math.min(W, H);
  const vertical = H >= W;
  const n = images.length;
  const titleBand = title ? unit * 0.11 : 0;
  const stripThickness = vertical ? Math.min(W * 0.62, (H - titleBand) * 0.9) : Math.min(H * 0.62, W * 0.9);
  const along = vertical ? H - titleBand - unit * 0.08 : W - unit * 0.08;
  const tilt = ((shuffle % 3) - 1) * 0.025;
  ctx.save();
  ctx.translate(W / 2, (H - titleBand) / 2);
  ctx.rotate(tilt);
  if (!vertical) ctx.rotate(0);
  const length = along;
  const thick = stripThickness;
  const sw = vertical ? thick : length;
  const sh = vertical ? length : thick;
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = unit * 0.03;
  ctx.fillStyle = '#161412';
  ctx.fillRect(-sw / 2, -sh / 2, sw, sh);
  ctx.shadowColor = 'transparent';
  // Sprocket holes along both edges.
  const margin = thick * 0.11;
  const hole = thick * 0.045;
  const step = hole * 2.2;
  ctx.fillStyle = '#efe9e1';
  for (let p = -length / 2 + step / 2; p < length / 2 - hole; p += step) {
    for (const side of [-1, 1]) {
      const edge = side * (thick / 2 - margin / 2);
      if (vertical) roundRect(ctx, edge - hole / 2, p, hole, hole * 1.3, hole * 0.25);
      else roundRect(ctx, p, edge - hole / 2, hole * 1.3, hole, hole * 0.25);
      ctx.fill();
    }
  }
  const frameGap = thick * 0.04;
  const frameLength = (length - frameGap * (n + 1)) / n;
  const frameThick = thick - margin * 2;
  images.forEach((image, i) => {
    const p = -length / 2 + frameGap + i * (frameLength + frameGap);
    if (vertical) drawCover(ctx, image, -frameThick / 2, p, frameThick, frameLength, thick * 0.01);
    else drawCover(ctx, image, p, -frameThick / 2, frameLength, frameThick, thick * 0.01);
  });
  ctx.restore();
  if (title) drawTitle(ctx, title.toUpperCase(), W / 2, H - titleBand * 0.55, W * 0.86, unit * 0.045, ink, { font: sans(600) });
}

function drawStory(ctx, W, H, images, { gap, title, ink, subtitle }) {
  const unit = Math.min(W, H);
  const pad = Math.max(gap, unit * 0.04);
  const radius = unit * 0.03;
  const [hero, ...rest] = images;
  const titleSize = unit * 0.085;
  const heroH = rest.length ? (H - pad * 2) * 0.56 : H - pad * 2 - (title ? titleSize * 2.2 : 0);
  drawCover(ctx, hero, pad, pad, W - pad * 2, heroH, radius);
  let y = pad + heroH;
  if (title) {
    drawTitle(ctx, title, W / 2, y + titleSize * 0.95, W - pad * 2, titleSize, ink);
    if (subtitle) drawTitle(ctx, subtitle.toUpperCase(), W / 2, y + titleSize * 1.75, W - pad * 2, unit * 0.028, ink, { font: sans(600) });
    y += titleSize * 2.3;
  } else y += pad;
  if (!rest.length) return;
  const columns = rest.length <= 2 ? rest.length : rest.length <= 4 ? 2 : rest.length <= 6 ? 3 : 4;
  const rows = Math.ceil(rest.length / columns);
  const small = Math.max(gap, unit * 0.02);
  const areaH = H - pad - y;
  const cellW = (W - pad * 2 - small * (columns - 1)) / columns;
  const cellH = (areaH - small * (rows - 1)) / rows;
  rest.forEach((image, i) => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, rest.length - row * columns);
    const rowW = inRow * cellW + (inRow - 1) * small;
    const x0 = (W - rowW) / 2;
    drawCover(ctx, image, x0 + (i % columns) * (cellW + small), y + row * (cellH + small), cellW, cellH, radius * 0.6);
  });
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} options { layout, width, height, images, background, gap (0–1), title, subtitle, shuffle }
 */
export function drawCollage(ctx, { layout, width: W, height: H, images, background, gap = 0.4, title = '', subtitle = '', shuffle = 0 }) {
  const unit = Math.min(W, H);
  ctx.save();
  ctx.fillStyle = background.color;
  ctx.fillRect(0, 0, W, H);
  // Paper grain on light backgrounds for the print-like layouts.
  if (layout === 'polaroid') {
    const random = seeded(3);
    ctx.fillStyle = background.key === 'black' ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)';
    for (let i = 0; i < 1400; i += 1) ctx.fillRect(random() * W, random() * H, unit * 0.003, unit * 0.003);
  }
  const options = { gap: gap * unit * 0.045, title: title.trim(), subtitle, ink: background.ink, shuffle };
  const ordered = shuffle ? rotateList(images, shuffle) : images;
  if (layout === 'polaroid') drawPolaroids(ctx, W, H, ordered, options);
  else if (layout === 'filmstrip') drawFilmstrip(ctx, W, H, ordered, options);
  else if (layout === 'story') drawStory(ctx, W, H, ordered, options);
  else drawGrid(ctx, W, H, ordered, options);
  ctx.restore();
}

/** Each shuffle moves a different photo to the front. */
function rotateList(list, shuffle) {
  if (list.length < 2) return list;
  const k = shuffle % list.length;
  return [...list.slice(k), ...list.slice(0, k)];
}
