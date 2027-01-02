import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Download, Gift, LoaderCircle, Move, RotateCcw, Share2, X } from 'lucide-react';
import { CARD_SHAPES, CARD_TEMPLATES, MAX_ZOOM, MESSAGE_LIMIT, MIN_ZOOM, cardTemplate, drawCard, getCardLayout, placePhoto } from '../cards/drawCard.js';
import { ImageStore } from '../video/imageStore.js';
import { loadVideoFonts } from '../video/renderer.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { getThumbnailSources } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';
import FallbackImage from './FallbackImage.jsx';

const SWATCH_SIZE = 150; // canvas pixels of each design swatch
const HEADLINE_LIMIT = 32;
const FROM_LIMIT = 40;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const fileName = (headline) => `${(headline || 'Card').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Card'}.jpg`;

function Label({ children, htmlFor }) {
  const className = 'mb-2.5 block text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50';
  return htmlFor ? (
    <label htmlFor={htmlFor} className={className}>
      {children}
    </label>
  ) : (
    <h3 className={className}>{children}</h3>
  );
}

/** A small live rendering of one design with the chosen photo. */
function Swatch({ template, image, fontsReady }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(canvas.width / 1080, canvas.height / 1080);
    drawCard(ctx, { templateKey: template.key, width: 1080, height: 1080, image, headline: template.headline });
  }, [template, image, fontsReady]);
  return <canvas ref={canvasRef} width={SWATCH_SIZE} height={SWATCH_SIZE} className="block aspect-square w-full rounded-lg" aria-hidden="true" />;
}

/** Make a greeting card from one photo: a design, a headline, a message and who it's from. */
export default function GreetingCard({ photos: allPhotos, initialTemplate = 'birthday', initialHeadline = null, onClose, onToast }) {
  const photos = useMemo(() => allPhotos.filter((photo) => !photo.isVideo), [allPhotos]);
  const [photoId, setPhotoId] = useState(() => photos[0]?.id);
  const photo = photos.find((item) => item.id === photoId) || photos[0] || null;
  const [templateKey, setTemplateKey] = useState(() => (CARD_TEMPLATES.some((t) => t.key === initialTemplate) ? initialTemplate : 'birthday'));
  const [shapeKey, setShapeKey] = useState('portrait');
  const [customHeadline, setCustomHeadline] = useState(initialHeadline); // null = use the design's headline
  const [message, setMessage] = useState('');
  const [from, setFrom] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [image, setImage] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const canvasRef = useRef(null);
  const dragRef = useRef(null);

  const template = cardTemplate(templateKey);
  const shape = CARD_SHAPES[shapeKey];
  const headline = customHeadline ?? template.headline;
  const [store] = useState(() => new ImageStore({ apiKey: getDriveConfig().apiKey, look: null }));

  useEffect(() => lockScroll(), []);
  useEffect(() => () => store.dispose(), [store]);
  useEffect(() => {
    let cancelled = false;
    loadVideoFonts().finally(() => !cancelled && setFontsReady(true));
    return () => {
      cancelled = true;
    };
  }, []);

  // Download the chosen photo; a new photo starts centred and unzoomed.
  useEffect(() => {
    if (!photo) return undefined;
    let cancelled = false;
    setImage(null);
    setLoadError(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    store
      .ensure([photo])
      .then(() => {
        if (cancelled) return;
        const ready = store.get(photo.id);
        if (!ready) setLoadError(true);
        setImage(ready);
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [photo, store]);

  const options = useMemo(
    () => ({ templateKey, width: shape.width, height: shape.height, image, headline, message, from, zoom, panX: pan.x, panY: pan.y }),
    [templateKey, shape, image, headline, message, from, zoom, pan],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawCard(canvas.getContext('2d'), options);
  }, [options, fontsReady]);

  // ---- moving the photo inside its frame ----
  const overflow = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return { ox: 0, oy: 0 };
    const layout = getCardLayout(canvas.getContext('2d'), templateKey, shape.width, shape.height, { headline, message, from });
    return placePhoto(image, layout.frame, zoom);
  }, [image, templateKey, shape, headline, message, from, zoom]);

  const onPointerDown = (event) => {
    if (!image || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const rect = canvasRef.current.getBoundingClientRect();
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, pan, ratio: shape.width / rect.width, ...overflow() };
    setDragging(true);
  };
  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = (event.clientX - drag.x) * drag.ratio;
    const dy = (event.clientY - drag.y) * drag.ratio;
    setPan({
      x: drag.ox > 1 ? clamp(drag.pan.x + dx / (drag.ox / 2), -1, 1) : 0,
      y: drag.oy > 1 ? clamp(drag.pan.y + dy / (drag.oy / 2), -1, 1) : 0,
    });
  };
  const endDrag = (event) => {
    if (dragRef.current?.id !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
  };
  const onPreviewKey = (event) => {
    const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = steps[event.key];
    if (!step || !image) return;
    event.preventDefault();
    const { ox, oy } = overflow();
    const amount = event.shiftKey ? 0.25 : 0.08;
    setPan((current) => ({
      x: ox > 1 ? clamp(current.x + step[0] * amount, -1, 1) : 0,
      y: oy > 1 ? clamp(current.y + step[1] * amount, -1, 1) : 0,
    }));
  };

  // ---- export ----
  const render = useCallback(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = shape.width;
    canvas.height = shape.height;
    drawCard(canvas.getContext('2d'), options);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  }, [options, shape]);

  const download = async () => {
    setSaving(true);
    try {
      const blob = await render();
      if (!blob) throw new Error('empty');
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), { href: url, download: fileName(headline) });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      onToast?.('Card saved');
    } catch {
      onToast?.('The card couldn’t be saved');
    } finally {
      setSaving(false);
    }
  };

  const canShare = typeof navigator !== 'undefined' && navigator.canShare?.({ files: [new File([new Blob()], 'a.jpg', { type: 'image/jpeg' })] });
  const share = async () => {
    setSaving(true);
    try {
      const blob = await render();
      await navigator.share({ files: [new File([blob], fileName(headline), { type: 'image/jpeg' })], title: headline || 'Card' });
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

  const moved = zoom !== 1 || pan.x !== 0 || pan.y !== 0;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Make a greeting card"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <Gift className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Greeting card</p>
            <p className="truncate text-xs text-white/55">{photo?.title ? `With “${photo.title}”` : 'Pick a design, add a few words'}</p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label="Close" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden lg:flex-row lg:overflow-hidden">
        <div className="flex min-w-0 flex-col items-center justify-center gap-3 p-4 sm:p-6 lg:flex-1">
          <div
            className="relative overflow-hidden rounded-xl shadow-2xl ring-1 ring-white/10"
            style={{ aspectRatio: `${shape.width} / ${shape.height}`, width: `min(100%, calc(min(68vh, 760px) * ${shape.width / shape.height}))` }}
          >
            <canvas
              ref={canvasRef}
              width={shape.width}
              height={shape.height}
              tabIndex={image ? 0 : -1}
              role="img"
              aria-label="Card preview. Drag, or use the arrow keys, to move the photo in its frame."
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={onPreviewKey}
              className={`block h-full w-full touch-none select-none outline-none focus-visible:ring-4 focus-visible:ring-white/60 ${image ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
            />
            {photo && !image && !loadError && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-stone-950/60 text-sm">
                <LoaderCircle className="h-7 w-7 animate-spin" />
                Preparing photo…
              </div>
            )}
            {(loadError || !photo) && (
              <div className="absolute inset-0 flex items-center justify-center bg-stone-950/80 p-6 text-center text-sm text-white/80">
                {photo ? 'The photo couldn’t be downloaded from Google Drive. Check your connection and try again.' : 'Choose a photo (not a video) to make a card.'}
              </div>
            )}
          </div>
          {image && (
            <p className="flex items-center gap-1.5 text-center text-[11px] text-white/45">
              <Move className="h-3.5 w-3.5" />
              Drag the photo to reposition it
            </p>
          )}
        </div>

        <aside className="w-full min-w-0 shrink-0 space-y-7 border-t border-white/10 bg-stone-900/60 p-5 sm:p-6 lg:w-[24rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          {photos.length > 1 && (
            <section>
              <Label>Photo</Label>
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1" role="radiogroup" aria-label="Card photo">
                {photos.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={photo?.id === item.id}
                    aria-label={item.title || `Photo ${index + 1}`}
                    onClick={() => setPhotoId(item.id)}
                    className={`relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-lg transition ${photo?.id === item.id ? 'ring-2 ring-white ring-offset-2 ring-offset-stone-900' : 'opacity-70 hover:opacity-100'}`}
                  >
                    <FallbackImage sources={getThumbnailSources(item, 160)} alt="" rotate={item.rotate || 0} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </section>
          )}

          <section>
            <Label>Design</Label>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-3" role="radiogroup" aria-label="Card design">
              {CARD_TEMPLATES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="radio"
                  aria-checked={templateKey === item.key}
                  onClick={() => setTemplateKey(item.key)}
                  className={`group min-w-0 cursor-pointer rounded-xl border p-1.5 text-left transition-colors ${templateKey === item.key ? 'border-white bg-white/10' : 'border-white/10 hover:border-white/30'}`}
                >
                  <Swatch template={item} image={image} fontsReady={fontsReady} />
                  <span className="mt-1.5 flex items-center justify-between gap-1 px-0.5 text-[11px] font-medium leading-tight">
                    <span className="truncate">{item.name}</span>
                    {templateKey === item.key && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <Label>Shape</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Shape">
              {Object.entries(CARD_SHAPES).map(([key, value]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={shapeKey === key}
                  onClick={() => setShapeKey(key)}
                  className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-1 py-3 text-[11px] font-medium transition-colors ${shapeKey === key ? 'border-white bg-white/10' : 'border-white/10 text-white/70 hover:border-white/30'}`}
                >
                  <span className="rounded-[3px] border-2 border-current" style={{ width: (value.width / value.height) * 24, height: 24 }} />
                  {value.label}
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="card-headline">Headline</Label>
              {customHeadline !== null && customHeadline !== template.headline && (
                <button type="button" onClick={() => setCustomHeadline(null)} className="mb-2.5 cursor-pointer text-[11px] font-medium text-white/60 underline-offset-2 hover:text-white hover:underline">
                  Use “{template.headline || 'none'}”
                </button>
              )}
            </div>
            <input
              id="card-headline"
              value={headline}
              onChange={(event) => setCustomHeadline(event.target.value.slice(0, HEADLINE_LIMIT))}
              placeholder="e.g. Congratulations"
              className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
            />
          </section>

          <section>
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="card-message">Message</Label>
              <span className="mb-2.5 text-[11px] tabular-nums text-white/40">
                {message.length}/{MESSAGE_LIMIT}
              </span>
            </div>
            <textarea
              id="card-message"
              value={message}
              onChange={(event) => setMessage(event.target.value.replace(/\n{2,}/g, '\n').slice(0, MESSAGE_LIMIT))}
              rows={3}
              placeholder="Optional — a few warm words"
              className="w-full resize-none rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
            />
          </section>

          <section>
            <Label htmlFor="card-from">From</Label>
            <input
              id="card-from"
              value={from}
              onChange={(event) => setFrom(event.target.value.slice(0, FROM_LIMIT))}
              placeholder="Your name (optional)"
              className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
            />
          </section>

          <section>
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="card-zoom">Zoom</Label>
              {moved && (
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="mb-2.5 flex cursor-pointer items-center gap-1 text-[11px] font-medium text-white/60 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>
            <input
              id="card-zoom"
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              disabled={!image}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="w-full cursor-pointer accent-white disabled:cursor-not-allowed disabled:opacity-40"
            />
          </section>

          <div className="space-y-2.5 border-t border-white/10 pt-6 lg:sticky lg:bottom-0 lg:-mx-6 lg:-mb-6 lg:bg-[#161311] lg:px-6 lg:pb-6">
            <button
              type="button"
              onClick={download}
              disabled={!image || saving}
              className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Download
            </button>
            {canShare && (
              <button type="button" onClick={share} disabled={!image || saving} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold hover:bg-white/15 disabled:opacity-50">
                <Share2 className="h-4 w-4" />
                Share
              </button>
            )}
            <p className="text-center text-[11px] text-white/40">
              {shape.width} × {shape.height} px JPEG, made on your device.
            </p>
          </div>
        </aside>
      </div>
    </motion.div>
  );
}
