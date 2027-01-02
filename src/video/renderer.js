/**
 * Draws one frame of a highlight video at time t. Used for the live preview and for the export,
 * so what you see is what you get.
 */
const DISPLAY_FONT = '"Cormorant Garamond", Georgia, serif';
const SANS_FONT = 'Inter, "Segoe UI", system-ui, sans-serif';
const STAMP_FONT = '"Courier New", ui-monospace, Menlo, monospace';
const stampFormatter = new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
const PUNCH_SECONDS = 0.28;
const PUNCH_AMOUNT = 0.055;

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const easeInOutSine = (x) => -(Math.cos(Math.PI * x) - 1) / 2;
const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const easeOutCubic = (x) => 1 - (1 - x) ** 3;
const easeOutBack = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const makeCanvas = (width, height) =>
  typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });

/** Load the fonts used for titles before drawing text into a canvas. */
export async function loadVideoFonts() {
  if (!document.fonts?.load) return;
  await Promise.all(
    ['italic 600 80px "Cormorant Garamond"', '600 80px "Cormorant Garamond"', '600 40px Inter', '500 40px Inter'].map((font) => document.fonts.load(font).catch(() => {})),
  );
}

export class HighlightRenderer {
  /** overlays: { dateStamp: boolean, corner: string } drawn over the photos. */
  constructor({ timeline, style, store, overlays = {} }) {
    this.timeline = timeline;
    this.style = style;
    this.store = store;
    this.overlays = overlays;
    const { width, height } = timeline;
    this.width = width;
    this.height = height;
    this.unit = Math.min(width, height) / 1080; // scale for text and effects
    this.grain = style.grain > 0 ? makeGrain() : null;
    this.vignette = style.vignette > 0 ? makeVignette(width, height, style.vignette) : null;
    timeline.segments.forEach((segment, index) => {
      segment.index = index;
    });
  }

  segmentAt(t) {
    const { segments } = this.timeline;
    let low = 0;
    let high = segments.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (segments[mid].start <= t) low = mid;
      else high = mid - 1;
    }
    return low;
  }

  /** Photos needed around time t (current, neighbours and the next few), for preloading. */
  photosAround(t, ahead = 3) {
    const { segments } = this.timeline;
    const index = this.segmentAt(t);
    return segments.slice(Math.max(0, index - 1), index + ahead + 1).map((segment) => segment.photo);
  }

  ensure(t, ahead = 3) {
    return this.store.ensure(this.photosAround(t, ahead));
  }

  /** Segments with a video clip that may be on screen at t (including during transitions). */
  clipsAt(t) {
    const { segments } = this.timeline;
    const index = this.segmentAt(t);
    return [segments[index - 1], segments[index], segments[index + 1]].filter(
      (segment) => segment?.clip && t >= segment.start - (segment.transition?.duration || 0) - 0.05 && t <= segment.end + 2,
    );
  }

  clipTime(segment, t) {
    return Math.min(Math.max(segment.clip.start + (t - segment.start), 0), Math.max(0, segment.clip.length - 0.05));
  }

  /** Everything needed to draw frame t exactly: photos decoded and clips seeked (for export and paused preview). */
  async prepareFrame(t) {
    await this.ensure(t, 2);
    await Promise.all(this.clipsAt(t).map((segment) => this.store.seekClip(segment.photo.id, this.clipTime(segment, t))));
  }

  /** While playing in real time: keep clips playing in step with t. */
  syncClips(t, playing) {
    this.store.syncClips(playing === null ? [] : this.clipsAt(t).map((segment) => ({ id: segment.photo.id, time: this.clipTime(segment, t) })), Boolean(playing));
  }

  /** `scale` lets the preview draw into a smaller canvas with the same coordinates. */
  draw(ctx, t, scale = 1) {
    const { width: W, height: H, segments, duration } = this.timeline;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    // Beat "punch": a quick zoom on accents.
    const punch = this.punchAt(t);
    if (punch !== 1) {
      ctx.translate(W / 2, H / 2);
      ctx.scale(punch, punch);
      ctx.translate(-W / 2, -H / 2);
    }

    const index = this.segmentAt(t);
    const current = segments[index];
    const next = segments[index + 1];
    const incoming = current.transition && t < current.start + current.transition.duration / 2 ? { from: segments[index - 1], to: current } : null;
    const outgoing = next?.transition && t >= next.start - next.transition.duration / 2 ? { from: current, to: next } : null;
    const pair = incoming || outgoing;
    let shown = current; // the segment that mostly fills the screen, for overlays

    if (pair && pair.to.transition.duration > 0) {
      const { type, duration: d, direction } = pair.to.transition;
      const p = clamp01((t - (pair.to.start - d / 2)) / d);
      this.drawTransition(ctx, type, p, direction, pair.from, pair.to, t);
      shown = p < 0.5 ? pair.from : pair.to;
    } else {
      this.drawSegment(ctx, current, t);
    }
    ctx.restore();
    this.drawOverlays(ctx, shown, t);

    // Texture and finishing touches (not affected by punch zoom).
    ctx.save();
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, W, H);
    if (this.grain) {
      ctx.globalAlpha = this.style.grain;
      ctx.globalCompositeOperation = 'overlay';
      const offsetX = Math.floor(Math.random() * 256);
      const offsetY = Math.floor(Math.random() * 256);
      const pattern = ctx.createPattern(this.grain, 'repeat');
      ctx.translate(-offsetX, -offsetY);
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, W + 256, H + 256);
    }
    ctx.restore();
    // Fade in from black and out to black.
    const fade = Math.max(clamp01(1 - t / 0.5), clamp01((t - (duration - 0.9)) / 0.9));
    if (fade > 0) {
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Retro date stamp and corner signature, on photo segments only (not the title or ending cards). */
  drawOverlays(ctx, segment, t) {
    const { dateStamp, corner } = this.overlays;
    if ((!dateStamp && !corner) || segment?.kind !== 'photo') return;
    const { width: W, height: H } = this.timeline;
    const u = this.unit;
    const margin = 54 * u;
    const appear = Math.min(clamp01((t - segment.start + 0.2) / 0.3), clamp01((segment.end - t + 0.2) / 0.3));
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    if (dateStamp && segment.photo?.displayDate) {
      ctx.globalAlpha = 0.92 * appear;
      ctx.font = `700 ${34 * u}px ${STAMP_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffab3d';
      ctx.shadowColor = 'rgba(255,120,20,0.85)';
      ctx.shadowBlur = 10 * u;
      ctx.fillText(stampFormatter.format(segment.photo.displayDate).toUpperCase().replace(/[.,]/g, ''), W - margin, H - 44 * u);
    }
    if (corner) {
      ctx.globalAlpha = 0.85 * appear;
      ctx.font = `italic 600 ${40 * u}px ${DISPLAY_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 12 * u;
      ctx.fillText(corner, margin, margin + 30 * u);
    }
    ctx.restore();
  }

  punchAt(t) {
    const { punches } = this.timeline;
    if (!punches.length) return 1;
    let low = 0;
    let high = punches.length - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (punches[mid] <= t) {
        found = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
    if (found === -1) return 1;
    const since = t - punches[found];
    if (since > PUNCH_SECONDS) return 1;
    return 1 + PUNCH_AMOUNT * (1 - since / PUNCH_SECONDS) ** 2;
  }

  /** Progress of a segment's movement, running through its transitions so motion never stops. */
  motionProgress(segment, t) {
    const before = (segment.transition?.duration || 0) / 2;
    const nextSegment = this.timeline.segments[segment.index + 1];
    const after = (nextSegment?.transition?.duration || 0) / 2;
    const from = segment.start - before;
    const to = segment.end + after;
    return clamp01((t - from) / Math.max(to - from, 0.001));
  }

  drawSegment(ctx, segment, t, options = {}) {
    if (segment.kind === 'intro') return this.drawIntro(ctx, segment, t, options);
    if (segment.kind === 'outro') return this.drawOutro(ctx, segment, t, options);
    this.drawPhoto(ctx, segment, t, options);
    this.drawLowerThird(ctx, segment, t, options.alpha ?? 1);
    return undefined;
  }

  /** Draw a photo with its camera move. options: alpha, scale, offsetX, offsetY, soft, blurSpread */
  drawPhoto(ctx, segment, t, { alpha = 1, scale = 1, offsetX = 0, offsetY = 0, soft = false, blurSpread = 0, dim = 0 } = {}) {
    const { width: W, height: H } = this.timeline;
    const image = this.store.get(segment.photo?.id);
    if (!image) return;
    const progress = easeInOutSine(this.motionProgress(segment, t));
    const motion = segment.motion;
    const source = soft ? image.soft : image.main;
    ctx.save();
    ctx.globalAlpha = alpha;

    if (motion.mode === 'contain') {
      // Blurred, enlarged copy fills the frame; the whole photo floats on top.
      const backdropScale = 1.15 + motion.amount * progress;
      drawCover(ctx, image.backdrop, image.width, image.height, W, H, backdropScale * scale, 0, 0, offsetX, offsetY);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, 0, W, H);
      const fit = Math.min((W * 0.92) / image.width, (H * 0.92) / image.height) * (1 + motion.amount * 0.6 * progress) * scale;
      const w = image.width * fit;
      const h = image.height * fit;
      const x = (W - w) / 2 + offsetX + motion.direction * motion.amount * 0.2 * W * (progress - 0.5);
      const y = (H - h) / 2 + offsetY;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 50 * this.unit;
      ctx.shadowOffsetY = 18 * this.unit;
      drawWithSpread(ctx, source, x, y, w, h, blurSpread);
    } else {
      let zoom = 1;
      let fx = motion.focusX || 0;
      let fy = motion.focusY || 0;
      if (motion.kind === 'pushIn') zoom = 1.02 + motion.amount * progress;
      else if (motion.kind === 'pushOut') zoom = 1.02 + motion.amount * (1 - progress);
      else if (motion.kind === 'panX') {
        zoom = 1.04;
        fx = motion.direction * (progress * 2 - 1) * 0.9;
        fy = 0;
      } else if (motion.kind === 'panY') {
        zoom = 1.04;
        fy = motion.direction * (progress * 2 - 1) * 0.9;
        fx = 0;
      }
      if (motion.kind === 'pushIn' || motion.kind === 'pushOut') {
        // Drift gently toward the focus point while zooming.
        fx *= progress;
        fy *= progress;
      }
      drawCover(ctx, source, image.width, image.height, W, H, zoom * scale, fx, fy, offsetX, offsetY, blurSpread);
    }
    if (dim > 0) {
      ctx.globalAlpha = alpha * dim;
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  drawLowerThird(ctx, segment, t, alpha) {
    if (!segment.lower) return;
    const { width: W, height: H } = this.timeline;
    const appear = clamp01((t - segment.start - 0.3) / 0.45);
    const leave = clamp01((segment.end - t - 0.15) / 0.35);
    const visible = Math.min(appear, leave) * alpha;
    if (visible <= 0) return;
    const u = this.unit;
    const rise = (1 - easeOutCubic(Math.min(appear, 1))) * 24 * u;
    ctx.save();
    ctx.globalAlpha = visible;
    const bandHeight = 260 * u;
    const gradient = ctx.createLinearGradient(0, H - bandHeight, 0, H);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, H - bandHeight, W, bandHeight);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 12 * u;
    const baseline = H - (this.timeline.height > this.timeline.width ? 230 : 90) * u + rise;
    if (segment.lower.kind === 'date') {
      ctx.font = `italic 600 ${58 * u}px ${DISPLAY_FONT}`;
      ctx.fillText(segment.lower.text, W / 2, baseline);
    } else {
      ctx.font = `500 ${38 * u}px ${SANS_FONT}`;
      wrapText(ctx, segment.lower.text, W / 2, baseline, W * 0.82, 48 * u, true);
    }
    ctx.restore();
  }

  drawIntro(ctx, segment, t, options) {
    const { width: W, height: H, title, subtitle } = this.timeline;
    const u = this.unit;
    if (segment.photo) this.drawPhoto(ctx, segment, t, { ...options, dim: 0.5 });
    const alpha = options.alpha ?? 1;
    const local = t - segment.start;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 24 * u;
    const cy = H / 2;
    const titleStyle = this.style.titleStyle;

    if (titleStyle === 'pop' || titleStyle === 'bold') {
      const size = Math.min(150 * u, (W * 0.84) / Math.max(title.length * 0.62, 1));
      const pop = easeOutBack(clamp01(local / 0.55));
      ctx.save();
      ctx.translate(W / 2, cy - 20 * u);
      ctx.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
      ctx.globalAlpha = alpha * clamp01(local / 0.25);
      ctx.font = `600 ${size}px ${SANS_FONT}`;
      if (titleStyle === 'pop') {
        ctx.shadowColor = this.style.accent;
        ctx.shadowBlur = 40 * u;
      }
      ctx.fillText(title.toUpperCase(), 0, 0);
      ctx.restore();
      const bar = easeOutCubic(clamp01((local - 0.35) / 0.5));
      ctx.fillStyle = this.style.accent;
      ctx.fillRect(W / 2 - (W * 0.18 * bar) / 2, cy + size * 0.55, W * 0.18 * bar, 6 * u);
    } else {
      // Serif titles appear letter by letter.
      const size = Math.min(140 * u, (W * 0.86) / Math.max(title.length * 0.42, 1));
      ctx.font = `${titleStyle === 'serif' ? 'italic ' : ''}600 ${size}px ${DISPLAY_FONT}`;
      const letters = [...title];
      const widths = letters.map((letter) => ctx.measureText(letter).width);
      const total = widths.reduce((a, b) => a + b, 0);
      let x = W / 2 - total / 2;
      ctx.textAlign = 'left';
      letters.forEach((letter, i) => {
        const appear = easeOutCubic(clamp01((local - 0.15 - i * 0.045) / 0.6));
        ctx.globalAlpha = alpha * appear;
        ctx.fillText(letter, x, cy - 20 * u + (1 - appear) * 26 * u);
        x += widths[i];
      });
      ctx.textAlign = 'center';
      const line = easeOutCubic(clamp01((local - 0.6) / 0.8));
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillRect(W / 2 - (W * 0.12 * line) / 2, cy + size * 0.5, W * 0.12 * line, 2 * u);
    }
    if (subtitle) {
      ctx.globalAlpha = alpha * clamp01((local - 0.7) / 0.6) * 0.85;
      ctx.font = `500 ${26 * u}px ${SANS_FONT}`;
      ctx.shadowBlur = 10 * u;
      drawTracked(ctx, subtitle.toUpperCase(), W / 2, cy + 150 * u, 5 * u);
    }
    ctx.restore();
  }

  drawOutro(ctx, segment, t, options) {
    const { width: W, height: H, endTitle: title, endLine } = this.timeline;
    const u = this.unit;
    const alpha = options.alpha ?? 1;
    const image = this.store.get(segment.photo?.id);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (image) drawCover(ctx, image.backdrop, image.width, image.height, W, H, 1.2 + 0.05 * this.motionProgress(segment, t), 0, 0, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, W, H);
    const local = t - segment.start;
    const appear = easeOutCubic(clamp01((local - 0.2) / 0.8));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = alpha * appear;
    ctx.font = `italic 600 ${Math.min(110 * u, (W * 0.8) / Math.max(title.length * 0.42, 1))}px ${DISPLAY_FONT}`;
    ctx.fillText(title, W / 2, H / 2 - 30 * u + (1 - appear) * 20 * u);
    if (endLine) {
      ctx.globalAlpha = alpha * appear * 0.75;
      ctx.font = `500 ${24 * u}px ${SANS_FONT}`;
      drawTracked(ctx, endLine.toUpperCase(), W / 2, H / 2 + 70 * u, 6 * u);
    }
    ctx.restore();
  }

  drawTransition(ctx, type, p, direction, from, to, t) {
    const { width: W, height: H } = this.timeline;
    switch (type) {
      case 'flash': {
        if (p < 0.5) this.drawSegment(ctx, from, t);
        else this.drawSegment(ctx, to, t, { scale: 1 + 0.06 * (1 - (p - 0.5) * 2) });
        overlay(ctx, W, H, '#fff', (1 - Math.abs(p - 0.5) * 2) ** 1.5 * 0.95);
        break;
      }
      case 'whip': {
        const e = easeInOutCubic(p);
        const speed = 1 - Math.abs(p - 0.5) * 2; // fastest in the middle
        const spread = speed * 0.06 * W;
        this.drawSegment(ctx, from, t, { offsetX: -direction * e * W, blurSpread: spread });
        this.drawSegment(ctx, to, t, { offsetX: direction * (1 - e) * W, blurSpread: spread });
        break;
      }
      case 'zoomThrough': {
        const e = easeInOutCubic(p);
        this.drawSegment(ctx, from, t, { scale: 1 + 1.3 * e * e, alpha: 1 - clamp01((p - 0.25) / 0.5) });
        this.drawSegment(ctx, to, t, { scale: 0.82 + 0.18 * easeOutCubic(p), alpha: clamp01((p - 0.3) / 0.5) });
        overlay(ctx, W, H, '#fff', Math.sin(Math.PI * p) * 0.25);
        break;
      }
      case 'blurDissolve': {
        if (p < 0.5) {
          const q = easeInOutSine(p * 2);
          this.drawSegment(ctx, from, t, { soft: true });
          this.drawSegment(ctx, from, t, { alpha: 1 - q });
        } else {
          const q = easeInOutSine((p - 0.5) * 2);
          this.drawSegment(ctx, from, t, { soft: true });
          this.drawSegment(ctx, to, t, { soft: true, alpha: q });
          this.drawSegment(ctx, to, t, { alpha: clamp01(q * 1.4 - 0.4) });
        }
        break;
      }
      case 'lightLeak':
      case 'filmBurn': {
        this.drawSegment(ctx, from, t);
        this.drawSegment(ctx, to, t, { alpha: easeInOutSine(clamp01((p - 0.2) / 0.6)) });
        drawLight(ctx, W, H, p, direction, type === 'filmBurn');
        break;
      }
      case 'crossfade':
      default: {
        this.drawSegment(ctx, from, t);
        this.drawSegment(ctx, to, t, { alpha: easeInOutSine(p) });
      }
    }
  }
}

/** Fill the frame with the image (cropping), zoomed by `scale`, panned by focus (-1…1) and offsets. */
function drawCover(ctx, source, imageWidth, imageHeight, W, H, scale, focusX, focusY, offsetX, offsetY, blurSpread = 0) {
  const base = Math.max(W / imageWidth, H / imageHeight) * scale;
  const w = imageWidth * base;
  const h = imageHeight * base;
  const x = (W - w) / 2 - ((w - W) / 2) * focusX + offsetX;
  const y = (H - h) / 2 - ((h - H) / 2) * focusY + offsetY;
  drawWithSpread(ctx, source, x, y, w, h, blurSpread);
}

/** Draw an image, smeared sideways when `spread` > 0 (motion blur for whip pans). */
function drawWithSpread(ctx, source, x, y, w, h, spread) {
  if (spread < 2) {
    ctx.drawImage(source, x, y, w, h);
    return;
  }
  const copies = 5;
  const base = ctx.globalAlpha;
  ctx.drawImage(source, x, y, w, h);
  for (let i = 0; i < copies; i += 1) {
    const offset = ((i / (copies - 1)) * 2 - 1) * spread;
    ctx.globalAlpha = base * 0.28;
    ctx.drawImage(source, x + offset, y, w, h);
  }
  ctx.globalAlpha = base;
}

function overlay(ctx, W, H, color, alpha) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** Warm light sweeping across the frame (light leak), or a hotter flare (film burn). */
function drawLight(ctx, W, H, p, direction, hot) {
  const strength = Math.sin(Math.PI * p);
  if (strength <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = hot ? 'lighter' : 'screen';
  const cx = W * (direction > 0 ? -0.2 + 1.4 * p : 1.2 - 1.4 * p);
  const blobs = hot
    ? [
        [cx, H * 0.4, Math.max(W, H) * 0.7, `rgba(255,120,40,${0.75 * strength})`],
        [cx, H * 0.45, Math.max(W, H) * 0.35, `rgba(255,236,200,${0.85 * strength})`],
      ]
    : [
        [cx, H * 0.3, Math.max(W, H) * 0.6, `rgba(255,150,70,${0.6 * strength})`],
        [W - cx, H * 0.75, Math.max(W, H) * 0.5, `rgba(255,90,140,${0.35 * strength})`],
      ];
  for (const [x, y, r, color] of blobs) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function drawTracked(ctx, text, centerX, y, tracking) {
  const letters = [...text];
  const widths = letters.map((letter) => ctx.measureText(letter).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (letters.length - 1);
  let x = centerX - total / 2;
  const align = ctx.textAlign;
  ctx.textAlign = 'left';
  letters.forEach((letter, i) => {
    ctx.fillText(letter, x, y);
    x += widths[i] + tracking;
  });
  ctx.textAlign = align;
}

/** Up to two centred lines; `upward` grows the block upward from the baseline. */
function wrapText(ctx, text, x, y, maxWidth, lineHeight, upward) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  if (lines.length > 2) shown[1] = `${shown[1].replace(/\s+\S*$/, '')}…`;
  const startY = upward ? y - (shown.length - 1) * lineHeight : y;
  shown.forEach((text, i) => ctx.fillText(text, x, startY + i * lineHeight));
}

function makeGrain() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const data = ctx.createImageData(size, size);
  for (let i = 0; i < data.data.length; i += 4) {
    const value = 128 + (Math.random() - 0.5) * 255;
    data.data[i] = value;
    data.data[i + 1] = value;
    data.data[i + 2] = value;
    data.data[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

function makeVignette(W, H, strength) {
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const radius = Math.hypot(W, H) / 2;
  const gradient = ctx.createRadialGradient(W / 2, H / 2, radius * 0.45, W / 2, H / 2, radius);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
  return canvas;
}
