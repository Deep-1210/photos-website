import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, FileDown, Focus, Frame, Heart, ImageDown, LayoutGrid, LoaderCircle, Rows3, X } from 'lucide-react';
import {
  MAX_POSTER_PHOTOS,
  POSTER_BACKGROUNDS,
  POSTER_COUNTS,
  POSTER_GAPS,
  POSTER_LAYOUTS,
  POSTER_SIZES,
  drawPoster,
  drawPosterBase,
  drawPosterCell,
  layoutPoster,
  posterDimensions,
  posterPhotos,
  posterPixels,
  scaledPhoto,
  turnedSize,
} from '../print/posterLayout.js';
import { canvasJpeg, newestFirst, oldestFirst, safeFileName, saveUrl } from '../print/printUtils.js';
import { bookDateRange, mmToPt } from '../book/bookLayout.js';
import { buildPdf } from '../book/pdfWriter.js';
import { ImageStore } from '../video/imageStore.js';
import { loadVideoFonts } from '../video/renderer.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { lockScroll } from '../utils/scrollLock.js';

const JPEG_QUALITY = 0.9;
const LOAD_CONCURRENCY = 4;
const RENDER_CONCURRENCY = 3;
const HERO_EDGE = 1400; // preview copy of the big-center photo
const PREVIEW_MAX_PX = 1800; // long edge of the preview canvas, in device pixels
const LAYOUT_ICONS = { grid: LayoutGrid, mosaic: Rows3, heart: Heart, center: Focus };

const pixelRatio = () => Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
const revokeLater = (url) => setTimeout(() => URL.revokeObjectURL(url), 60000);
const thumbKey = (photo, hero = false) => `${hero ? 'hero:' : ''}${photo.id}:${photo.rotate || 0}`;

function Label({ children, id }) {
  return (
    <h3 id={id} className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
      {children}
    </h3>
  );
}

function Choice({ checked, onClick, children, label, disabled, className = '' }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-2 py-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${checked ? 'border-white bg-white/10' : 'border-white/10 text-white/70 hover:border-white/30'} ${className}`}
    >
      {children}
    </button>
  );
}

function Progress({ label, done, total, children }) {
  return (
    <div className="space-y-2" aria-live="polite">
      <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <div className="h-full rounded-full bg-white transition-[width]" style={{ width: `${(done / Math.max(1, total)) * 100}%` }} />
      </div>
      <p className="flex items-center justify-center gap-2 text-sm text-white/75">
        <LoaderCircle className="h-4 w-4 animate-spin" />
        {children}
      </p>
    </div>
  );
}

/** One big poster of many photos: grid, mosaic, heart or one large photo in the middle. */
export default function PhotoPoster({ photos: allPhotos, title: initialTitle, onClose, onToast }) {
  const stills = useMemo(() => allPhotos.filter((photo) => !photo.isVideo), [allPhotos]);
  const newest = useMemo(() => newestFirst(stills), [stills]);
  const [count, setCount] = useState(() => (stills.length <= 100 ? 'all' : 100));
  const [layout, setLayout] = useState('grid');
  const [sizeKey, setSizeKey] = useState('a2');
  const [orientation, setOrientation] = useState('portrait');
  const [themeKey, setThemeKey] = useState('white');
  const [gapKey, setGapKey] = useState('thin');
  const [showTitle, setShowTitle] = useState(true);
  const [titleText, setTitleText] = useState(initialTitle || 'Our memories');
  const chosen = useMemo(() => oldestFirst(newest.slice(0, Math.min(count === 'all' ? Infinity : count, MAX_POSTER_PHOTOS))), [newest, count]);
  const [subtitleText, setSubtitleText] = useState(() => bookDateRange(chosen));
  const [loading, setLoading] = useState(null); // { done, total } while preview photos download
  const [exporting, setExporting] = useState(null); // { done, total, phase }
  const [missing, setMissing] = useState(false);
  const [version, setVersion] = useState(0); // bumped as preview photos arrive
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [store] = useState(() => new ImageStore({ apiKey: getDriveConfig().apiKey, look: null }));
  const [thumbs] = useState(() => new Map()); // thumbKey → { main, width, height } | null (failed)
  const [fontsReady, setFontsReady] = useState(false);
  const canvasRef = useRef(null);
  const areaRef = useRef(null);
  const abortRef = useRef(null);
  const exportRef = useRef(null); // the last full-size render: { key, blob, bytes, width, height }
  const bumpRef = useRef(0);

  const dims = useMemo(() => posterDimensions(sizeKey, orientation), [sizeKey, orientation]);
  const pixels = posterPixels(dims);
  const aspect = dims.widthMm / dims.heightMm;
  const bandOn = showTitle && Boolean(titleText.trim() || subtitleText.trim());
  const plan = useMemo(() => layoutPoster(chosen, { layout, ...dims, gapKey, showTitle: bandOn }), [chosen, layout, dims, gapKey, bandOn]);
  const heroPhoto = plan.cells.find((cell) => cell.hero)?.photo || null;
  const theme = POSTER_BACKGROUNDS[themeKey];
  const exportKey = `${sizeKey}|${orientation}|${layout}|${gapKey}|${themeKey}|${bandOn}|${titleText}|${subtitleText}|${plan.cells.map((cell) => thumbKey(cell.photo)).join(',')}`;
  const skipped = Math.max(0, stills.length - MAX_POSTER_PHOTOS);

  useEffect(() => lockScroll(), []);
  useEffect(() => {
    let live = true;
    loadVideoFonts()
      .catch(() => {})
      .then(() => live && setFontsReady(true));
    return () => {
      live = false;
    };
  }, []);
  useEffect(
    () => () => {
      abortRef.current?.abort();
      store.dispose();
      thumbs.clear();
    },
    [store, thumbs],
  );

  /** Redraw the preview soon (photos arrive in bursts; a few redraws a second is plenty). */
  const bump = useCallback(() => {
    if (bumpRef.current) return;
    bumpRef.current = window.setTimeout(() => {
      bumpRef.current = 0;
      setVersion((value) => value + 1);
    }, 180);
  }, []);
  useEffect(() => () => clearTimeout(bumpRef.current), []);

  /** Download a photo and keep a small, turned copy for the preview. */
  const loadThumb = useCallback(
    async (photo, edge, hero) => {
      const key = thumbKey(photo, hero);
      if (thumbs.has(key)) return;
      const blob = await store.fetchBlob(photo);
      let value = null;
      if (blob) {
        try {
          const bitmap = await createImageBitmap(blob);
          value = scaledPhoto(bitmap, photo.rotate || 0, edge / Math.max(bitmap.width, bitmap.height));
          bitmap.close?.();
        } catch {
          value = null;
        }
      }
      if (!value) setMissing(true);
      thumbs.set(key, value);
    },
    [store, thumbs],
  );

  // Preview copies of the chosen photos (small ones: a poster of 200 only needs a few hundred pixels each).
  useEffect(() => {
    const edge = chosen.length > 100 ? 260 : chosen.length > 50 ? 340 : 460;
    const todo = chosen.filter((photo) => !thumbs.has(thumbKey(photo)));
    if (!todo.length) {
      setLoading(null);
      return undefined;
    }
    let live = true;
    let done = chosen.length - todo.length;
    let next = 0;
    setLoading({ done, total: chosen.length });
    const worker = async () => {
      while (live && next < todo.length) {
        const photo = todo[next++];
        await loadThumb(photo, edge, false);
        if (!live) return;
        done += 1;
        setLoading({ done, total: chosen.length });
        bump();
      }
    };
    Promise.all(Array.from({ length: Math.min(LOAD_CONCURRENCY, todo.length) }, worker)).then(() => {
      if (!live) return;
      setLoading(null);
      setVersion((value) => value + 1);
    });
    return () => {
      live = false;
    };
  }, [chosen, thumbs, loadThumb, bump]);

  // A sharper copy of the big photo in the middle.
  useEffect(() => {
    if (!heroPhoto || thumbs.has(thumbKey(heroPhoto, true))) return undefined;
    let live = true;
    loadThumb(heroPhoto, HERO_EDGE, true).then(() => live && bump());
    return () => {
      live = false;
    };
  }, [heroPhoto, thumbs, loadThumb, bump]);

  // Fit the preview in the space it has.
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return undefined;
    const measure = () => {
      const wide = window.matchMedia('(min-width: 1024px)').matches;
      const style = getComputedStyle(area);
      const w = area.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const h = wide ? area.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 70 : window.innerHeight * 0.62;
      setBox({ w: Math.max(100, w), h: Math.max(160, h) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const cssWidth = Math.floor(Math.min(box.w, box.h * aspect));
  const cssHeight = Math.floor(cssWidth / aspect);

  // Draw the preview.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || cssWidth <= 0) return;
    let width = Math.round(cssWidth * pixelRatio());
    let height = Math.round(width / aspect);
    const over = Math.max(width, height) / PREVIEW_MAX_PX;
    if (over > 1) {
      width = Math.round(width / over);
      height = Math.round(height / over);
    }
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    drawPoster(ctx, plan, {
      width,
      themeKey,
      title: bandOn ? titleText : '',
      subtitle: bandOn ? subtitleText : '',
      images: (id, cell) => (cell.hero && thumbs.get(thumbKey(cell.photo, true))) || thumbs.get(thumbKey(cell.photo)) || null,
    });
  }, [plan, themeKey, titleText, subtitleText, bandOn, cssWidth, aspect, version, thumbs, fontsReady]);

  /* ---------- Full-size export ---------- */

  const renderFull = async (signal) => {
    if (exportRef.current?.key === exportKey) return exportRef.current;
    const { width, height } = pixels;
    const k = width / dims.widthMm;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No canvas');
      drawPosterBase(ctx, plan, { k, themeKey, title: bandOn ? titleText : '', subtitle: bandOn ? subtitleText : '' });
      const cells = plan.cells;
      let done = 0;
      let next = 0;
      setExporting({ done, total: cells.length, phase: 'photos' });
      const worker = async () => {
        while (next < cells.length) {
          if (signal.aborted) return;
          const cell = cells[next++];
          const blob = await store.fetchBlob(cell.photo);
          let image = null;
          if (blob) {
            try {
              const bitmap = await createImageBitmap(blob);
              const turned = turnedSize(bitmap, cell.photo.rotate || 0);
              // Just enough pixels to cover the cell (decoded copies are thrown away straight after).
              const scale = Math.max((cell.w * k) / turned.width, (cell.h * k) / turned.height) * 1.02;
              image = scaledPhoto(bitmap, cell.photo.rotate || 0, scale);
              bitmap.close?.();
            } catch {
              image = null;
            }
          }
          if (signal.aborted) return;
          if (!image) setMissing(true);
          drawPosterCell(ctx, cell, image, { k, themeKey });
          if (image) {
            image.main.width = 0;
            image.main.height = 0;
          }
          done += 1;
          setExporting({ done, total: cells.length, phase: 'photos' });
        }
      };
      await Promise.all(Array.from({ length: Math.min(RENDER_CONCURRENCY, cells.length) }, worker));
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      setExporting({ done: cells.length, total: cells.length, phase: 'saving' });
      const { blob, bytes } = await canvasJpeg(canvas, JPEG_QUALITY);
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      exportRef.current = { key: exportKey, blob, bytes, width, height };
      return exportRef.current;
    } finally {
      // Free the poster's pixels (up to 160 MB uncompressed).
      canvas.width = 0;
      canvas.height = 0;
    }
  };

  const run = async (format) => {
    if (exporting || !plan.cells.length) return;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await (document.fonts?.ready || Promise.resolve());
      const poster = await renderFull(controller.signal);
      const name = titleText.trim() || 'Poster';
      if (format === 'jpeg') {
        const url = URL.createObjectURL(poster.blob);
        saveUrl(url, safeFileName(name, 'Poster', 'jpg'));
        revokeLater(url);
      } else {
        const pdf = buildPdf([{ jpeg: poster.bytes, width: poster.width, height: poster.height }], { widthPt: mmToPt(dims.widthMm), heightPt: mmToPt(dims.heightMm), title: name });
        const url = URL.createObjectURL(pdf);
        saveUrl(url, safeFileName(name, 'Poster', 'pdf'));
        revokeLater(url);
      }
      onToast?.('Poster saved');
    } catch (error) {
      if (error?.name !== 'AbortError') onToast?.('The poster couldn’t be made. Try a smaller size or fewer photos.');
    } finally {
      abortRef.current = null;
      setExporting(null);
    }
  };

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (abortRef.current) abortRef.current.abort();
      else onClose();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [onClose]);

  const shown = posterPhotos(plan).length;
  const sizeInfo = POSTER_SIZES[sizeKey];
  const notes = [];
  if (plan.repeated) notes.push(`${plan.repeated} photo${plan.repeated === 1 ? ' appears' : 's appear'} twice to complete the shape.`);
  if (plan.dropped) notes.push(`${plan.dropped} photo${plan.dropped === 1 ? ' was' : 's were'} left out to keep the shape.`);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Make a poster"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <Frame className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Poster</p>
            <p className="truncate text-xs text-white/55">
              {shown} photos · {sizeInfo.short} {sizeKey === 'square' ? '' : orientation} · {POSTER_LAYOUTS[layout].label}
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label="Close" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div ref={areaRef} className="min-w-0 p-4 sm:p-6 lg:flex lg:flex-1 lg:flex-col lg:overflow-hidden">
          {missing && (
            <p className="mb-4 rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-100/90">
              Some photos couldn’t be downloaded from Google Drive, so they show as empty boxes. Check your connection and open the poster again.
            </p>
          )}
          {plan.cells.length ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3">
              <div className="relative overflow-hidden rounded-sm shadow-2xl ring-1 ring-white/10" style={{ width: cssWidth, height: cssHeight, background: theme.paper }}>
                <canvas ref={canvasRef} className="h-full w-full" role="img" aria-label={`Poster preview: ${shown} photos in a ${POSTER_LAYOUTS[layout].label.toLowerCase()} layout`} />
              </div>
              <div className="w-full max-w-sm" style={{ minHeight: 44 }}>
                {loading ? (
                  <Progress label="Loading photos" done={loading.done} total={loading.total}>
                    Loading photos {loading.done} of {loading.total}
                  </Progress>
                ) : (
                  <p className="text-center text-[11px] text-white/45">{notes.join(' ') || 'Preview — the download is full size.'}</p>
                )}
              </div>
            </div>
          ) : (
            <p className="py-20 text-center text-sm text-white/60">Choose some photos to make a poster — videos can’t go on a printed poster.</p>
          )}
        </div>

        <aside className="w-full shrink-0 space-y-7 border-t border-white/10 bg-stone-900/60 p-5 sm:p-6 lg:w-[24rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <section>
            <Label id="poster-layout-label">Layout</Label>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Poster layout">
              {Object.entries(POSTER_LAYOUTS).map(([key, value]) => {
                const Icon = LAYOUT_ICONS[key];
                return (
                  <Choice key={key} checked={layout === key} onClick={() => setLayout(key)} label={value.label} className="flex-col items-start gap-1 px-3 py-2.5 text-left">
                    <span className="flex items-center gap-2 text-sm">
                      <Icon className="h-4 w-4 shrink-0" />
                      {value.label}
                    </span>
                    <span className="text-[11px] font-normal text-white/50">{value.hint}</span>
                  </Choice>
                );
              })}
            </div>
          </section>

          <section>
            <Label>Photos</Label>
            <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Number of photos">
              {POSTER_COUNTS.map((value) => (
                <Choice key={value} checked={count === value} onClick={() => setCount(value)} disabled={value > stills.length && value !== POSTER_COUNTS[0]} className="px-1">
                  {value}
                </Choice>
              ))}
              <Choice checked={count === 'all'} onClick={() => setCount('all')} label={`All ${Math.min(stills.length, MAX_POSTER_PHOTOS)} photos`} className="px-1">
                All
              </Choice>
            </div>
            <p className="mt-2 text-[11px] text-white/45">
              The most recent {Math.min(chosen.length, MAX_POSTER_PHOTOS)} of {stills.length}
              {skipped > 0 ? ` · posters hold up to ${MAX_POSTER_PHOTOS}` : ''}.
            </p>
          </section>

          <section>
            <Label>Size</Label>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Poster size">
              {Object.entries(POSTER_SIZES).map(([key, value]) => {
                const d = posterDimensions(key, orientation);
                const longest = Math.max(d.widthMm, d.heightMm);
                return (
                  <Choice key={key} checked={sizeKey === key} label={value.label} onClick={() => setSizeKey(key)} className="flex-col px-1 py-3 text-[11px]">
                    <span className="rounded-[3px] border-2 border-current" style={{ width: (d.widthMm / longest) * 22, height: (d.heightMm / longest) * 22 }} />
                    {value.short}
                  </Choice>
                );
              })}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Orientation">
              {[
                ['portrait', 'Portrait'],
                ['landscape', 'Landscape'],
              ].map(([key, label]) => (
                <Choice key={key} checked={orientation === key || (sizeKey === 'square' && key === 'portrait')} disabled={sizeKey === 'square'} onClick={() => setOrientation(key)}>
                  {label}
                </Choice>
              ))}
            </div>
          </section>

          <section>
            <Label>Background</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Background">
              {Object.entries(POSTER_BACKGROUNDS).map(([key, value]) => (
                <Choice key={key} checked={themeKey === key} onClick={() => setThemeKey(key)}>
                  <span className="h-4 w-4 shrink-0 rounded-full border border-white/30" style={{ background: value.paper }} />
                  {value.label}
                  {themeKey === key && <Check className="h-3.5 w-3.5 shrink-0" />}
                </Choice>
              ))}
            </div>
          </section>

          <section>
            <Label>Space between photos</Label>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Space between photos">
              {Object.entries(POSTER_GAPS).map(([key, value]) => (
                <Choice key={key} checked={gapKey === key} onClick={() => setGapKey(key)} className="px-1">
                  {value.label}
                </Choice>
              ))}
            </div>
          </section>

          <section>
            <Label>Title</Label>
            <label className="mb-2.5 flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 px-3.5 py-2.5 hover:border-white/30">
              <input type="checkbox" checked={showTitle} onChange={(event) => setShowTitle(event.target.checked)} className="h-4 w-4 cursor-pointer accent-white" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">Title band</span>
                <span className="block text-[11px] text-white/50">A title and a line of text under the photos</span>
              </span>
            </label>
            {showTitle && (
              <>
                <input
                  value={titleText}
                  onChange={(event) => setTitleText(event.target.value.slice(0, 60))}
                  placeholder="Title"
                  aria-label="Poster title"
                  className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
                />
                <input
                  value={subtitleText}
                  onChange={(event) => setSubtitleText(event.target.value.slice(0, 80))}
                  placeholder="Subtitle (optional)"
                  aria-label="Poster subtitle"
                  className="mt-2.5 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
                />
              </>
            )}
          </section>

          <div className="space-y-2.5 border-t border-white/10 pt-6 lg:sticky lg:-bottom-6 lg:-mx-6 lg:-mb-6 lg:bg-[#161311] lg:px-6 lg:pb-6">
            {exporting ? (
              <div className="space-y-2.5">
                <Progress label="Making the poster" done={exporting.done} total={exporting.total}>
                  {exporting.phase === 'saving' ? 'Saving the poster…' : `Placing photo ${Math.min(exporting.done + 1, exporting.total)} of ${exporting.total}`}
                </Progress>
                <button type="button" onClick={() => abortRef.current?.abort()} className="flex h-11 w-full cursor-pointer items-center justify-center rounded-full bg-white/10 text-sm font-semibold hover:bg-white/15">
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => run('jpeg')}
                  disabled={!plan.cells.length}
                  className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ImageDown className="h-4 w-4" />
                  Download JPEG
                </button>
                <button type="button" onClick={() => run('pdf')} disabled={!plan.cells.length} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold hover:bg-white/15 disabled:opacity-50">
                  <FileDown className="h-4 w-4" />
                  Download PDF
                </button>
              </>
            )}
            <p className="text-center text-[11px] text-white/40">
              {sizeInfo.short} · {dims.widthMm / 10} × {dims.heightMm / 10} cm · {pixels.width} × {pixels.height} px ({pixels.dpi} DPI), made on your device.
            </p>
          </div>
        </aside>
      </div>
    </motion.div>
  );
}
