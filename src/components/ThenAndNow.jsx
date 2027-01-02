import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeftRight, ChevronsLeftRight, Download, History, LoaderCircle, Share2, X } from 'lucide-react';
import { ImageStore } from '../video/imageStore.js';
import { loadVideoFonts } from '../video/renderer.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { formatDate, getThumbnailSources } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';
import FallbackImage from './FallbackImage.jsx';

const EXPORT_LONG_SIDE = 2000;
const PREVIEW_LONG_SIDE = 1400;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const serif = (size) => `600 ${Math.round(size)}px "Cormorant Garamond", Georgia, serif`;
const serifItalic = (size) => `italic 600 ${Math.round(size)}px "Cormorant Garamond", Georgia, serif`;
const sans = (size) => `600 ${Math.round(size)}px Inter, system-ui, sans-serif`;

// ---- words -----------------------------------------------------------------------------------

const yearLabel = (photo, fallback) => (photo?.displayDate ? String(photo.displayDate.getFullYear()) : fallback);

/** "6 years apart", "8 months apart", "12 days apart" — or '' when a date is missing. */
function apartText(a, b) {
  const first = a?.displayDate;
  const second = b?.displayDate;
  if (!first || !second) return '';
  const [older, newer] = first <= second ? [first, second] : [second, first];
  const years = newer.getFullYear() - older.getFullYear();
  const months = years * 12 + newer.getMonth() - older.getMonth() - (newer.getDate() < older.getDate() ? 1 : 0);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'} apart`;
  if (years >= 2) return plural(years, 'year');
  if (months >= 12) return plural(Math.floor(months / 12), 'year');
  if (months >= 1) return plural(months, 'month');
  const days = Math.round((newer - older) / 86400000);
  return days >= 1 ? plural(days, 'day') : 'The same day';
}

const fileName = (thenLabel, nowLabel) => `Then and now ${thenLabel === nowLabel ? thenLabel : `${thenLabel}–${nowLabel}`}`.replace(/[\\/:*?"<>|]+/g, '_').trim() + '.jpg';

// ---- drawing ---------------------------------------------------------------------------------

const orientation = (image) => (!image ? 'square' : image.width / image.height > 1.05 ? 'landscape' : image.width / image.height < 0.95 ? 'portrait' : 'square');

/** One frame shape that suits both photos. */
function commonAspect(a, b) {
  const oa = orientation(a);
  const ob = orientation(b);
  if (oa === 'portrait' && ob === 'portrait') return 4 / 5;
  if (oa === 'landscape' && ob === 'landscape') return 3 / 2;
  if (oa === ob) return 1;
  return oa === 'square' || ob === 'square' ? (oa === 'portrait' || ob === 'portrait' ? 4 / 5 : 4 / 3) : 1;
}

/** Draw a photo into a box: cropped to fill it, or whole on a blurred copy of itself. */
function drawPhoto(ctx, image, x, y, w, h, fit) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (!image) {
    ctx.fillStyle = '#2a2624';
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    return;
  }
  const cover = Math.max(w / image.width, h / image.height);
  if (fit === 'whole') {
    const backdrop = image.backdrop || image.main;
    const bw = image.width * cover * 1.08;
    const bh = image.height * cover * 1.08;
    ctx.drawImage(backdrop, x + (w - bw) / 2, y + (h - bh) / 2, bw, bh);
    const scale = Math.min(w / image.width, h / image.height);
    const dw = image.width * scale;
    const dh = image.height * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.main, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    const dw = image.width * cover;
    const dh = image.height * cover;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.main, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  ctx.restore();
}

/** Size of the downloadable picture for a layout, before scaling to the long side. */
function compositionSize(layout, aspect) {
  const panelW = 1000;
  const panelH = panelW / aspect;
  const divider = 8;
  const W = layout === 'row' ? panelW * 2 + divider : panelW;
  const H0 = layout === 'row' ? panelH : panelH * 2 + divider;
  const footer = Math.max(W, H0) * 0.075;
  return { panelW, panelH, divider, footer, W, H: H0 + footer };
}

/** The two photos next to (or above) each other, with year labels and how far apart they are. */
function drawComposition(ctx, { then, now, thenLabel, nowLabel, subtitle, layout, aspect, fit, longSide }) {
  const size = compositionSize(layout, aspect);
  const scale = longSide / Math.max(size.W, size.H);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(scale, scale);
  const { panelW, panelH, divider, footer, W, H } = size;
  ctx.fillStyle = '#141211';
  ctx.fillRect(0, 0, W, H);
  const panels = [
    { image: then, word: 'THEN', label: thenLabel, x: 0, y: 0 },
    { image: now, word: 'NOW', label: nowLabel, x: layout === 'row' ? panelW + divider : 0, y: layout === 'row' ? 0 : panelH + divider },
  ];
  const unit = Math.min(panelW, panelH);
  for (const panel of panels) {
    drawPhoto(ctx, panel.image, panel.x, panel.y, panelW, panelH, fit);
    // a soft shade at the bottom so the label reads on any photo
    const shade = ctx.createLinearGradient(0, panel.y + panelH * 0.62, 0, panel.y + panelH);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = shade;
    ctx.fillRect(panel.x, panel.y + panelH * 0.6, panelW, panelH * 0.4);
    const pad = unit * 0.06;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = unit * 0.02;
    const big = unit * 0.14;
    ctx.font = serif(big);
    ctx.fillText(panel.label, panel.x + pad, panel.y + panelH - pad, panelW - pad * 2);
    ctx.font = sans(unit * 0.032);
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(unit * 0.008)}px`;
    ctx.globalAlpha = 0.85;
    ctx.fillText(panel.word, panel.x + pad + unit * 0.004, panel.y + panelH - pad - big * 0.82);
    ctx.globalAlpha = 1;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.shadowColor = 'transparent';
  }
  // thin divider
  ctx.fillStyle = '#f5f0ea';
  if (layout === 'row') ctx.fillRect(panelW, 0, divider, panelH);
  else ctx.fillRect(0, panelH, panelW, divider);
  // footer
  ctx.fillStyle = '#f5f0ea';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = serifItalic(footer * 0.46);
  ctx.fillText(subtitle || 'Then & now', W / 2, H - footer / 2, W * 0.9);
  ctx.restore();
  return { width: Math.round(W * scale), height: Math.round(H * scale) };
}

function compositionPixels(layout, aspect, longSide) {
  const size = compositionSize(layout, aspect);
  const scale = longSide / Math.max(size.W, size.H);
  return { width: Math.round(size.W * scale), height: Math.round(size.H * scale) };
}

// ---- UI --------------------------------------------------------------------------------------

function Label({ children }) {
  return <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">{children}</h3>;
}

function Choice({ label, options, value, onChange }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          role="radio"
          aria-checked={value === option.key}
          onClick={() => onChange(option.key)}
          className={`h-10 min-w-0 cursor-pointer truncate rounded-xl border px-2 text-xs font-semibold transition-colors ${value === option.key ? 'border-white bg-white/10' : 'border-white/10 text-white/70 hover:border-white/30'}`}
        >
          {option.name}
        </button>
      ))}
    </div>
  );
}

function PhotoPicker({ label, photos, value, onChange }) {
  return (
    <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1" role="radiogroup" aria-label={label}>
      {photos.map((item, index) => {
        const selected = item.id === value;
        const date = item.displayDate ? formatDate(item.displayDate, { short: true }) : 'No date';
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${item.title || `Photo ${index + 1}`}, ${date}`}
            title={date}
            onClick={() => onChange(item.id)}
            className={`relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-lg transition ${selected ? 'ring-2 ring-white ring-offset-2 ring-offset-stone-900' : 'opacity-60 hover:opacity-100'}`}
          >
            <FallbackImage sources={getThumbnailSources(item, 160)} alt="" rotate={item.rotate || 0} className="h-full w-full object-cover" />
            {item.displayDate && <span className="absolute inset-x-0 bottom-0 bg-black/55 text-center text-[9px] font-semibold leading-4">{item.displayDate.getFullYear()}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Compare two photos taken years apart: a slider over one frame, or side by side. */
export default function ThenAndNow({ photos: allPhotos, onClose, onToast }) {
  const photos = useMemo(() => {
    const stills = allPhotos.filter((photo) => !photo.isVideo);
    // oldest first; undated photos keep their order at the end
    return stills
      .map((photo, index) => ({ photo, index }))
      .sort((a, b) => {
        const da = a.photo.displayDate;
        const db = b.photo.displayDate;
        if (da && db) return da - db || a.index - b.index;
        if (da) return -1;
        if (db) return 1;
        return a.index - b.index;
      })
      .map(({ photo }) => photo);
  }, [allPhotos]);

  const [thenId, setThenId] = useState(() => {
    const dated = photos.filter((photo) => photo.displayDate);
    return (dated.length >= 2 ? dated[0] : photos[0])?.id;
  });
  const [nowId, setNowId] = useState(() => {
    const dated = photos.filter((photo) => photo.displayDate);
    const pick = dated.length >= 2 ? dated[dated.length - 1] : photos[photos.length - 1];
    return pick?.id;
  });
  const thenPhoto = photos.find((photo) => photo.id === thenId) || photos[0] || null;
  const nowPhoto = photos.find((photo) => photo.id === nowId && photo.id !== thenPhoto?.id) || photos.find((photo) => photo.id !== thenPhoto?.id) || null;

  const [mode, setMode] = useState('slider');
  const [fit, setFit] = useState('fill');
  const [layoutChoice, setLayoutChoice] = useState(null); // null = automatic
  const [position, setPosition] = useState(50);
  const [images, setImages] = useState(null); // [then, now]
  const [loadError, setLoadError] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [store] = useState(() => new ImageStore({ apiKey: getDriveConfig().apiKey, look: null }));
  const frameRef = useRef(null);
  const thenCanvasRef = useRef(null);
  const nowCanvasRef = useRef(null);
  const sideCanvasRef = useRef(null);
  const draggingRef = useRef(null);

  useEffect(() => lockScroll(), []);
  useEffect(() => () => store.dispose(), [store]);
  useEffect(() => {
    let cancelled = false;
    loadVideoFonts().finally(() => !cancelled && setFontsReady(true));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!thenPhoto || !nowPhoto) return undefined;
    let cancelled = false;
    setImages(null);
    setLoadError(false);
    store
      .ensure([thenPhoto, nowPhoto])
      .then(() => {
        if (cancelled) return;
        const ready = [store.get(thenPhoto.id), store.get(nowPhoto.id)];
        if (!ready[0] || !ready[1]) setLoadError(true);
        setImages(ready);
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [thenPhoto, nowPhoto, store]);

  const thenImage = images?.[0] || null;
  const nowImage = images?.[1] || null;
  const aspect = useMemo(() => commonAspect(thenImage, nowImage), [thenImage, nowImage]);
  const bothLandscape = orientation(thenImage) === 'landscape' && orientation(nowImage) === 'landscape';
  const layout = layoutChoice || (bothLandscape ? 'column' : 'row');
  const thenLabel = yearLabel(thenPhoto, 'Then');
  const nowLabel = yearLabel(nowPhoto, 'Now');
  const subtitle = apartText(thenPhoto, nowPhoto);
  const sameYear = thenLabel === nowLabel && thenPhoto?.displayDate && nowPhoto?.displayDate;
  // With both photos in the same year, the full date tells them apart better than the year.
  const thenText = sameYear ? formatDate(thenPhoto.displayDate, { short: true }) : thenLabel;
  const nowText = sameYear ? formatDate(nowPhoto.displayDate, { short: true }) : nowLabel;

  const sliderSize = useMemo(() => {
    const width = aspect >= 1 ? PREVIEW_LONG_SIDE : Math.round(PREVIEW_LONG_SIDE * aspect);
    return { width, height: Math.round(width / aspect) };
  }, [aspect]);

  // Slider: both photos drawn once into the same frame; the divider only changes a clip-path.
  useEffect(() => {
    if (mode !== 'slider' || !images) return;
    for (const [ref, image] of [[thenCanvasRef, thenImage], [nowCanvasRef, nowImage]]) {
      const canvas = ref.current;
      if (canvas) drawPhoto(canvas.getContext('2d'), image, 0, 0, canvas.width, canvas.height, fit);
    }
  }, [mode, images, thenImage, nowImage, fit, sliderSize]);

  const composition = useMemo(
    () => ({ then: thenImage, now: nowImage, thenLabel: thenText, nowLabel: nowText, subtitle, layout, aspect, fit }),
    [thenImage, nowImage, thenText, nowText, subtitle, layout, aspect, fit],
  );
  const sidePixels = compositionPixels(layout, aspect, PREVIEW_LONG_SIDE);
  const exportPixels = compositionPixels(layout, aspect, EXPORT_LONG_SIDE);

  useEffect(() => {
    if (mode !== 'side' || !images) return;
    const canvas = sideCanvasRef.current;
    if (canvas) drawComposition(canvas.getContext('2d'), { ...composition, longSide: PREVIEW_LONG_SIDE });
  }, [mode, images, composition, fontsReady]);

  // ---- slider interaction ----
  const positionFrom = (clientX) => {
    const rect = frameRef.current.getBoundingClientRect();
    return clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
  };
  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    draggingRef.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setPosition(positionFrom(event.clientX));
  };
  const onPointerMove = (event) => {
    if (draggingRef.current !== event.pointerId) return;
    setPosition(positionFrom(event.clientX));
  };
  const endDrag = (event) => {
    if (draggingRef.current === event.pointerId) draggingRef.current = null;
  };
  const onHandleKey = (event) => {
    const big = event.shiftKey ? 10 : 2;
    const moves = { ArrowLeft: -big, ArrowDown: -big, ArrowRight: big, ArrowUp: big, PageDown: -10, PageUp: 10 };
    if (event.key in moves) setPosition((value) => clamp(value + moves[event.key], 0, 100));
    else if (event.key === 'Home') setPosition(0);
    else if (event.key === 'End') setPosition(100);
    else return;
    event.preventDefault();
  };

  // ---- choosing photos ----
  const chooseThen = (id) => {
    if (id === nowPhoto?.id) setNowId(thenPhoto?.id);
    setThenId(id);
  };
  const chooseNow = (id) => {
    if (id === thenPhoto?.id) setThenId(nowPhoto?.id);
    setNowId(id);
  };
  const swap = () => {
    setThenId(nowPhoto?.id);
    setNowId(thenPhoto?.id);
  };

  // ---- export ----
  const render = useCallback(async () => {
    const canvas = document.createElement('canvas');
    const pixels = compositionPixels(composition.layout, composition.aspect, EXPORT_LONG_SIDE);
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    drawComposition(canvas.getContext('2d'), { ...composition, longSide: EXPORT_LONG_SIDE });
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  }, [composition]);

  const download = async () => {
    setSaving(true);
    try {
      const blob = await render();
      if (!blob) throw new Error('empty');
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), { href: url, download: fileName(thenLabel, nowLabel) });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      onToast?.('Image saved');
    } catch {
      onToast?.('The image couldn’t be saved');
    } finally {
      setSaving(false);
    }
  };

  const canShare = typeof navigator !== 'undefined' && navigator.canShare?.({ files: [new File([new Blob()], 'a.jpg', { type: 'image/jpeg' })] });
  const share = async () => {
    setSaving(true);
    try {
      const blob = await render();
      await navigator.share({ files: [new File([blob], fileName(thenLabel, nowLabel), { type: 'image/jpeg' })], title: subtitle ? `Then and now · ${subtitle}` : 'Then and now' });
    } catch {
      // cancelled
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [onClose]);

  const ready = Boolean(images) && !loadError;
  const notEnough = !thenPhoto || !nowPhoto;
  const previewWidth = (ratio) => `min(100%, calc(min(66vh, 760px) * ${ratio}))`;

  const overlays = (
    <>
      {!notEnough && !images && !loadError && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-stone-950/70 text-sm">
          <LoaderCircle className="h-7 w-7 animate-spin" />
          Preparing photos…
        </div>
      )}
      {(loadError || notEnough) && (
        <div className="absolute inset-0 flex items-center justify-center bg-stone-950/85 p-6 text-center text-sm text-white/80">
          {notEnough ? 'Choose at least two photos (not videos) to compare.' : 'The photos couldn’t be downloaded from Google Drive. Check your connection and try again.'}
        </div>
      )}
    </>
  );

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Then and now"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <History className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Then &amp; now</p>
            <p className="truncate text-xs text-white/55">{notEnough ? 'Two photos, side by side' : `${thenText} → ${nowText}${subtitle ? ` · ${subtitle}` : ''}`}</p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label="Close" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden lg:flex-row lg:overflow-hidden">
        <div className="flex min-w-0 flex-col items-center justify-center gap-3 p-4 sm:p-6 lg:flex-1">
          {mode === 'slider' ? (
            <div
              ref={frameRef}
              className="relative cursor-ew-resize touch-pan-y select-none overflow-hidden rounded-xl bg-stone-900 shadow-2xl ring-1 ring-white/10"
              style={{ aspectRatio: `${sliderSize.width} / ${sliderSize.height}`, width: previewWidth(aspect) }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <canvas ref={nowCanvasRef} width={sliderSize.width} height={sliderSize.height} className="absolute inset-0 h-full w-full" aria-label={`Now: ${nowText}`} role="img" />
              <canvas
                ref={thenCanvasRef}
                width={sliderSize.width}
                height={sliderSize.height}
                className="absolute inset-0 h-full w-full"
                style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
                aria-label={`Then: ${thenText}`}
                role="img"
              />
              {ready && (
                <>
                  <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold backdrop-blur-sm" style={{ opacity: position < 12 ? 0 : 1 }}>
                    <span className="mr-1.5 text-white/60">Then</span>
                    {thenText}
                  </span>
                  <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold backdrop-blur-sm" style={{ opacity: position > 88 ? 0 : 1 }}>
                    <span className="mr-1.5 text-white/60">Now</span>
                    {nowText}
                  </span>
                  <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_8px_rgba(0,0,0,0.5)]" style={{ left: `${position}%` }} />
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Compare position"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(position)}
                    aria-valuetext={`${Math.round(position)}% then`}
                    onKeyDown={onHandleKey}
                    className="absolute top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-stone-900 shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-white/50"
                    style={{ left: `${position}%` }}
                  >
                    <ChevronsLeftRight className="h-5 w-5" />
                  </div>
                </>
              )}
              {overlays}
            </div>
          ) : (
            <div
              className="relative overflow-hidden rounded-xl bg-stone-900 shadow-2xl ring-1 ring-white/10"
              style={{ aspectRatio: `${sidePixels.width} / ${sidePixels.height}`, width: previewWidth(sidePixels.width / sidePixels.height) }}
            >
              <canvas ref={sideCanvasRef} width={sidePixels.width} height={sidePixels.height} className="block h-full w-full" role="img" aria-label={`Then ${thenText} and now ${nowText}, side by side`} />
              {overlays}
            </div>
          )}
          {ready && subtitle && <p className="font-display text-xl italic text-white/80">{subtitle}</p>}
        </div>

        <aside className="w-full min-w-0 shrink-0 space-y-7 border-t border-white/10 bg-stone-900/60 p-5 sm:p-6 lg:w-[24rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <section>
            <Label>Compare</Label>
            <Choice
              label="Compare mode"
              value={mode}
              onChange={setMode}
              options={[
                { key: 'slider', name: 'Slider' },
                { key: 'side', name: 'Side by side' },
              ]}
            />
          </section>

          {photos.length > 2 && (
            <section className="space-y-4">
              <div>
                <Label>Then</Label>
                <PhotoPicker label="Then photo" photos={photos} value={thenPhoto?.id} onChange={chooseThen} />
              </div>
              <div>
                <Label>Now</Label>
                <PhotoPicker label="Now photo" photos={photos} value={nowPhoto?.id} onChange={chooseNow} />
              </div>
            </section>
          )}
          {photos.length >= 2 && (
            <button type="button" onClick={swap} className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-medium hover:bg-white/15">
              <ArrowLeftRight className="h-4 w-4" />
              Swap then and now
            </button>
          )}

          <section>
            <Label>Photo fit</Label>
            <Choice
              label="Photo fit"
              value={fit}
              onChange={setFit}
              options={[
                { key: 'fill', name: 'Fill frame' },
                { key: 'whole', name: 'Whole photo' },
              ]}
            />
          </section>

          <section>
            <Label>Image layout</Label>
            <Choice
              label="Image layout"
              value={layout}
              onChange={setLayoutChoice}
              options={[
                { key: 'row', name: 'Left & right' },
                { key: 'column', name: 'Top & bottom' },
              ]}
            />
            <p className="mt-2 text-[11px] leading-snug text-white/45">Used for the downloaded image{mode === 'side' ? ' and shown in the preview' : ''}.</p>
          </section>

          <div className="space-y-2.5 border-t border-white/10 pt-6 lg:sticky lg:bottom-0 lg:-mx-6 lg:-mb-6 lg:bg-[#161311] lg:px-6 lg:pb-6">
            <button
              type="button"
              onClick={download}
              disabled={!ready || saving}
              className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Download image
            </button>
            {canShare && (
              <button type="button" onClick={share} disabled={!ready || saving} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold hover:bg-white/15 disabled:opacity-50">
                <Share2 className="h-4 w-4" />
                Share
              </button>
            )}
            <p className="text-center text-[11px] text-white/40">
              {exportPixels.width} × {exportPixels.height} px JPEG, made on your device.
            </p>
          </div>
        </aside>
      </div>
    </motion.div>
  );
}
