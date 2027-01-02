/**
 * Pure helpers for the photo editor: the edit state, crop / straighten geometry, the colour pipeline
 * (a canvas filter string, with a pixel fallback for browsers without canvas filters) and the renderer
 * that turns a source image + edit into a canvas, at any scale (fast preview or full-size export).
 *
 * Geometry model: the source is the photo as the site shows it (photo.rotate already applied).
 * `quarter` extra 90° turns and `flipH` give the "frame" (W × H). `straighten` rotates the picture
 * inside that frame, zoomed just enough that no empty corners show. `crop` is a rectangle in the frame,
 * normalised to 0…1 (null = the whole frame).
 */

export const MAX_SOURCE_EDGE = 4096;
export const WORKING_EDGE = 1600;
export const JPEG_QUALITY = 0.92;
export const STRAIGHTEN_LIMIT = 15;

export const DEFAULT_EDIT = Object.freeze({
  quarter: 0, // extra clockwise 90° turns, 0…3
  flipH: false,
  straighten: 0, // degrees, −15…+15
  aspect: 'free',
  crop: null, // { x, y, w, h } in 0…1 of the frame, or null for all of it
  brightness: 0, // −100…100
  contrast: 0,
  saturation: 0,
  warmth: 0,
  vignette: 0, // 0…100
  filter: 'none',
  intensity: 100, // 0…100
});

export const ASPECTS = [
  { key: 'free', label: 'Free', ratio: null },
  { key: 'original', label: 'Original', ratio: 'original' },
  { key: '1:1', label: 'Square', short: '1:1', ratio: 1 },
  { key: '4:5', label: '4:5', ratio: 4 / 5 },
  { key: '3:2', label: '3:2', ratio: 3 / 2 },
  { key: '16:9', label: '16:9', ratio: 16 / 9 },
  { key: '9:16', label: '9:16', ratio: 9 / 16 },
];

/** Filter looks: CSS-filter amounts (reached at 100% intensity), plus an optional colour tint, lifted blacks and vignette. */
export const FILTERS = [
  { key: 'none', label: 'None', ops: {} },
  { key: 'vivid', label: 'Vivid', ops: { brightness: 1.03, contrast: 1.12, saturate: 1.45 } },
  { key: 'warm', label: 'Warm', ops: { brightness: 1.03, saturate: 1.12, sepia: 0.15 }, tint: ['rgb(255,150,60)', 0.22] },
  { key: 'cool', label: 'Cool', ops: { brightness: 1.02, saturate: 0.95, hue: -6 }, tint: ['rgb(70,140,255)', 0.22] },
  { key: 'bw', label: 'B&W', ops: { contrast: 1.12, grayscale: 1 } },
  { key: 'vintage', label: 'Vintage', ops: { brightness: 1.05, contrast: 0.9, saturate: 0.85, sepia: 0.45 }, lift: 26, vignette: 35 },
  { key: 'fade', label: 'Fade', ops: { brightness: 1.06, contrast: 0.82, saturate: 0.75 }, lift: 40 },
  { key: 'drama', label: 'Drama', ops: { brightness: 0.93, contrast: 1.4, saturate: 0.8 }, vignette: 45 },
];
const FILTER_MAP = new Map(FILTERS.map((filter) => [filter.key, filter]));

const IDENTITY = { brightness: 1, contrast: 1, saturate: 1, sepia: 0, grayscale: 0, hue: 0 };
const OP_ORDER = ['brightness', 'contrast', 'saturate', 'sepia', 'grayscale', 'hue'];
const FULL = Object.freeze({ x: 0, y: 0, w: 1, h: 1 });

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (a, b, t) => a + (b - a) * t;

// ---- Geometry ----------------------------------------------------------------------------------

const normQuarter = (quarter) => (((quarter || 0) % 4) + 4) % 4;

/** The frame size (after the extra quarter turns) for a source of sw × sh. */
export function frameSize(sw, sh, quarter) {
  return normQuarter(quarter) % 2 ? { width: sh, height: sw } : { width: sw, height: sh };
}

/** How much a W × H picture turned by `degrees` must grow to still cover the W × H frame. */
export function straightenZoom(width, height, degrees) {
  const angle = (Math.abs(degrees || 0) * Math.PI) / 180;
  if (!angle) return 1;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return Math.max((width * cos + height * sin) / width, (width * sin + height * cos) / height);
}

/** The ratio (width / height) an aspect preset asks for, or null for free. */
export function aspectRatioFor(key, width, height) {
  const preset = ASPECTS.find((item) => item.key === key);
  if (!preset || preset.ratio === null) return null;
  return preset.ratio === 'original' ? width / height : preset.ratio;
}

/** The largest centred crop (normalised) of the given ratio inside a W × H frame; null ratio = everything. */
export function fitAspect(ratio, width, height) {
  if (!ratio) return { ...FULL };
  let w = width;
  let h = w / ratio;
  if (h > height) {
    h = height;
    w = h * ratio;
  }
  return { x: (width - w) / 2 / width, y: (height - h) / 2 / height, w: w / width, h: h / height };
}

export const toPx = (rect, width, height) => {
  const r = rect || FULL;
  return { x: r.x * width, y: r.y * height, w: r.w * width, h: r.h * height };
};
export const toNorm = (rect, width, height) => ({ x: rect.x / width, y: rect.y / height, w: rect.w / width, h: rect.h / height });

/** Move a crop (frame pixels) by dx, dy, kept inside the frame. */
export function moveRect(start, dx, dy, width, height) {
  return { ...start, x: clamp(start.x + dx, 0, width - start.w), y: clamp(start.y + dy, 0, height - start.h) };
}

/**
 * Resize a crop (frame pixels) by dragging one corner ('nw' | 'ne' | 'sw' | 'se') by dx, dy.
 * The opposite corner stays put; a ratio (width / height) is kept if given; the crop stays inside the frame.
 */
export function resizeRect(start, corner, dx, dy, ratio, width, height, minSize = 24) {
  const left = corner.includes('w');
  const top = corner.includes('n');
  const ax = left ? start.x + start.w : start.x;
  const ay = top ? start.y + start.h : start.y;
  const mx = clamp((left ? start.x : start.x + start.w) + dx, 0, width);
  const my = clamp((top ? start.y : start.y + start.h) + dy, 0, height);
  const maxW = left ? ax : width - ax;
  const maxH = top ? ay : height - ay;
  let w = clamp(left ? ax - mx : mx - ax, Math.min(minSize, maxW), maxW);
  let h = clamp(top ? ay - my : my - ay, Math.min(minSize, maxH), maxH);
  if (ratio) {
    // Follow whichever side the pointer pulled further, then shrink to fit the room available.
    if (w / h > ratio) h = w / ratio;
    else w = h * ratio;
    const fit = Math.min(1, maxW / w, maxH / h);
    w *= fit;
    h *= fit;
    if (Math.min(w, h) < minSize) {
      const grow = Math.min(minSize / Math.min(w, h), maxW / w, maxH / h);
      w *= grow;
      h *= grow;
    }
  }
  return { x: left ? ax - w : ax, y: top ? ay - h : ay, w, h };
}

/** A normalised crop turned with the picture: clockwise (dir = 1) or counter-clockwise (dir = −1). */
export function turnRect(rect, dir) {
  if (!rect) return null;
  return dir > 0 ? { x: 1 - (rect.y + rect.h), y: rect.x, w: rect.h, h: rect.w } : { x: rect.y, y: 1 - (rect.x + rect.w), w: rect.h, h: rect.w };
}

/** A normalised crop mirrored left ↔ right. */
export const mirrorRect = (rect) => (rect ? { ...rect, x: 1 - rect.x - rect.w } : null);

const isFull = (rect) => !rect || (rect.x < 0.0005 && rect.y < 0.0005 && rect.w > 0.999 && rect.h > 0.999);

/** The rendered size at scale 1 for a source of sw × sh. */
export function outputSize(sw, sh, edit, { crop = true } = {}) {
  const frame = frameSize(sw, sh, edit.quarter);
  const rect = crop && edit.crop ? edit.crop : FULL;
  return { width: Math.max(1, Math.round(rect.w * frame.width)), height: Math.max(1, Math.round(rect.h * frame.height)) };
}

// ---- State helpers -----------------------------------------------------------------------------

/** Which groups of the edit differ from the original photo. */
export function changedGroups(edit) {
  return {
    crop: !isFull(edit.crop),
    rotate: normQuarter(edit.quarter) !== 0 || edit.flipH || Math.abs(edit.straighten) > 0.001,
    adjust: ['brightness', 'contrast', 'saturation', 'warmth', 'vignette'].some((key) => edit[key] !== 0),
    filter: edit.filter !== 'none' && edit.intensity > 0,
  };
}

export const isEdited = (edit) => Object.values(changedGroups(edit)).some(Boolean);

/** A stable key of what the output would look like (to tell whether it's been saved since). */
export function editKey(edit) {
  const g = changedGroups(edit);
  return JSON.stringify([
    normQuarter(edit.quarter),
    edit.flipH,
    Math.round(edit.straighten * 100),
    g.crop ? [edit.crop.x, edit.crop.y, edit.crop.w, edit.crop.h].map((v) => Math.round(v * 10000)) : 0,
    edit.brightness,
    edit.contrast,
    edit.saturation,
    edit.warmth,
    edit.vignette,
    g.filter ? [edit.filter, edit.intensity] : 0,
  ]);
}

/** "IMG_1234.HEIC" → "IMG_1234 (edited).jpg" */
export function editedFileName(photo) {
  const raw = String(photo?.name || photo?.title || 'Photo').replace(/\.[a-z0-9]{2,5}$/i, '');
  const safe = raw.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Photo';
  return `${safe} (edited).jpg`;
}

// ---- Colour ------------------------------------------------------------------------------------

/** The colour steps for an edit: filter ops (in order), tints, lifted blacks (0…255) and vignette (0…1). */
export function colorParams(edit) {
  const ops = [
    ['brightness', 1 + (edit.brightness / 100) * 0.4],
    ['contrast', 1 + (edit.contrast / 100) * 0.5],
    ['saturate', Math.max(0, 1 + edit.saturation / 100)],
  ];
  const look = FILTER_MAP.get(edit.filter);
  const t = look ? clamp(edit.intensity / 100, 0, 1) : 0;
  if (look && t > 0) {
    for (const name of OP_ORDER) {
      if (look.ops[name] !== undefined) ops.push([name, lerp(IDENTITY[name], look.ops[name], t)]);
    }
  }
  const tints = [];
  if (edit.warmth > 0) tints.push(['rgb(255,145,40)', (edit.warmth / 100) * 0.35]);
  if (edit.warmth < 0) tints.push(['rgb(40,130,255)', (-edit.warmth / 100) * 0.35]);
  if (look?.tint && t > 0) tints.push([look.tint[0], look.tint[1] * t]);
  const filterVignette = ((look?.vignette || 0) / 100) * t;
  return {
    ops: ops.filter(([name, value]) => Math.abs(value - IDENTITY[name]) > 0.001),
    tints,
    lift: Math.round((look?.lift || 0) * t),
    vignette: 1 - (1 - edit.vignette / 100) * (1 - filterVignette),
  };
}

/** The ops as a CSS / canvas filter string ('none' if there are none). */
export function buildFilterString(ops) {
  if (!ops.length) return 'none';
  return ops.map(([name, value]) => (name === 'hue' ? `hue-rotate(${+value.toFixed(3)}deg)` : `${name}(${+value.toFixed(4)})`)).join(' ');
}

/** The 3 × 4 colour matrix (values 0…1) of one filter op, as defined by the Filter Effects spec. */
function opMatrix(name, v) {
  switch (name) {
    case 'brightness':
      return [v, 0, 0, 0, 0, v, 0, 0, 0, 0, v, 0];
    case 'contrast': {
      const o = 0.5 * (1 - v);
      return [v, 0, 0, o, 0, v, 0, o, 0, 0, v, o];
    }
    case 'saturate':
      return [0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v, 0, 0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v, 0, 0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v, 0];
    case 'grayscale': {
      const s = 1 - clamp(v, 0, 1);
      return [0.2126 + 0.7874 * s, 0.7152 - 0.7152 * s, 0.0722 - 0.0722 * s, 0, 0.2126 - 0.2126 * s, 0.7152 + 0.2848 * s, 0.0722 - 0.0722 * s, 0, 0.2126 - 0.2126 * s, 0.7152 - 0.7152 * s, 0.0722 + 0.9278 * s, 0];
    }
    case 'sepia': {
      const s = 1 - clamp(v, 0, 1);
      return [0.393 + 0.607 * s, 0.769 - 0.769 * s, 0.189 - 0.189 * s, 0, 0.349 - 0.349 * s, 0.686 + 0.314 * s, 0.168 - 0.168 * s, 0, 0.272 - 0.272 * s, 0.534 - 0.534 * s, 0.131 + 0.869 * s, 0];
    }
    case 'hue': {
      const a = (v * Math.PI) / 180;
      const c = Math.cos(a);
      const s = Math.sin(a);
      return [
        0.213 + 0.787 * c - 0.213 * s, 0.715 - 0.715 * c - 0.715 * s, 0.072 - 0.072 * c + 0.928 * s, 0,
        0.213 - 0.213 * c + 0.143 * s, 0.715 + 0.285 * c + 0.14 * s, 0.072 - 0.072 * c - 0.283 * s, 0,
        0.213 - 0.213 * c - 0.787 * s, 0.715 - 0.715 * c + 0.715 * s, 0.072 + 0.928 * c + 0.072 * s, 0,
      ];
    }
    default:
      return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  }
}

/** All ops folded into one affine colour matrix (applied first to last). */
export function composeMatrix(ops) {
  let m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  for (const [name, value] of ops) {
    const n = opMatrix(name, value);
    const next = new Array(12);
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        let sum = col === 3 ? n[row * 4 + 3] : 0;
        for (let k = 0; k < 3; k += 1) sum += n[row * 4 + k] * m[k * 4 + col];
        next[row * 4 + col] = sum;
      }
    }
    m = next;
  }
  return m;
}

/** Apply a colour matrix to RGBA pixels in place (the fallback when canvas filters aren't supported). */
export function applyMatrixToPixels(data, m) {
  const o0 = m[3] * 255;
  const o1 = m[7] * 255;
  const o2 = m[11] * 255;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    data[i] = m[0] * r + m[1] * g + m[2] * b + o0;
    data[i + 1] = m[4] * r + m[5] * g + m[6] * b + o1;
    data[i + 2] = m[8] * r + m[9] * g + m[10] * b + o2;
  }
  return data;
}

/**
 * "Auto enhance" from RGBA pixels (a small downscaled copy): stretch the tones (auto-levels / contrast),
 * bring the average brightness to a comfortable level, and add a little saturation.
 * Returns slider values for brightness, contrast and saturation.
 */
export function autoEnhance(data) {
  const hist = new Uint32Array(256);
  let count = 0;
  let lumaSum = 0;
  let satSum = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    hist[luma] += 1;
    lumaSum += luma;
    const max = Math.max(r, g, b);
    satSum += max ? (max - Math.min(r, g, b)) / max : 0;
    count += 1;
  }
  if (!count) return { brightness: 0, contrast: 0, saturation: 0 };
  const percentile = (p) => {
    const target = count * p;
    let seen = 0;
    for (let v = 0; v < 256; v += 1) {
      seen += hist[v];
      if (seen >= target) return v;
    }
    return 255;
  };
  const lo = percentile(0.005);
  const hi = percentile(0.995);
  const mean = lumaSum / count;
  const sat = satSum / count;

  // Contrast: stretch the used range towards the full range (gently, capped).
  const factor = clamp(235 / Math.max(hi - lo, 1), 1, 1.5);
  const contrastFactor = 1 + (factor - 1) * 0.8;
  // Brightness (applied before contrast): aim the average at ~125 after the contrast stretch.
  const wantBeforeContrast = 127.5 + (125 - 127.5) / contrastFactor;
  let brightnessFactor = clamp(wantBeforeContrast / Math.max(mean, 1), 0.85, 1.25);
  brightnessFactor = 1 + (brightnessFactor - 1) * 0.6;
  const saturation = sat < 0.15 ? 18 : sat < 0.3 ? 12 : 6;
  return {
    brightness: Math.round(clamp(((brightnessFactor - 1) / 0.4) * 100, -50, 60)),
    contrast: Math.round(clamp(((contrastFactor - 1) / 0.5) * 100, 0, 60)),
    saturation,
  };
}

// ---- Canvas ------------------------------------------------------------------------------------

export function makeCanvas(width, height) {
  if (typeof document !== 'undefined') return Object.assign(document.createElement('canvas'), { width, height });
  return new OffscreenCanvas(width, height);
}

let filterSupport = null;
export function canvasFilterSupported() {
  if (filterSupport === null) {
    try {
      const ctx = makeCanvas(1, 1).getContext('2d');
      ctx.filter = 'blur(1px)';
      filterSupport = ctx.filter === 'blur(1px)';
    } catch {
      filterSupport = false;
    }
  }
  return filterSupport;
}

/** The photo as the site shows it: turned by `rotate` (0/90/180/270) and no bigger than `maxEdge`. */
export function orientSource(image, rotate = 0, maxEdge = MAX_SOURCE_EDGE) {
  const iw = image.width || image.naturalWidth;
  const ih = image.height || image.naturalHeight;
  const scale = Math.min(1, maxEdge / Math.max(iw, ih));
  const dw = Math.max(1, Math.round(iw * scale));
  const dh = Math.max(1, Math.round(ih * scale));
  const quarter = (((Math.round(rotate / 90) % 4) + 4) % 4) % 2 === 1;
  const canvas = makeCanvas(quarter ? dh : dw, quarter ? dw : dh);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(image, -dw / 2, -dh / 2, dw, dh);
  return canvas;
}

/** A smaller copy (halving in steps, so it stays sharp). */
export function downscale(source, maxEdge) {
  let current = source;
  let w = source.width;
  let h = source.height;
  const target = Math.min(1, maxEdge / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * target));
  const th = Math.max(1, Math.round(h * target));
  while (w / 2 > tw && h / 2 > th) {
    w = Math.round(w / 2);
    h = Math.round(h / 2);
    const step = makeCanvas(w, h);
    const ctx = step.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(current, 0, 0, w, h);
    current = step;
  }
  const out = makeCanvas(tw, th);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(current, 0, 0, tw, th);
  return out;
}

/**
 * Render `edit` of `source` (the oriented photo, or a downscaled copy of it) at `scale`.
 * `crop: false` renders the whole frame (used while cropping); `color: false` skips the colour steps.
 * Draws into `target` if given (resizing it), otherwise into a new canvas, which is returned.
 */
export function renderEdited(source, edit, { scale = 1, crop = true, color = true, target = null } = {}) {
  const sw = source.width;
  const sh = source.height;
  const quarter = normQuarter(edit.quarter);
  const { width: W, height: H } = frameSize(sw, sh, quarter);
  const rect = crop && edit.crop ? edit.crop : FULL;
  const outW = Math.max(1, Math.round(rect.w * W * scale));
  const outH = Math.max(1, Math.round(rect.h * H * scale));
  const canvas = target || makeCanvas(outW, outH);
  if (canvas.width !== outW) canvas.width = outW;
  if (canvas.height !== outH) canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, outW, outH);

  const params = color ? colorParams(edit) : null;
  const filterString = params ? buildFilterString(params.ops) : 'none';
  const cssFilter = filterString !== 'none' && canvasFilterSupported();
  const zoom = straightenZoom(W, H, edit.straighten) * (edit.straighten ? 1.003 : 1);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (cssFilter) ctx.filter = filterString;
  // frame pixels → output pixels, then turn the picture about the frame's centre
  const sx = (outW / (rect.w * W)) || scale;
  const sy = (outH / (rect.h * H)) || scale;
  ctx.setTransform(sx, 0, 0, sy, -rect.x * W * sx, -rect.y * H * sy);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(((edit.straighten || 0) * Math.PI) / 180);
  ctx.scale(zoom * (edit.flipH ? -1 : 1), zoom);
  ctx.rotate((quarter * Math.PI) / 2);
  ctx.drawImage(source, -sw / 2, -sh / 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = 'none';

  if (params) {
    if (filterString !== 'none' && !cssFilter) {
      const pixels = ctx.getImageData(0, 0, outW, outH);
      applyMatrixToPixels(pixels.data, composeMatrix(params.ops));
      ctx.putImageData(pixels, 0, 0);
    }
    for (const [colour, alpha] of params.tints) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.globalAlpha = 1;
    if (params.lift > 0) {
      ctx.globalCompositeOperation = 'lighten';
      ctx.fillStyle = `rgb(${params.lift},${params.lift},${params.lift})`;
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.globalCompositeOperation = 'source-over';
    if (params.vignette > 0.001) {
      const outer = Math.hypot(outW, outH) / 2;
      const gradient = ctx.createRadialGradient(outW / 2, outH / 2, outer * 0.42, outW / 2, outH / 2, outer);
      gradient.addColorStop(0, 'rgba(0,0,0,0)');
      gradient.addColorStop(1, `rgba(0,0,0,${(0.78 * params.vignette).toFixed(3)})`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, outW, outH);
    }
  }
  return canvas;
}

export function canvasToBlob(canvas, type = 'image/jpeg', quality = JPEG_QUALITY) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image couldn’t be encoded.'))), type, quality);
  });
}
