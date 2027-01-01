import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Download, LayoutGrid, LoaderCircle, Share2, Shuffle, X } from 'lucide-react';
import { BACKGROUNDS, LAYOUTS, MAX_COLLAGE_PHOTOS, SHAPES, drawCollage } from '../collage/drawCollage.js';
import { ImageStore } from '../video/imageStore.js';
import { LOOKS } from '../video/styles.js';
import { loadVideoFonts } from '../video/renderer.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { formatDate } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';

const EXPORT_SCALE = 2; // 1080 px wide in the preview → 2160 px in the file

const fileName = (title) => `${(title || 'Collage').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Collage'}.jpg`;

function dateLine(photos) {
  const dates = photos.map((photo) => photo.displayDate).filter(Boolean).sort((a, b) => a - b);
  if (!dates.length) return '';
  const first = formatDate(dates[0]);
  const last = formatDate(dates[dates.length - 1]);
  return first === last ? first : `${formatDate(dates[0], { short: true })} – ${formatDate(dates[dates.length - 1], { short: true })}`;
}

function Label({ children }) {
  return <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">{children}</h3>;
}

/** Turn 2–9 photos into one picture to post or print. */
export default function CollageMaker({ photos: allPhotos, title: initialTitle, onClose, onToast }) {
  const photos = useMemo(() => allPhotos.filter((photo) => !photo.isVideo).slice(0, MAX_COLLAGE_PHOTOS), [allPhotos]);
  const skipped = allPhotos.filter((photo) => !photo.isVideo).length - photos.length;
  const [layout, setLayout] = useState('grid');
  const [shapeKey, setShapeKey] = useState('square');
  const [backgroundKey, setBackgroundKey] = useState('white');
  const [lookKey, setLookKey] = useState('none');
  const [gap, setGap] = useState(0.4);
  const [titleText, setTitleText] = useState(initialTitle || '');
  const [shuffle, setShuffle] = useState(0);
  const [images, setImages] = useState(null); // decoded photos, in order
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const canvasRef = useRef(null);

  const look = lookKey === 'none' ? null : LOOKS[lookKey];
  const shape = SHAPES[shapeKey];
  const background = BACKGROUNDS.find((item) => item.key === backgroundKey) || BACKGROUNDS[0];
  const [store] = useState(() => new ImageStore({ apiKey: getDriveConfig().apiKey, look }));
  const subtitle = useMemo(() => dateLine(photos), [photos]);

  useEffect(() => lockScroll(), []);
  useEffect(() => () => store.dispose(), [store]);

  // Download and colour-grade the photos whenever the look changes.
  useEffect(() => {
    let cancelled = false;
    setImages(null);
    store.setLook(look);
    Promise.all([loadVideoFonts(), store.ensure(photos)])
      .then(() => {
        if (cancelled) return;
        const ready = photos.map((photo) => store.get(photo.id));
        if (!ready.some(Boolean)) setLoadError(true);
        setImages(ready);
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [photos, store, look]);

  const options = useMemo(
    () => ({ layout, width: shape.width, height: shape.height, images: images || [], background, gap, title: titleText, subtitle, shuffle }),
    [layout, shape, images, background, gap, titleText, subtitle, shuffle],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !images) return;
    drawCollage(canvas.getContext('2d'), options);
  }, [options, images]);

  const render = useCallback(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = shape.width * EXPORT_SCALE;
    canvas.height = shape.height * EXPORT_SCALE;
    const ctx = canvas.getContext('2d');
    ctx.scale(EXPORT_SCALE, EXPORT_SCALE);
    drawCollage(ctx, options);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  }, [options, shape]);

  const download = async () => {
    setSaving(true);
    try {
      const blob = await render();
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), { href: url, download: fileName(titleText) });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      onToast?.('Collage saved');
    } finally {
      setSaving(false);
    }
  };

  const canShare = typeof navigator !== 'undefined' && navigator.canShare?.({ files: [new File([new Blob()], 'a.jpg', { type: 'image/jpeg' })] });
  const share = async () => {
    setSaving(true);
    try {
      const blob = await render();
      await navigator.share({ files: [new File([blob], fileName(titleText), { type: 'image/jpeg' })], title: titleText || 'Collage' });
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

  const usesGap = layout === 'grid' || layout === 'story';

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Make a collage"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <LayoutGrid className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Collage</p>
            <p className="truncate text-xs text-white/55">
              {photos.length} photos{skipped > 0 ? ` · the first ${MAX_COLLAGE_PHOTOS} of your selection` : ''}
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label="Close" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className="flex items-center justify-center p-4 sm:p-6 lg:min-w-0 lg:flex-1">
          <div
            className="relative overflow-hidden rounded-xl shadow-2xl ring-1 ring-white/10"
            style={{
              aspectRatio: `${shape.width} / ${shape.height}`,
              height: shape.width >= shape.height ? 'auto' : 'min(70vh, 760px)',
              width: shape.width >= shape.height ? 'min(100%, 820px)' : 'auto',
              maxWidth: '100%',
              background: background.color,
            }}
          >
            <canvas ref={canvasRef} width={shape.width} height={shape.height} className="h-full w-full" aria-label="Collage preview" />
            {!images && !loadError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-stone-950/70 text-sm">
                <LoaderCircle className="h-7 w-7 animate-spin" />
                Preparing photos…
              </div>
            )}
            {loadError && (
              <div className="absolute inset-0 flex items-center justify-center bg-stone-950/80 p-6 text-center text-sm text-white/80">
                The photos couldn’t be downloaded from Google Drive. Check your connection and try again.
              </div>
            )}
          </div>
        </div>

        <aside className="w-full shrink-0 space-y-7 border-t border-white/10 bg-stone-900/60 p-5 sm:p-6 lg:w-[24rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <section>
            <Label>Layout</Label>
            <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Layout">
              {LAYOUTS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={layout === option.key}
                  onClick={() => setLayout(option.key)}
                  className={`cursor-pointer rounded-2xl border p-3 text-left transition-colors ${layout === option.key ? 'border-white bg-white/10' : 'border-white/10 hover:border-white/30'}`}
                >
                  <span className="flex items-center justify-between text-sm font-semibold">
                    {option.name}
                    {layout === option.key && <Check className="h-4 w-4" />}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-white/55">{option.hint}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setShuffle((value) => value + 1)} className="mt-2.5 flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-medium hover:bg-white/15">
              <Shuffle className="h-4 w-4" />
              Shuffle arrangement
            </button>
          </section>

          <section>
            <Label>Shape</Label>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Shape">
              {Object.entries(SHAPES).map(([key, value]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={shapeKey === key}
                  onClick={() => setShapeKey(key)}
                  className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-1 py-3 text-[11px] font-medium transition-colors ${shapeKey === key ? 'border-white bg-white/10' : 'border-white/10 text-white/70 hover:border-white/30'}`}
                >
                  <span className="rounded-[3px] border-2 border-current" style={{ width: (value.width / Math.max(value.width, value.height)) * 22, height: (value.height / Math.max(value.width, value.height)) * 22 }} />
                  {value.label.split(' ')[0]}
                </button>
              ))}
            </div>
          </section>

          <section>
            <Label>Background</Label>
            <div className="flex gap-2.5" role="radiogroup" aria-label="Background">
              {BACKGROUNDS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="radio"
                  aria-checked={backgroundKey === item.key}
                  aria-label={item.key}
                  onClick={() => setBackgroundKey(item.key)}
                  className={`h-10 w-10 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 ${backgroundKey === item.key ? 'border-white ring-2 ring-white/40 ring-offset-2 ring-offset-stone-900' : 'border-white/20'}`}
                  style={{ background: item.color }}
                />
              ))}
            </div>
          </section>

          {usesGap && (
            <section>
              <Label>Spacing</Label>
              <input type="range" min={0} max={1} step={0.05} value={gap} onChange={(event) => setGap(Number(event.target.value))} aria-label="Spacing" className="w-full cursor-pointer accent-white" />
            </section>
          )}

          <section>
            <Label>Title</Label>
            <input
              value={titleText}
              onChange={(event) => setTitleText(event.target.value.slice(0, 40))}
              placeholder="Optional"
              aria-label="Collage title"
              className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
            />
          </section>

          <section>
            <Label>Colour look</Label>
            <select
              value={lookKey}
              onChange={(event) => setLookKey(event.target.value)}
              aria-label="Colour look"
              className="h-11 w-full cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:border-white/40 [&>option]:bg-stone-900"
            >
              <option value="none">Original colours</option>
              {Object.entries(LOOKS).map(([key, value]) => (
                <option key={key} value={key}>
                  {value.label}
                </option>
              ))}
            </select>
          </section>

          <div className="space-y-2.5 border-t border-white/10 pt-6 lg:sticky lg:bottom-0 lg:-mx-6 lg:-mb-6 lg:bg-[#161311] lg:px-6 lg:pb-6">
            <button
              type="button"
              onClick={download}
              disabled={!images || saving || loadError}
              className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Download collage
            </button>
            {canShare && (
              <button type="button" onClick={share} disabled={!images || saving} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold hover:bg-white/15 disabled:opacity-50">
                <Share2 className="h-4 w-4" />
                Share
              </button>
            )}
            <p className="text-center text-[11px] text-white/40">
              {shape.width * EXPORT_SCALE} × {shape.height * EXPORT_SCALE} px JPEG, made on your device.
            </p>
          </div>
        </aside>
      </div>
    </motion.div>
  );
}
