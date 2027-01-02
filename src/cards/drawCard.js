/**
 * Greeting cards drawn on a canvas: a photo in a frame, a headline, a short message and a "from" line,
 * with decorations drawn procedurally for each design. Sizes are relative to the canvas, so the same
 * settings give the same card at swatch size, preview size and export size.
 *
 * Decorations that sit near the photo are drawn *behind* its frame (the photo covers whatever overlaps),
 * and loose decorations drawn in front are scattered only where there is no photo and no text, so a
 * card never puts confetti on someone's face.
 *
 * image: { main, width, height } from the video ImageStore (already turned upright).
 */

const TAU = Math.PI * 2;

export const CARD_SHAPES = {
  square: { label: 'Square', width: 1080, height: 1080 },
  portrait: { label: 'Portrait', width: 1080, height: 1350 },
  story: { label: 'Story', width: 1080, height: 1920 },
};

export const MESSAGE_LIMIT = 120;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 2.5;

// ---- small helpers ----------------------------------------------------------------------------

function seeded(seed) {
  let value = (seed * 2654435761) >>> 0 || 1;
  return () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return ((value >>> 0) % 100000) / 100000;
  };
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const serif = (weight = 600, italic = true) => (size) => `${italic ? 'italic ' : ''}${weight} ${Math.round(size)}px "Cormorant Garamond", Georgia, serif`;
const sans = (weight = 500) => (size) => `${weight} ${Math.round(size)}px Inter, system-ui, sans-serif`;

function setTracking(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

function fitFont(ctx, text, maxWidth, size, font) {
  let current = size;
  ctx.font = font(current);
  while (current > 10 && ctx.measureText(text).width > maxWidth) {
    current *= 0.94;
    ctx.font = font(current);
  }
  return current;
}

/** Wrap words into at most maxLines lines; the last line gets an ellipsis if the text doesn't fit. */
function wrapLines(ctx, text, maxWidth, maxLines) {
  const lines = [];
  const paragraphs = text.trim().split(/\n+/);
  let overflow = false;
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (!line || ctx.measureText(test).width <= maxWidth) line = test;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  if (lines.length > maxLines) {
    overflow = true;
    lines.length = maxLines;
  }
  if (overflow) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1).trimEnd();
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

/** "Priya" → "— from Priya"; "Love, Priya" / "from Priya" keep their own wording. */
export function formatFrom(from) {
  const text = (from || '').trim().replace(/^[—–-]+\s*/, '');
  if (!text) return '';
  if (/^(from|love|with|xo|yours|hugs|best|cheers|regards)\b/i.test(text)) return `— ${text}`;
  return `— from ${text}`;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** A pointed (Islamic-style) arch: two arcs meeting at the top, squashed to fit short frames. */
function pointedArchPath(ctx, x, y, w, h) {
  const R = 0.8 * w;
  const naturalRise = Math.sqrt(R * R - (R - w / 2) ** 2);
  const rise = Math.min(naturalRise, h * 0.5);
  const squash = rise / naturalRise;
  const spring = y + rise;
  const theta = Math.atan2(naturalRise, R - w / 2);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, spring);
  ctx.save();
  ctx.translate(0, spring);
  ctx.scale(1, squash);
  ctx.arc(x + R, 0, R, Math.PI, Math.PI + theta, false);
  ctx.arc(x + w - R, 0, R, TAU - theta, TAU, false);
  ctx.restore();
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

/** The outline of the photo's frame, grown outwards by `grow` (for mats and border lines). */
function framePath(ctx, kind, frame, unit, grow = 0) {
  const x = frame.x - grow;
  const y = frame.y - grow;
  const w = frame.w + grow * 2;
  const h = frame.h + grow * 2;
  if (kind === 'rounded') roundRectPath(ctx, x, y, w, h, unit * 0.032 + grow);
  else if (kind === 'soft') roundRectPath(ctx, x, y, w, h, unit * 0.012 + grow);
  else if (kind === 'oval') {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, TAU);
  } else if (kind === 'arch') {
    const ry = Math.min(w / 2, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + ry);
    ctx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, Math.PI, TAU, false);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else if (kind === 'pointed') pointedArchPath(ctx, x, y, w, h);
  else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
  }
}

function goldFill(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#a27430');
  g.addColorStop(0.32, '#f1d999');
  g.addColorStop(0.58, '#c89e4f');
  g.addColorStop(0.82, '#f6e4ab');
  g.addColorStop(1, '#94692a');
  return g;
}

function verticalGradient(ctx, H, top, bottom) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  return g;
}

function hits(x, y, r, box) {
  return box && x > box.x - r && x < box.x + box.w + r && y > box.y - r && y < box.y + box.h + r;
}

/** Random spots away from the photo and the text (and inside the canvas). */
function scatter(info, count, { min, max, pad = 0, tries = 30, region }) {
  const { W, H, outer, textBox, random } = info;
  const spots = [];
  for (let i = 0; i < count; i += 1) {
    for (let k = 0; k < tries; k += 1) {
      const r = min + random() * (max - min);
      const x = random() * W;
      const y = random() * H;
      if (region && !region(x, y)) continue;
      if (hits(x, y, r + pad, outer) || hits(x, y, r + pad, textBox)) continue;
      spots.push({ x, y, r, v: random(), w: random() });
      break;
    }
  }
  return spots;
}

// ---- decorations ------------------------------------------------------------------------------

function heartPath(ctx, x, y, s, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -0.22 * s);
  ctx.bezierCurveTo(-0.1 * s, -0.46 * s, -0.5 * s, -0.44 * s, -0.5 * s, -0.1 * s);
  ctx.bezierCurveTo(-0.5 * s, 0.16 * s, -0.2 * s, 0.3 * s, 0, 0.48 * s);
  ctx.bezierCurveTo(0.2 * s, 0.3 * s, 0.5 * s, 0.16 * s, 0.5 * s, -0.1 * s);
  ctx.bezierCurveTo(0.5 * s, -0.44 * s, 0.1 * s, -0.46 * s, 0, -0.22 * s);
  ctx.closePath();
  ctx.restore();
}

function starPath(ctx, x, y, outerR, innerR, points = 5, angle = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 ? innerR : outerR;
    const a = angle + (i * Math.PI) / points;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

/** A four-pointed twinkle. */
function sparkle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  starPath(ctx, x, y, r, r * 0.22, 4, 0);
  ctx.fill();
}

function drawBalloon(ctx, x, y, r, color, tilt, stringTo, unit) {
  ctx.save();
  // string (in canvas coordinates, to a fixed point at the bottom)
  ctx.strokeStyle = 'rgba(95,70,95,0.45)';
  ctx.lineWidth = unit * 0.0022;
  ctx.beginPath();
  ctx.moveTo(x + Math.sin(-tilt) * r * 1.12, y + Math.cos(tilt) * r * 1.12);
  ctx.bezierCurveTo(x + r * 0.4, y + r * 2, stringTo.x - r * 0.4, stringTo.y - r * 1.4, stringTo.x, stringTo.y);
  ctx.stroke();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  // knot
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.98);
  ctx.lineTo(-r * 0.12, r * 1.16);
  ctx.lineTo(r * 0.12, r * 1.16);
  ctx.closePath();
  ctx.fill();
  // body
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.86, r, 0, 0, TAU);
  ctx.fill();
  const shade = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.05);
  shade.addColorStop(0, 'rgba(255,255,255,0.35)');
  shade.addColorStop(0.55, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = shade;
  ctx.fill();
  // highlight
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.36, -r * 0.42, r * 0.11, r * 0.24, 0.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawConfetti(ctx, spots, colors, unit) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const { x, y, r, v, w } of spots) {
    const color = colors[Math.floor(w * colors.length) % colors.length];
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(v * TAU);
    if (v < 0.4) ctx.fillRect(-r, -r * 0.42, r * 2, r * 0.84);
    else if (v < 0.7) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, TAU);
      ctx.fill();
    } else {
      // little curly streamer
      ctx.lineWidth = Math.max(1, unit * 0.0035);
      ctx.beginPath();
      ctx.moveTo(-r * 1.4, 0);
      ctx.bezierCurveTo(-r * 0.7, -r * 1.1, -r * 0.2, r * 1.1, r * 0.4, 0);
      ctx.bezierCurveTo(r * 0.8, -r * 0.8, r * 1.2, r * 0.6, r * 1.5, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawBunting(ctx, W, space, colors, unit) {
  const y0 = space * 0.16;
  const sag = Math.min(space * 0.16, unit * 0.032);
  const flagH = Math.min(space * 0.44, unit * 0.075);
  const n = 13;
  const point = (t) => ({ x: -unit * 0.02 + t * (W + unit * 0.04), y: y0 + 4 * t * (1 - t) * sag });
  ctx.save();
  ctx.strokeStyle = 'rgba(95,70,95,0.5)';
  ctx.lineWidth = unit * 0.0022;
  ctx.beginPath();
  for (let i = 0; i <= 40; i += 1) {
    const p = point(i / 40);
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  for (let i = 0; i < n; i += 1) {
    const a = point((i + 0.12) / n);
    const b = point((i + 0.88) / n);
    const mid = point((i + 0.5) / n);
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(mid.x, mid.y + flagH);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(mid.x, mid.y);
    ctx.lineTo(mid.x, mid.y + flagH);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawSnowflake(ctx, x, y, r, color, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, r * 0.09);
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(TAU / 6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.48);
    ctx.lineTo(-r * 0.24, -r * 0.72);
    ctx.moveTo(0, -r * 0.48);
    ctx.lineTo(r * 0.24, -r * 0.72);
    ctx.moveTo(0, -r * 0.74);
    ctx.lineTo(-r * 0.14, -r * 0.9);
    ctx.moveTo(0, -r * 0.74);
    ctx.lineTo(r * 0.14, -r * 0.9);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFirework(ctx, x, y, r, color, random, unit) {
  ctx.save();
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, `${color}55`);
  glow.addColorStop(1, `${color}00`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = unit * 0.012;
  const rays = 26;
  for (let i = 0; i < rays; i += 1) {
    const a = (i / rays) * TAU + random() * 0.08;
    const len = r * (0.72 + random() * 0.28);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    ctx.lineWidth = unit * 0.0032;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(x + cos * r * 0.16, y + sin * r * 0.16);
    ctx.lineTo(x + cos * len * 0.86, y + sin * len * 0.86);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + cos * len, y + sin * len, unit * 0.0048, 0, TAU);
    ctx.fill();
    if (i % 2) {
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(x + cos * len * 1.14, y + sin * len * 1.14, unit * 0.003, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** A clay oil lamp with its flame; (x, y) is the middle of its base, s its width. */
function drawDiya(ctx, x, y, s) {
  ctx.save();
  const fx = x + s * 0.36;
  const fy = y - s * 0.3;
  const glow = ctx.createRadialGradient(fx, fy - s * 0.15, 0, fx, fy - s * 0.15, s * 1.2);
  glow.addColorStop(0, 'rgba(255,196,92,0.55)');
  glow.addColorStop(0.45, 'rgba(255,150,50,0.18)');
  glow.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(fx, fy - s * 0.15, s * 1.2, 0, TAU);
  ctx.fill();
  // bowl
  const body = ctx.createLinearGradient(x, y - s * 0.3, x, y + s * 0.05);
  body.addColorStop(0, '#d9692f');
  body.addColorStop(1, '#8a2f14');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.5, y - s * 0.24);
  ctx.quadraticCurveTo(x - s * 0.44, y + s * 0.04, x - s * 0.02, y + s * 0.04);
  ctx.quadraticCurveTo(x + s * 0.34, y + s * 0.04, x + s * 0.5, y - s * 0.3);
  ctx.lineTo(x + s * 0.42, y - s * 0.24);
  ctx.closePath();
  ctx.fill();
  // rim with oil
  ctx.fillStyle = '#6e2410';
  ctx.beginPath();
  ctx.ellipse(x - s * 0.04, y - s * 0.235, s * 0.46, s * 0.065, -0.04, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#e6a13a';
  ctx.beginPath();
  ctx.ellipse(x - s * 0.06, y - s * 0.235, s * 0.36, s * 0.035, -0.04, 0, TAU);
  ctx.fill();
  // painted dots on the bowl
  ctx.fillStyle = '#ffd36b';
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.arc(x - s * 0.3 + i * s * 0.14, y - s * 0.1 + Math.abs(i - 2) * -s * 0.02, s * 0.022, 0, TAU);
    ctx.fill();
  }
  // flame
  const flame = ctx.createRadialGradient(fx, fy - s * 0.06, 0, fx, fy - s * 0.14, s * 0.24);
  flame.addColorStop(0, '#fffbe6');
  flame.addColorStop(0.35, '#ffd85a');
  flame.addColorStop(1, '#ff7a1a');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.moveTo(fx, fy - s * 0.44);
  ctx.bezierCurveTo(fx + s * 0.15, fy - s * 0.22, fx + s * 0.11, fy, fx, fy);
  ctx.bezierCurveTo(fx - s * 0.11, fy, fx - s * 0.15, fy - s * 0.22, fx, fy - s * 0.44);
  ctx.fill();
  ctx.restore();
}

/** Concentric rings of coloured dots and petals, like a rangoli drawn with powder. */
function drawRangoli(ctx, x, y, R, colors) {
  ctx.save();
  // petals
  for (let ring = 0; ring < 2; ring += 1) {
    const count = ring ? 16 : 8;
    const dist = R * (ring ? 0.62 : 0.3);
    const len = R * (ring ? 0.16 : 0.2);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * TAU + (ring ? Math.PI / count : 0);
      ctx.fillStyle = colors[(i + ring) % colors.length];
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * dist, y + Math.sin(a) * dist, len, len * 0.42, a, 0, TAU);
      ctx.fill();
    }
  }
  // dot rings
  const rings = [
    [0.13, 6, R * 0.035],
    [0.46, 24, R * 0.022],
    [0.8, 36, R * 0.026],
    [0.92, 48, R * 0.016],
  ];
  rings.forEach(([dist, count, size], ring) => {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * TAU;
      ctx.fillStyle = ring % 2 ? '#fff1c9' : colors[(i + ring) % colors.length];
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * R * dist, y + Math.sin(a) * R * dist, size, 0, TAU);
      ctx.fill();
    }
  });
  ctx.fillStyle = '#ffd36b';
  ctx.beginPath();
  ctx.arc(x, y, R * 0.07, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** A string of marigolds with mango leaves across the top (a toran). */
function drawToran(ctx, W, space, unit) {
  const y0 = Math.min(space * 0.18, unit * 0.03);
  const r = Math.min(space * 0.1, unit * 0.014);
  const sag = Math.min(space * 0.12, unit * 0.025);
  const step = r * 2.05;
  const count = Math.ceil(W / step) + 1;
  const yAt = (x) => y0 + 4 * (x / W) * (1 - x / W) * sag;
  ctx.save();
  // leaves hang behind the flowers
  for (let i = 2; i < count; i += 5) {
    const x = i * step;
    const y = yAt(x);
    const len = Math.min(space * 0.42, unit * 0.06);
    ctx.fillStyle = i % 2 ? '#3d8b3d' : '#2f6f33';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.32, y + len * 0.5, x, y + len);
    ctx.quadraticCurveTo(x - len * 0.32, y + len * 0.5, x, y);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = unit * 0.0015;
    ctx.beginPath();
    ctx.moveTo(x, y + len * 0.1);
    ctx.lineTo(x, y + len * 0.85);
    ctx.stroke();
  }
  for (let i = 0; i < count; i += 1) {
    const x = i * step;
    const y = yAt(x);
    const color = i % 2 ? '#ffc531' : '#ff8a1c';
    ctx.fillStyle = color;
    for (let p = 0; p < 7; p += 1) {
      const a = (p / 7) * TAU + i;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45, r * 0.6, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(160,60,0,0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.28, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** An irregular blot of Holi colour with droplets around it. */
function drawSplash(ctx, x, y, r, color, random) {
  ctx.save();
  ctx.fillStyle = color;
  const n = 20;
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * TAU;
    let rr = r * (0.72 + random() * 0.3);
    if (random() < 0.22) rr *= 1.3;
    points.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  ctx.beginPath();
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(points[n - 1], points[0]);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i += 1) {
    const p = points[i];
    const m = mid(p, points[(i + 1) % n]);
    ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  ctx.closePath();
  ctx.globalAlpha = 0.88;
  ctx.fill();
  // droplets and powder
  for (let i = 0; i < 14; i += 1) {
    const a = random() * TAU;
    const d = r * (1.05 + random() * 0.6);
    ctx.globalAlpha = 0.55 + random() * 0.4;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.02 + random() * 0.07), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 60; i += 1) {
    const a = random() * TAU;
    const d = r * (0.9 + random() * 0.9);
    ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.012, r * 0.012);
  }
  ctx.restore();
}

/** Crescent moon: the part of one circle not covered by a second, offset circle. */
function drawCrescent(ctx, x, y, r, fill) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.arc(x + r * 0.42, y - r * 0.22, r * 0.84, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill('evenodd');
  ctx.restore();
}

function drawLantern(ctx, x, chainTop, top, h, unit) {
  const w = h * 0.46;
  const gold = goldFill(ctx, x - w, top, x + w, top + h);
  ctx.save();
  ctx.strokeStyle = gold;
  ctx.lineWidth = unit * 0.0025;
  ctx.beginPath();
  ctx.moveTo(x, chainTop);
  ctx.lineTo(x, top);
  ctx.stroke();
  // glow
  const glow = ctx.createRadialGradient(x, top + h * 0.5, 0, x, top + h * 0.5, h * 0.9);
  glow.addColorStop(0, 'rgba(255,214,120,0.45)');
  glow.addColorStop(1, 'rgba(255,214,120,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, top + h * 0.5, h * 0.9, 0, TAU);
  ctx.fill();
  // cap (dome)
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.55, top + h * 0.2);
  ctx.quadraticCurveTo(x - w * 0.5, top + h * 0.02, x, top);
  ctx.quadraticCurveTo(x + w * 0.5, top + h * 0.02, x + w * 0.55, top + h * 0.2);
  ctx.closePath();
  ctx.fill();
  // glass body
  const glass = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  glass.addColorStop(0, '#ffb347');
  glass.addColorStop(0.5, '#fff1b8');
  glass.addColorStop(1, '#ffb347');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.42, top + h * 0.22);
  ctx.lineTo(x + w * 0.42, top + h * 0.22);
  ctx.lineTo(x + w * 0.5, top + h * 0.5);
  ctx.lineTo(x + w * 0.36, top + h * 0.78);
  ctx.lineTo(x - w * 0.36, top + h * 0.78);
  ctx.lineTo(x - w * 0.5, top + h * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = gold;
  ctx.lineWidth = unit * 0.003;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, top + h * 0.22);
  ctx.lineTo(x, top + h * 0.78);
  ctx.moveTo(x - w * 0.5, top + h * 0.5);
  ctx.lineTo(x + w * 0.5, top + h * 0.5);
  ctx.stroke();
  // base and tassel
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.42, top + h * 0.78);
  ctx.lineTo(x + w * 0.42, top + h * 0.78);
  ctx.lineTo(x + w * 0.18, top + h * 0.88);
  ctx.lineTo(x - w * 0.18, top + h * 0.88);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, top + h * 0.88);
  ctx.lineTo(x + w * 0.08, top + h);
  ctx.lineTo(x - w * 0.08, top + h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function star8(ctx, x, y, r) {
  ctx.beginPath();
  for (let k = 0; k < 2; k += 1) {
    const a0 = k * (Math.PI / 4);
    for (let i = 0; i <= 4; i += 1) {
      const a = a0 + (i * Math.PI) / 2;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  ctx.stroke();
}

/** A leafy stem: from (x, y) pointing along `angle`. */
function drawSprig(ctx, x, y, len, angle, stem, leaves, random, unit, bend = 0.14) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = stem;
  ctx.lineWidth = unit * 0.0035;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -len * bend, len, 0);
  ctx.stroke();
  const at = (t) => ({
    x: 2 * (1 - t) * t * len * 0.5 + t * t * len,
    y: 2 * (1 - t) * t * -len * bend,
    a: Math.atan2(-len * bend * 2 * (1 - 2 * t), len),
  });
  const count = 8;
  for (let i = 0; i <= count; i += 1) {
    const t = 0.12 + (i / count) * 0.88;
    const p = at(Math.min(t, 1));
    const last = i === count;
    const side = last ? 0 : i % 2 ? 1 : -1;
    const size = len * (last ? 0.18 : 0.2 * (1 - t * 0.45));
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.a + side * 0.85);
    ctx.fillStyle = leaves[Math.floor(random() * leaves.length)];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(size * 0.5, -size * 0.34, size, 0);
    ctx.quadraticCurveTo(size * 0.5, size * 0.34, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawHollyLeaf(ctx, length, color) {
  const steps = 6;
  const half = (t) => length * 0.22 * Math.sin(Math.PI * t);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let k = 1; k <= steps; k += 1) {
    const t0 = (k - 1) / steps;
    const t1 = k / steps;
    const cx = ((t0 + t1) / 2) * length;
    ctx.quadraticCurveTo(cx, -((half(t0) + half(t1)) / 2) * 0.55, t1 * length, -half(t1));
  }
  for (let k = steps - 1; k >= 0; k -= 1) {
    const t0 = (k + 1) / steps;
    const t1 = k / steps;
    const cx = ((t0 + t1) / 2) * length;
    ctx.quadraticCurveTo(cx, ((half(t0) + half(t1)) / 2) * 0.55, t1 * length, half(t1));
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = length * 0.025;
  ctx.beginPath();
  ctx.moveTo(length * 0.05, 0);
  ctx.lineTo(length * 0.9, 0);
  ctx.stroke();
}

function drawHolly(ctx, x, y, size, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  for (const [a, c] of [[-0.55, '#2e7a47'], [0.5, '#24633a'], [0, '#34894f']]) {
    ctx.save();
    ctx.rotate(a);
    drawHollyLeaf(ctx, size * (a === 0 ? 0.8 : 1), c);
    ctx.restore();
  }
  for (const [bx, by] of [[0, 0], [size * 0.12, -size * 0.1], [size * 0.13, size * 0.09]]) {
    ctx.fillStyle = '#d22f3c';
    ctx.beginPath();
    ctx.arc(bx, by, size * 0.085, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(bx - size * 0.028, by - size * 0.028, size * 0.022, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Free width to the left of the text (or a default when there is no text). */
function sideSpace(info, right) {
  const { W, textBox } = info;
  if (!textBox) return W * 0.3;
  return right ? W - (textBox.x + textBox.w) : textBox.x;
}

// ---- templates --------------------------------------------------------------------------------

const BIRTHDAY_COLORS = ['#ff6b8b', '#ffc145', '#4cc9f0', '#8ac926', '#b388eb', '#ff9f5a'];
const HOLI_COLORS = ['#ff2e88', '#ffcf2e', '#22c6a3', '#3a86ff', '#ff8c42', '#a64dff'];

export const CARD_TEMPLATES = [
  {
    key: 'birthday',
    name: 'Birthday',
    headline: 'Happy Birthday',
    top: 0.115,
    frame: 'rounded',
    mat: { width: 0.016, color: '#ffffff' },
    shadow: 'rgba(120,60,90,0.25)',
    head: '#d63f73',
    ink: '#5a4562',
    fromInk: '#8a5a9a',
    background(ctx, { W, H }) {
      ctx.fillStyle = verticalGradient(ctx, H, '#fff7ec', '#ffe8ef');
      ctx.fillRect(0, 0, W, H);
    },
    front(ctx, info) {
      const { W, H, unit, frame } = info;
      drawBunting(ctx, W, frame.y, BIRTHDAY_COLORS, unit);
      drawConfetti(ctx, scatter(info, 46, { min: unit * 0.006, max: unit * 0.013, pad: unit * 0.004, region: (x, y) => y > frame.y * 0.85 }), BIRTHDAY_COLORS, unit);
      // balloon bunches beside the text, below the photo
      const bottom = frame.y + frame.h;
      for (const right of [false, true]) {
        const space = sideSpace(info, right);
        const r = Math.max(unit * 0.026, Math.min(unit * 0.055, space * 0.34));
        if (H - bottom < r * 3.2) continue;
        const base = right ? W - space : 0;
        const dir = right ? -1 : 1;
        const spots = [
          [space * 0.36, bottom + r * 1.35, right ? BIRTHDAY_COLORS[3] : BIRTHDAY_COLORS[0], -0.12],
          [space * 0.7, bottom + r * 2.15, right ? BIRTHDAY_COLORS[4] : BIRTHDAY_COLORS[2], 0.1],
          [space * 0.3, bottom + r * 3.2, right ? BIRTHDAY_COLORS[5] : BIRTHDAY_COLORS[1], -0.05],
        ].filter(([, y]) => y + r * 1.2 < H);
        const anchor = { x: right ? W - space * 0.55 : space * 0.55, y: H + unit * 0.01 };
        for (const [dx, y, color, tilt] of spots) {
          const x = right ? W - dx : base + dx;
          drawBalloon(ctx, x, y, r, color, tilt * dir, anchor, unit);
        }
      }
    },
  },
  {
    key: 'anniversary',
    name: 'Anniversary',
    headline: 'Happy Anniversary',
    frame: 'oval',
    mat: { width: 0.012, color: '#ffffff' },
    lines: [{ offset: 0.028, width: 0.0024, color: '#e08ea1' }],
    shadow: 'rgba(150,60,80,0.22)',
    head: '#a63452',
    ink: '#6d3b48',
    fromInk: '#b5546c',
    background(ctx, { W, H, frame }) {
      const g = ctx.createRadialGradient(W / 2, frame.y + frame.h / 2, 0, W / 2, frame.y + frame.h / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, '#fff5f6');
      g.addColorStop(1, '#f5d3da');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    },
    back(ctx, { unit, frame }) {
      // heart bunches in the corners the oval leaves empty
      const colors = ['#e0607e', '#f29bb0', '#c9405f'];
      const corner = (cx, cy, fx, fy) => {
        heartPath(ctx, cx, cy, unit * 0.07, -0.25 * fx * fy);
        ctx.fillStyle = colors[0];
        ctx.fill();
        heartPath(ctx, cx + unit * 0.06 * fx, cy + unit * 0.04 * fy, unit * 0.045, 0.3 * fx * fy);
        ctx.fillStyle = colors[1];
        ctx.fill();
        heartPath(ctx, cx + unit * 0.012 * fx, cy + unit * 0.07 * fy, unit * 0.03, -0.1 * fx * fy);
        ctx.fillStyle = colors[2];
        ctx.fill();
      };
      corner(frame.x + unit * 0.04, frame.y + unit * 0.04, 1, 1);
      corner(frame.x + frame.w - unit * 0.04, frame.y + frame.h - unit * 0.04, -1, -1);
    },
    front(ctx, info) {
      const { unit } = info;
      const colors = ['#e0607e', '#f29bb0', '#c9405f', '#f7b6c4'];
      for (const { x, y, r, v, w } of scatter(info, 26, { min: unit * 0.01, max: unit * 0.026, pad: unit * 0.004 })) {
        heartPath(ctx, x, y, r * 2, (v - 0.5) * 0.8);
        if (w < 0.35) {
          ctx.strokeStyle = colors[Math.floor(v * colors.length)];
          ctx.lineWidth = unit * 0.0028;
          ctx.stroke();
        } else {
          ctx.fillStyle = colors[Math.floor(v * colors.length)];
          ctx.globalAlpha = 0.9;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    },
  },
  {
    key: 'wedding',
    name: 'Wedding',
    headline: 'Just Married',
    side: 0.1,
    top: 0.1,
    bottom: 0.08,
    frame: 'arch',
    lines: [
      { offset: 0.014, width: 0.004, color: 'gold' },
      { offset: 0.026, width: 0.0015, color: 'gold' },
    ],
    shadow: 'rgba(90,70,40,0.2)',
    head: 'gold',
    ink: '#5b4b39',
    fromInk: '#9a7a45',
    background(ctx, { W, H }) {
      const g = ctx.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, Math.max(W, H) * 0.8);
      g.addColorStop(0, '#fffdf8');
      g.addColorStop(1, '#f3ece0');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    },
    back(ctx, { W, H, unit, frame, random }) {
      const gold = goldFill(ctx, 0, 0, W, H);
      const a = unit * 0.032;
      const b = unit * 0.046;
      ctx.save();
      ctx.strokeStyle = gold;
      ctx.lineWidth = unit * 0.004;
      ctx.strokeRect(a, a, W - a * 2, H - a * 2);
      ctx.lineWidth = unit * 0.0015;
      ctx.strokeRect(b, b, W - b * 2, H - b * 2);
      // corner flourishes
      for (const [cx, cy, sx, sy] of [[b, b, 1, 1], [W - b, b, -1, 1], [b, H - b, 1, -1], [W - b, H - b, -1, -1]]) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(sx, sy);
        ctx.fillStyle = gold;
        ctx.beginPath();
        ctx.moveTo(0, -unit * 0.016);
        ctx.lineTo(unit * 0.016, 0);
        ctx.lineTo(0, unit * 0.016);
        ctx.lineTo(-unit * 0.016, 0);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = unit * 0.0022;
        ctx.beginPath();
        ctx.arc(unit * 0.05, unit * 0.05, unit * 0.034, Math.PI, Math.PI * 1.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(unit * 0.03, unit * 0.012);
        ctx.quadraticCurveTo(unit * 0.08, unit * 0.005, unit * 0.11, unit * 0.028);
        ctx.moveTo(unit * 0.012, unit * 0.03);
        ctx.quadraticCurveTo(unit * 0.005, unit * 0.08, unit * 0.028, unit * 0.11);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      // gold leaves in the arch's shoulders (behind the photo)
      const leafGold = ['#c9a45a', '#e2c789', '#b38a3d'];
      const ry = Math.min(frame.w / 2, frame.h * 0.5);
      drawSprig(ctx, frame.x - unit * 0.01, frame.y + ry * 0.62, Math.min(ry * 0.85, unit * 0.22), -Math.PI / 2 + 0.55, '#b89249', leafGold, random, unit, -0.18);
      drawSprig(ctx, frame.x + frame.w + unit * 0.01, frame.y + ry * 0.62, Math.min(ry * 0.85, unit * 0.22), -Math.PI / 2 - 0.55, '#b89249', leafGold, random, unit, 0.18);
    },
  },
  {
    key: 'diwali',
    name: 'Diwali',
    headline: 'Happy Diwali',
    top: 0.11,
    bottom: 0.09,
    frame: 'rounded',
    lines: [
      { offset: 0.012, width: 0.004, color: 'gold' },
      { offset: 0.022, width: 0.0014, color: 'gold' },
    ],
    shadow: 'rgba(0,0,0,0.5)',
    head: 'gold',
    headGlow: 'rgba(255,180,80,0.55)',
    ink: '#f6e6cc',
    fromInk: '#ffcf7a',
    background(ctx, { W, H, frame }) {
      const cy = frame.y + frame.h / 2;
      const g = ctx.createRadialGradient(W / 2, cy, 0, W / 2, cy, Math.max(W, H) * 0.8);
      g.addColorStop(0, '#6e1f3c');
      g.addColorStop(0.5, '#3d0d2c');
      g.addColorStop(1, '#1a0517');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    },
    back(ctx, { W, unit, frame }) {
      const cy = frame.y + frame.h / 2;
      const R = Math.max(frame.w, frame.h) * 0.78;
      const glow = ctx.createRadialGradient(W / 2, cy, R * 0.3, W / 2, cy, R);
      glow.addColorStop(0, 'rgba(255,170,70,0.35)');
      glow.addColorStop(1, 'rgba(255,170,70,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, cy + R);
      const colors = ['#ff5d8f', '#ffc53d', '#2ec4b6', '#ff8a3d', '#c77dff'];
      drawRangoli(ctx, unit * 0.01, frame.y + unit * 0.03, unit * 0.18, colors);
      drawRangoli(ctx, W - unit * 0.01, frame.y + unit * 0.03, unit * 0.18, colors);
    },
    front(ctx, info) {
      const { W, H, unit, frame } = info;
      drawToran(ctx, W, frame.y, unit);
      for (const { x, y, r } of scatter(info, 30, { min: unit * 0.004, max: unit * 0.011, region: (x, y) => y > frame.y * 0.8 })) sparkle(ctx, x, y, r * 1.6, 'rgba(255,220,140,0.85)');
      // a row of diyas along the bottom edge, under the text
      const bottomSpace = H - (info.textBox ? info.textBox.y + info.textBox.h : frame.y + frame.h);
      const s = Math.min(unit * 0.062, bottomSpace * 0.85);
      if (s > unit * 0.025) {
        const count = 7;
        for (let i = 0; i < count; i += 1) drawDiya(ctx, W * (0.08 + (0.84 * i) / (count - 1)), H - unit * 0.028, s * (i % 3 === 1 ? 0.9 : 1));
      }
    },
  },
  {
    key: 'holi',
    name: 'Holi',
    headline: 'Happy Holi',
    frame: 'rounded',
    mat: { width: 0.018, color: '#ffffff' },
    shadow: 'rgba(80,30,90,0.22)',
    head: 'holi',
    ink: '#4f3558',
    fromInk: '#d62f84',
    background(ctx, { W, H }) {
      ctx.fillStyle = '#fffaf2';
      ctx.fillRect(0, 0, W, H);
    },
    back(ctx, { W, H, unit, random }) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      const corners = [
        [0, 0, HOLI_COLORS[0], HOLI_COLORS[1]],
        [W, 0, HOLI_COLORS[3], HOLI_COLORS[2]],
        [0, H, HOLI_COLORS[1], HOLI_COLORS[4]],
        [W, H, HOLI_COLORS[5], HOLI_COLORS[0]],
      ];
      for (const [cx, cy, c1, c2] of corners) {
        const dx = cx ? -1 : 1;
        const dy = cy ? -1 : 1;
        drawSplash(ctx, cx + dx * unit * 0.04, cy + dy * unit * 0.04, unit * 0.19, c1, random);
        drawSplash(ctx, cx + dx * unit * 0.2, cy + dy * unit * 0.02, unit * 0.08, c2, random);
        drawSplash(ctx, cx + dx * unit * 0.02, cy + dy * unit * 0.21, unit * 0.065, c2, random);
      }
      ctx.restore();
    },
    front(ctx, info) {
      const { unit } = info;
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      for (const { x, y, r, v } of scatter(info, 34, { min: unit * 0.004, max: unit * 0.012 })) {
        ctx.fillStyle = HOLI_COLORS[Math.floor(v * HOLI_COLORS.length)];
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    },
  },
  {
    key: 'eid',
    name: 'Eid',
    headline: 'Eid Mubarak',
    top: 0.16,
    frame: 'pointed',
    lines: [
      { offset: 0.014, width: 0.004, color: 'gold' },
      { offset: 0.028, width: 0.0015, color: 'gold' },
    ],
    shadow: 'rgba(0,0,0,0.45)',
    head: 'gold',
    headGlow: 'rgba(233,207,140,0.35)',
    ink: '#e6efe9',
    fromInk: '#e9cf8c',
    background(ctx, { W, H }) {
      ctx.fillStyle = verticalGradient(ctx, H, '#0f4c49', '#072629');
      ctx.fillRect(0, 0, W, H);
    },
    back(ctx, { W, H, unit }) {
      ctx.save();
      ctx.strokeStyle = 'rgba(233,207,140,0.08)';
      ctx.lineWidth = unit * 0.0018;
      const s = unit * 0.12;
      for (let row = 0, y = 0; y < H + s; row += 1, y += s * 0.86) {
        for (let x = row % 2 ? s / 2 : 0; x < W + s; x += s) star8(ctx, x, y, s * 0.24);
      }
      ctx.restore();
    },
    front(ctx, info) {
      const { W, unit, frame } = info;
      const space = frame.y;
      const r = Math.min(space * 0.36, unit * 0.075);
      const gold = goldFill(ctx, W - r * 3, 0, W, space);
      drawCrescent(ctx, frame.x + frame.w - r * 1.2, space * 0.5, r, gold);
      ctx.fillStyle = '#f3dc9a';
      starPath(ctx, frame.x + frame.w - r * 2.5, space * 0.36, r * 0.2, r * 0.08);
      ctx.fill();
      starPath(ctx, frame.x + frame.w - r * 2.1, space * 0.74, r * 0.12, r * 0.05);
      ctx.fill();
      drawLantern(ctx, frame.x + r * 0.9, 0, space * 0.22, Math.min(space * 0.66, unit * 0.13), unit);
      drawLantern(ctx, frame.x + r * 2.2, 0, space * 0.12, Math.min(space * 0.5, unit * 0.1), unit);
      for (const { x, y, r: sr } of scatter(info, 24, { min: unit * 0.004, max: unit * 0.01, region: (x, y) => y > space * 0.95 })) sparkle(ctx, x, y, sr * 1.5, 'rgba(243,220,154,0.8)');
    },
  },
  {
    key: 'christmas',
    name: 'Christmas',
    headline: 'Merry Christmas',
    frame: 'soft',
    mat: { width: 0.02, color: '#fbf5ea' },
    lines: [{ offset: 0.008, width: 0.002, color: '#c8323c' }],
    shadow: 'rgba(0,0,0,0.45)',
    head: '#fbf3e4',
    ink: '#dfeadf',
    fromInk: '#f4a0a4',
    background(ctx, { W, H }) {
      ctx.fillStyle = verticalGradient(ctx, H, '#1b5039', '#0c2b1f');
      ctx.fillRect(0, 0, W, H);
    },
    back(ctx, { unit, frame }) {
      const m = unit * 0.02;
      drawHolly(ctx, frame.x - m * 2.2, frame.y - m * 2.2, unit * 0.14, Math.PI * 1.25);
      drawHolly(ctx, frame.x + frame.w + m * 2.2, frame.y + frame.h + m * 2.2, unit * 0.14, Math.PI * 0.25);
    },
    front(ctx, info) {
      const { unit } = info;
      for (const { x, y, r, v } of scatter(info, 16, { min: unit * 0.012, max: unit * 0.03, pad: unit * 0.004 })) {
        drawSnowflake(ctx, x, y, r, `rgba(255,255,255,${0.5 + v * 0.45})`, v);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (const { x, y, r } of scatter(info, 70, { min: unit * 0.0025, max: unit * 0.006 })) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
    },
  },
  {
    key: 'newyear',
    name: 'New Year',
    headline: 'Happy New Year',
    frame: 'rect',
    lines: [{ offset: 0.016, width: 0.0025, color: 'gold' }],
    shadow: 'rgba(0,0,0,0.5)',
    head: 'gold',
    headGlow: 'rgba(240,210,130,0.35)',
    headFont: sans(600),
    headSize: 0.072,
    upper: true,
    tracking: 0.16,
    ink: '#d7daf3',
    fromInk: '#e9cf8c',
    background(ctx, { W, H }) {
      ctx.fillStyle = verticalGradient(ctx, H, '#0a0e29', '#1c1f4d');
      ctx.fillRect(0, 0, W, H);
    },
    back(ctx, { W, H, unit, random }) {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      for (let i = 0; i < 90; i += 1) {
        ctx.globalAlpha = 0.25 + random() * 0.6;
        ctx.beginPath();
        ctx.arc(random() * W, random() * H, unit * (0.0015 + random() * 0.0025), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      drawFirework(ctx, unit * 0.09, unit * 0.08, unit * 0.17, '#f5c84c', random, unit);
      drawFirework(ctx, W - unit * 0.1, unit * 0.11, unit * 0.13, '#ff6fa8', random, unit);
      drawFirework(ctx, W - unit * 0.03, unit * 0.32, unit * 0.08, '#5ee0ff', random, unit);
      drawFirework(ctx, unit * 0.02, unit * 0.36, unit * 0.07, '#b08cff', random, unit);
    },
    front(ctx, info) {
      const { unit } = info;
      const colors = ['#f5c84c', '#f1d999', '#ffffff', '#ff8fbf'];
      for (const { x, y, r, v } of scatter(info, 30, { min: unit * 0.004, max: unit * 0.012 })) {
        if (v < 0.5) sparkle(ctx, x, y, r * 1.8, colors[Math.floor(v * 4) % colors.length]);
        else {
          ctx.fillStyle = colors[Math.floor(v * 8) % colors.length];
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(v * 7);
          ctx.fillRect(-r, -r * 0.35, r * 2, r * 0.7);
          ctx.restore();
        }
      }
    },
  },
  {
    key: 'thankyou',
    name: 'Thank you',
    headline: 'Thank You',
    frame: 'rounded',
    mat: { width: 0.014, color: '#fffdf8' },
    shadow: 'rgba(60,80,50,0.18)',
    head: '#3e5a42',
    ink: '#56655a',
    fromInk: '#8a6f4d',
    background(ctx, { W, H }) {
      ctx.fillStyle = verticalGradient(ctx, H, '#f4f6ee', '#e5ebdc');
      ctx.fillRect(0, 0, W, H);
    },
    back(ctx, { W, H, unit, frame, random }) {
      // soft round shapes
      const blobs = [
        [unit * 0.05, frame.y + frame.h * 0.15, unit * 0.2, 'rgba(241,205,176,0.55)'],
        [W - unit * 0.04, frame.y + frame.h * 0.85, unit * 0.22, 'rgba(201,214,191,0.7)'],
        [W * 0.86, frame.y - unit * 0.02, unit * 0.09, 'rgba(241,205,176,0.45)'],
        [W * 0.1, H - unit * 0.05, unit * 0.11, 'rgba(201,214,191,0.6)'],
      ];
      for (const [x, y, r, c] of blobs) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
      const leaves = ['#8fa98a', '#a9bf9f', '#6f8f6c', '#c2d1b6'];
      const len = unit * 0.3;
      const right = frame.x + frame.w;
      const bottom = frame.y + frame.h;
      drawSprig(ctx, frame.x - unit * 0.035, frame.y + unit * 0.2, len, -Math.PI / 2 - 0.08, '#7d9577', leaves, random, unit);
      drawSprig(ctx, frame.x + unit * 0.2, frame.y - unit * 0.035, len * 0.85, Math.PI + 0.1, '#7d9577', leaves, random, unit, -0.14);
      drawSprig(ctx, right + unit * 0.035, bottom - unit * 0.24, len, Math.PI / 2 - 0.08, '#7d9577', leaves, random, unit);
      drawSprig(ctx, right - unit * 0.22, frame.y - unit * 0.03, len * 0.6, -0.15, '#7d9577', ['#e8c9a8', '#dcb48e'], random, unit);
    },
  },
  {
    key: 'plain',
    name: 'Plain',
    headline: '',
    frame: 'rect',
    head: '#1c1917',
    headFont: serif(600, false),
    ink: '#57534e',
    fromInk: '#78716c',
    background(ctx, { W, H, unit }) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      const a = unit * 0.035;
      ctx.strokeStyle = '#e2dfdc';
      ctx.lineWidth = unit * 0.002;
      ctx.strokeRect(a, a, W - a * 2, H - a * 2);
    },
  },
];

const BY_KEY = Object.fromEntries(CARD_TEMPLATES.map((template) => [template.key, template]));
export const cardTemplate = (key) => BY_KEY[key] || CARD_TEMPLATES[0];

// ---- layout -----------------------------------------------------------------------------------

/**
 * Where the photo frame and the text go. Needs a context only to measure text.
 * @returns {{ unit, frame, outer, textBox, text }}
 */
export function getCardLayout(ctx, templateKey, W, H, { headline = '', message = '', from = '' } = {}) {
  const t = cardTemplate(templateKey);
  const unit = Math.min(W, H);
  const tall = H / W > 1.5;
  const side = unit * (t.side ?? 0.09);
  const top = unit * (t.top ?? 0.085) * (tall ? 1.5 : 1);
  const bottom = unit * (t.bottom ?? 0.07) * (tall ? 1.5 : 1);
  const textW = W - side * 2;
  const head = t.upper ? headline.trim().toUpperCase() : headline.trim();
  const headFont = t.headFont || serif(600, true);
  const compact = H / W < 1.1; // square cards: tighter text so the photo keeps its room
  const hSizeMax = unit * (t.headSize ?? 0.112) * (compact ? 0.88 : 1);
  const mSize = unit * 0.034;
  const mLine = mSize * (compact ? 1.42 : 1.55);
  const fSize = unit * (compact ? 0.04 : 0.044);
  const fromLine = formatFrom(from);

  ctx.save();
  let hSize = 0;
  let headWidth = 0;
  if (head) {
    setTracking(ctx, t.tracking ? hSizeMax * t.tracking : 0);
    hSize = fitFont(ctx, head, textW, hSizeMax, headFont);
    headWidth = ctx.measureText(head).width;
    setTracking(ctx, 0);
  }
  ctx.font = sans(500)(mSize);
  const lines = message.trim() ? wrapLines(ctx, message.slice(0, MESSAGE_LIMIT + 40), textW * 0.86, 3) : [];
  const messageWidth = Math.min(textW * 0.86, Math.max(0, ...lines.map((line) => ctx.measureText(line).width)));
  ctx.font = serif(600, true)(fSize);
  const fromWidth = fromLine ? Math.min(textW, ctx.measureText(fromLine).width) : 0;
  ctx.restore();

  let textH = 0;
  const at = {};
  if (head) {
    at.head = textH + hSizeMax * 0.6;
    textH += hSizeMax * 1.2;
  }
  if (lines.length) {
    textH += textH ? unit * 0.012 : 0;
    at.message = textH + mLine / 2;
    textH += mLine * lines.length;
  }
  if (fromLine) {
    textH += textH ? unit * 0.03 : 0;
    at.from = textH + fSize * 0.6;
    textH += fSize * 1.2;
  }
  const gap = textH ? unit * 0.05 : 0;
  const frameW = W - side * 2;
  const available = H - top - bottom - gap - textH;
  const frameH = Math.max(unit * 0.2, Math.min(available, frameW * 1.3));
  const extra = Math.max(0, available - frameH);
  const y0 = top + extra * 0.5;
  const frame = { x: side, y: y0, w: frameW, h: frameH };
  const textY = y0 + frameH + gap;

  const reach = Math.max((t.mat?.width || 0) * unit, ...(t.lines || []).map((line) => (line.offset + line.width) * unit)) + unit * 0.012;
  const outer = { x: frame.x - reach, y: frame.y - reach, w: frame.w + reach * 2, h: frame.h + reach * 2 };
  const textWidth = Math.max(headWidth, messageWidth, fromWidth) + unit * 0.05;
  const textBox = textH ? { x: (W - textWidth) / 2, y: textY - unit * 0.012, w: textWidth, h: textH + unit * 0.024 } : null;

  return {
    unit,
    frame,
    outer,
    textBox,
    text: { cx: W / 2, y: textY, w: textW, head, hSize, headFont, lines, mSize, mLine, fromLine, fSize, at },
  };
}

/** Where the photo is drawn inside its frame, for a zoom (1–2.5) and pan (−1…1 on each axis). */
export function placePhoto(image, frame, zoom = 1, panX = 0, panY = 0) {
  const scale = Math.max(frame.w / image.width, frame.h / image.height) * zoom;
  const w = image.width * scale;
  const h = image.height * scale;
  const ox = w - frame.w;
  const oy = h - frame.h;
  return { x: frame.x - ox / 2 + (panX * ox) / 2, y: frame.y - oy / 2 + (panY * oy) / 2, w, h, ox, oy };
}

function lineStyle(ctx, color, box) {
  return color === 'gold' ? goldFill(ctx, box.x, box.y, box.x + box.w, box.y + box.h) : color;
}

function drawPhotoFrame(ctx, t, L, image, zoom, panX, panY) {
  const { frame, unit } = L;
  const mat = (t.mat?.width || 0) * unit;
  ctx.save();
  if (t.shadow) {
    ctx.shadowColor = t.shadow;
    ctx.shadowBlur = unit * 0.04;
    ctx.shadowOffsetY = unit * 0.014;
  }
  framePath(ctx, t.frame, frame, unit, mat);
  ctx.fillStyle = t.mat?.color || '#d6d3d1';
  ctx.fill();
  ctx.restore();

  ctx.save();
  framePath(ctx, t.frame, frame, unit, 0);
  ctx.clip();
  if (image) {
    const p = placePhoto(image, frame, zoom, panX, panY);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.main, p.x, p.y, p.w, p.h);
  } else {
    ctx.fillStyle = 'rgba(128,128,128,0.35)';
    ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
  }
  ctx.restore();

  for (const line of t.lines || []) {
    ctx.save();
    framePath(ctx, t.frame, frame, unit, line.offset * unit);
    ctx.strokeStyle = lineStyle(ctx, line.color, L.outer);
    ctx.lineWidth = line.width * unit;
    ctx.stroke();
    ctx.restore();
  }
}

function headFill(ctx, t, x0, x1, y) {
  if (t.head === 'gold') return goldFill(ctx, x0, y - 20, x1, y + 20);
  if (t.head === 'holi') {
    const g = ctx.createLinearGradient(x0, y, x1, y);
    g.addColorStop(0, '#e6267d');
    g.addColorStop(0.35, '#ff7a2e');
    g.addColorStop(0.65, '#1fae8f');
    g.addColorStop(1, '#3a6fe8');
    return g;
  }
  return t.head;
}

function drawTexts(ctx, t, L) {
  const { text, unit } = L;
  const { cx, y, w, at } = text;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (text.head) {
    ctx.font = text.headFont(text.hSize);
    setTracking(ctx, t.tracking ? text.hSize * t.tracking : 0);
    const width = ctx.measureText(text.head).width;
    const hy = y + at.head;
    ctx.fillStyle = headFill(ctx, t, cx - width / 2, cx + width / 2, hy);
    if (t.headGlow) {
      ctx.shadowColor = t.headGlow;
      ctx.shadowBlur = unit * 0.025;
    }
    // letter spacing adds space after the last letter too: nudge to keep the word centred
    ctx.fillText(text.head, cx + (t.tracking ? (text.hSize * t.tracking) / 2 : 0), hy, w);
    ctx.shadowColor = 'transparent';
    setTracking(ctx, 0);
  }
  if (text.lines.length) {
    ctx.font = sans(500)(text.mSize);
    ctx.fillStyle = t.ink;
    text.lines.forEach((line, i) => ctx.fillText(line, cx, y + at.message + i * text.mLine, w * 0.9));
  }
  if (text.fromLine) {
    ctx.font = serif(600, true)(text.fSize);
    ctx.fillStyle = t.fromInk || t.ink;
    ctx.fillText(text.fromLine, cx, y + at.from, w);
  }
  ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} options { templateKey, width, height, image, headline, message, from, zoom, panX, panY }
 */
export function drawCard(ctx, { templateKey, width: W, height: H, image, headline = '', message = '', from = '', zoom = 1, panX = 0, panY = 0 }) {
  const t = cardTemplate(templateKey);
  const L = getCardLayout(ctx, t.key, W, H, { headline, message, from });
  const info = { W, H, unit: L.unit, frame: L.frame, outer: L.outer, textBox: L.textBox, random: seeded(hash(`${t.key}:${W}x${H}`)) };
  ctx.save();
  t.background(ctx, info);
  if (t.back) {
    ctx.save();
    t.back(ctx, info);
    ctx.restore();
  }
  drawPhotoFrame(ctx, t, L, image, zoom, panX, panY);
  if (t.front) {
    ctx.save();
    t.front(ctx, info);
    ctx.restore();
  }
  drawTexts(ctx, t, L);
  ctx.restore();
  return L;
}
