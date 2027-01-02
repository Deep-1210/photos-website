import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { BookOpen, Check, ChevronLeft, ChevronRight, Download, ExternalLink, LoaderCircle, Printer, X } from 'lucide-react';
import { MAX_BOOK_PHOTOS, PAGE_SIZES, THEMES, bookDateRange, drawPage, mmToPt, pagePhotos, paginate } from '../book/bookLayout.js';
import { buildPdf } from '../book/pdfWriter.js';
import { ImageStore } from '../video/imageStore.js';
import { loadVideoFonts } from '../video/renderer.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { lockScroll } from '../utils/scrollLock.js';

const EXPORT_DPI = 170; // sharp in print, and an A4 page stays well under a megabyte
const JPEG_QUALITY = 0.88;
const THUMB_WIDTH = 240; // CSS px drawn for each thumbnail (times the screen's pixel ratio)

const fileName = (title) => `${(title || 'Photo book').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Photo book'}.pdf`;
const pixelRatio = () => Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
// An opened tab may still be reading the PDF, so blob URLs are released a little later.
const revokeLater = (url) => setTimeout(() => URL.revokeObjectURL(url), 60000);

function Label({ children }) {
  return <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">{children}</h3>;
}

function pageLabel(page, index) {
  if (page.type === 'cover') return 'Cover';
  if (page.type === 'closing') return 'Back page';
  return `Page ${index + 1}`;
}

/** One page in the preview grid, drawn only once it scrolls near the screen. */
function PageThumb({ page, index, drawKey, aspect, paper, render, onOpen }) {
  const buttonRef = useRef(null);
  const canvasRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [drawnKey, setDrawnKey] = useState(null);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '400px 0px' });
    observer.observe(buttonRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || drawnKey === drawKey) return undefined;
    let live = true;
    render(canvasRef.current, page, index, THUMB_WIDTH, () => live).then((done) => live && done && setDrawnKey(drawKey));
    return () => {
      live = false;
    };
  }, [visible, drawKey, drawnKey, render, page, index]);

  const label = pageLabel(page, index);
  return (
    <button ref={buttonRef} type="button" onClick={onOpen} aria-label={`Open ${label.toLowerCase()}`} className="group block w-full min-w-0 cursor-pointer text-left">
      <span className="relative block overflow-hidden rounded-md shadow-lg ring-1 ring-white/10 transition-transform group-hover:-translate-y-0.5" style={{ aspectRatio: aspect, background: paper }}>
        <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full transition-opacity ${drawnKey && drawnKey !== drawKey ? 'opacity-60' : ''}`} aria-hidden="true" />
        {!drawnKey && (
          <span className="absolute inset-0 flex items-center justify-center">
            <LoaderCircle className="h-5 w-5 animate-spin text-stone-400" />
          </span>
        )}
      </span>
      <span className="mt-1.5 block text-center text-[11px] text-white/50">{label}</span>
    </button>
  );
}

/** The largest page width that fits the window, leaving room for the buttons below. */
function viewerWidth(aspect) {
  const maxWidth = Math.min(window.innerWidth - 32, 1100);
  const maxHeight = window.innerHeight - 150;
  return Math.max(120, Math.floor(Math.min(maxWidth, maxHeight * aspect)));
}

/** A page shown large, with previous / next. */
function PageViewer({ pages, index, drawKey, aspect, paper, render, onChange, onClose }) {
  const canvasRef = useRef(null);
  const [drawnKey, setDrawnKey] = useState(null);
  const [cssWidth, setCssWidth] = useState(() => viewerWidth(aspect));
  const page = pages[index];

  useEffect(() => {
    const handleResize = () => setCssWidth(viewerWidth(aspect));
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [aspect]);

  const key = `${drawKey}|${cssWidth}`;
  useEffect(() => {
    let live = true;
    render(canvasRef.current, page, index, cssWidth, () => live).then((done) => live && done && setDrawnKey(key));
    return () => {
      live = false;
    };
  }, [render, page, index, cssWidth, key]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`${pageLabel(page, index)} preview`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 bg-black/85 p-4"
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="relative overflow-hidden rounded-md shadow-2xl" style={{ width: cssWidth, aspectRatio: aspect, background: paper }}>
        <canvas ref={canvasRef} className="h-full w-full" aria-label={`${pageLabel(page, index)}`} role="img" />
        {drawnKey !== key && (
          <span className="absolute inset-0 flex items-center justify-center">
            <LoaderCircle className="h-7 w-7 animate-spin text-stone-400" />
          </span>
        )}
      </div>
      <div className="flex items-center gap-3 text-sm text-white/80">
        <button type="button" onClick={() => onChange(index - 1)} disabled={index === 0} className="icon-btn-dark bg-white/10 disabled:opacity-30" aria-label="Previous page">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="min-w-[7.5rem] text-center tabular-nums">
          {pageLabel(page, index)} · {index + 1} of {pages.length}
        </span>
        <button type="button" onClick={() => onChange(index + 1)} disabled={index === pages.length - 1} className="icon-btn-dark bg-white/10 disabled:opacity-30" aria-label="Next page">
          <ChevronRight className="h-5 w-5" />
        </button>
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label="Close page preview" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </div>
    </motion.div>
  );
}

/** Turn a set of photos into a printable PDF photo book. */
export default function PhotoBook({ photos: allPhotos, title: initialTitle, onClose, onToast }) {
  const stills = useMemo(() => allPhotos.filter((photo) => !photo.isVideo), [allPhotos]);
  const photos = useMemo(() => stills.slice(0, MAX_BOOK_PHOTOS), [stills]);
  const skipped = stills.length - photos.length;
  const [sizeKey, setSizeKey] = useState('a4');
  const [themeKey, setThemeKey] = useState('white');
  const [titleText, setTitleText] = useState(initialTitle || 'Our memories');
  const [subtitleText, setSubtitleText] = useState(() => bookDateRange(photos));
  const [showCaptions, setShowCaptions] = useState(true);
  const [showDates, setShowDates] = useState(true);
  const [viewing, setViewing] = useState(null); // index of the page shown large
  const [progress, setProgress] = useState(null); // { done, total } while making the PDF
  const [readyPdf, setReadyPdf] = useState(null); // made for "Open to print" when the pop-up was blocked
  const [missing, setMissing] = useState(false);
  const [store] = useState(() => new ImageStore({ apiKey: getDriveConfig().apiKey, look: null }));
  // Pages are drawn one at a time: the store only keeps a few photos decoded, and drawing
  // several pages at once would let one page's photos be released while another draws them.
  const [queue] = useState(() => ({ tail: loadVideoFonts().catch(() => {}) }));
  const abortRef = useRef(null);
  const pdfRef = useRef(null); // the last PDF made: { pages, settings, blob, url }

  const size = PAGE_SIZES[sizeKey];
  const theme = THEMES[themeKey];
  const aspect = size.widthMm / size.heightMm;
  const pages = useMemo(() => paginate(photos, { sizeKey, showCaptions, showDates }), [photos, sizeKey, showCaptions, showDates]);
  const settings = useMemo(
    () => ({ sizeKey, themeKey, title: titleText, subtitle: subtitleText, showCaptions, showDates }),
    [sizeKey, themeKey, titleText, subtitleText, showCaptions, showDates],
  );

  useEffect(() => lockScroll(), []);
  useEffect(
    () => () => {
      abortRef.current?.abort();
      store.dispose();
      if (pdfRef.current) revokeLater(pdfRef.current.url);
    },
    [store],
  );

  const enqueue = useCallback(
    (job) => {
      const run = queue.tail.then(job);
      queue.tail = run.catch(() => {});
      return run;
    },
    [queue],
  );

  /** Decode the page's photos and draw it at width × height px. False if no longer wanted. */
  const paint = useCallback(
    async (canvas, page, index, width, height, isLive) => {
      const needed = pagePhotos(page);
      await store.ensure(needed);
      if (!isLive()) return false;
      if (needed.some((photo) => !store.get(photo.id))) setMissing(true);
      canvas.width = width;
      canvas.height = height;
      drawPage(canvas.getContext('2d'), page, {
        ...settings,
        width,
        height,
        images: (id) => store.get(id),
        pageNumber: page.type === 'photos' ? index + 1 : 0,
      });
      return true;
    },
    [store, settings],
  );

  /** Draw into an on-screen canvas shown cssWidth px wide. */
  const renderPreview = useCallback(
    (canvas, page, index, cssWidth, isLive) =>
      enqueue(() => {
        if (!isLive() || !canvas) return false;
        const width = Math.round(cssWidth * pixelRatio());
        return paint(canvas, page, index, width, Math.round(width / aspect), isLive);
      }).catch(() => false),
    [enqueue, paint, aspect],
  );

  // Content pages don't show the title, so typing it only redraws the cover and the back page.
  const baseKey = `${sizeKey}|${themeKey}|${showCaptions}|${showDates}`;
  const drawKey = (page, index) =>
    page.type === 'photos'
      ? `${baseKey}|${index}|${page.items.map((item) => `${item.photo.id}:${item.photo.rotate || 0}`).join(',')}`
      : `${baseKey}|${page.type}|${titleText}|${subtitleText}|${page.photo?.id || ''}`;

  /** Render every page at print resolution and wrap the JPEGs in a PDF (reused while nothing changes). */
  const makePdf = async (signal) => {
    if (pdfRef.current?.pages === pages && pdfRef.current.settings === settings) return pdfRef.current;
    const width = Math.round((size.widthMm / 25.4) * EXPORT_DPI);
    const height = Math.round((size.heightMm / 25.4) * EXPORT_DPI);
    const rendered = [];
    setProgress({ done: 0, total: pages.length });
    for (let i = 0; i < pages.length; i += 1) {
      const jpeg = await enqueue(async () => {
        if (signal.aborted) return null;
        const canvas = document.createElement('canvas');
        try {
          await paint(canvas, pages[i], i, width, height, () => !signal.aborted);
          if (signal.aborted) return null;
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
          if (!blob) throw new Error('The page could not be encoded');
          return new Uint8Array(await blob.arrayBuffer());
        } finally {
          // Free the page's pixels straight away (a 170 DPI page is ~11 MB uncompressed).
          canvas.width = 0;
          canvas.height = 0;
        }
      });
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      rendered.push({ jpeg, width, height });
      setProgress({ done: i + 1, total: pages.length });
    }
    const blob = buildPdf(rendered, { widthPt: mmToPt(size.widthMm), heightPt: mmToPt(size.heightMm), title: titleText.trim() });
    if (pdfRef.current) revokeLater(pdfRef.current.url);
    pdfRef.current = { pages, settings, blob, url: URL.createObjectURL(blob) };
    return pdfRef.current;
  };

  const run = async (action) => {
    if (progress || !pages.length) return;
    const cached = pdfRef.current?.pages === pages && pdfRef.current.settings === settings;
    let popup = null;
    if (action === 'print') {
      if (cached) {
        if (!window.open(pdfRef.current.url, '_blank')) setReadyPdf(pdfRef.current);
        return;
      }
      // Opened now, while the click still counts as the user's: browsers block pop-ups opened later.
      popup = window.open('', '_blank');
      if (popup?.document?.body) {
        popup.document.title = 'Photo book';
        popup.document.body.style.cssText = 'font:16px system-ui,sans-serif;padding:2rem;color:#444';
        popup.document.body.textContent = 'Preparing your photo book…';
      }
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setReadyPdf(null);
    try {
      const pdf = await makePdf(controller.signal);
      if (action === 'download') {
        const link = Object.assign(document.createElement('a'), { href: pdf.url, download: fileName(titleText) });
        document.body.append(link);
        link.click();
        link.remove();
        onToast?.('Photo book saved');
      } else if (popup && !popup.closed) popup.location.href = pdf.url;
      else setReadyPdf(pdf);
    } catch (error) {
      popup?.close();
      if (error?.name !== 'AbortError') onToast?.('The photo book couldn’t be made. Please try again.');
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  };

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (viewing !== null) setViewing(null);
        else onClose();
      } else if (viewing !== null && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.stopPropagation();
        setViewing((current) => Math.min(pages.length - 1, Math.max(0, current + (event.key === 'ArrowLeft' ? -1 : 1))));
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [onClose, viewing, pages.length]);

  const busy = Boolean(progress);
  const showReady = readyPdf && readyPdf.pages === pages && readyPdf.settings === settings;
  const viewIndex = viewing !== null ? Math.min(viewing, pages.length - 1) : null;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Make a photo book"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <BookOpen className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Photo book</p>
            <p className="truncate text-xs text-white/55">
              {photos.length} photos · {pages.length} pages{skipped > 0 ? ` · the first ${MAX_BOOK_PHOTOS} of your selection` : ''}
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label="Close" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className="min-w-0 p-4 sm:p-6 lg:flex-1 lg:overflow-y-auto">
          {missing && (
            <p className="mb-4 rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-100/90">
              Some photos couldn’t be downloaded from Google Drive, so they show as empty boxes. Check your connection and open the book again.
            </p>
          )}
          {pages.length ? (
            <div className={`grid gap-4 sm:gap-5 ${aspect > 1.1 ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4'}`}>
              {pages.map((page, index) => (
                <PageThumb
                  key={index}
                  page={page}
                  index={index}
                  drawKey={drawKey(page, index)}
                  aspect={aspect}
                  paper={theme.paper}
                  render={renderPreview}
                  onOpen={() => setViewing(index)}
                />
              ))}
            </div>
          ) : (
            <p className="py-20 text-center text-sm text-white/60">Choose some photos to make a book — videos can’t go in a printed book.</p>
          )}
        </div>

        <aside className="w-full shrink-0 space-y-7 border-t border-white/10 bg-stone-900/60 p-5 sm:p-6 lg:w-[24rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <section>
            <Label>Title</Label>
            <input
              value={titleText}
              onChange={(event) => setTitleText(event.target.value.slice(0, 60))}
              placeholder="Photo book"
              aria-label="Book title"
              className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
            />
            <input
              value={subtitleText}
              onChange={(event) => setSubtitleText(event.target.value.slice(0, 80))}
              placeholder="Subtitle (optional)"
              aria-label="Subtitle"
              className="mt-2.5 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
            />
          </section>

          <section>
            <Label>Page size</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Page size">
              {Object.entries(PAGE_SIZES).map(([key, value]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={sizeKey === key}
                  aria-label={value.label}
                  onClick={() => setSizeKey(key)}
                  className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-1 py-3 text-[11px] font-medium transition-colors ${sizeKey === key ? 'border-white bg-white/10' : 'border-white/10 text-white/70 hover:border-white/30'}`}
                >
                  <span className="rounded-[3px] border-2 border-current" style={{ width: (value.widthMm / Math.max(value.widthMm, value.heightMm)) * 22, height: (value.heightMm / Math.max(value.widthMm, value.heightMm)) * 22 }} />
                  {value.short}
                </button>
              ))}
            </div>
          </section>

          <section>
            <Label>Paper</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
              {Object.entries(THEMES).map(([key, value]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={themeKey === key}
                  onClick={() => setThemeKey(key)}
                  className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-2 py-2.5 text-xs font-medium transition-colors ${themeKey === key ? 'border-white bg-white/10' : 'border-white/10 text-white/70 hover:border-white/30'}`}
                >
                  <span className="h-4 w-4 shrink-0 rounded-full border border-white/30" style={{ background: value.paper }} />
                  {value.label}
                  {themeKey === key && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              ))}
            </div>
          </section>

          <section>
            <Label>Show</Label>
            <div className="space-y-2">
              {[
                ['Show captions', showCaptions, setShowCaptions, 'Under photos that have one'],
                ['Show dates', showDates, setShowDates, 'A heading when the month changes'],
              ].map(([label, checked, setChecked, hint]) => (
                <label key={label} className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 px-3.5 py-2.5 hover:border-white/30">
                  <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} className="h-4 w-4 cursor-pointer accent-white" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="block text-[11px] text-white/50">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <div className="space-y-2.5 border-t border-white/10 pt-6 lg:sticky lg:bottom-0 lg:-mx-6 lg:-mb-6 lg:bg-[#161311] lg:px-6 lg:pb-6">
            {busy ? (
              <div className="space-y-2.5" aria-live="polite">
                <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Making the PDF" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
                  <div className="h-full rounded-full bg-white transition-[width]" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
                </div>
                <p className="flex items-center justify-center gap-2 text-sm text-white/75">
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                  Page {Math.min(progress.done + 1, progress.total)} of {progress.total}
                </p>
                <button type="button" onClick={() => abortRef.current?.abort()} className="flex h-11 w-full cursor-pointer items-center justify-center rounded-full bg-white/10 text-sm font-semibold hover:bg-white/15">
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => run('download')}
                  disabled={!pages.length}
                  className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  Download PDF
                </button>
                <button type="button" onClick={() => run('print')} disabled={!pages.length} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold hover:bg-white/15 disabled:opacity-50">
                  <Printer className="h-4 w-4" />
                  Open to print
                </button>
                {showReady && (
                  <a href={readyPdf.url} target="_blank" rel="noopener" className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-white/20 text-sm font-semibold hover:bg-white/10">
                    <ExternalLink className="h-4 w-4" />
                    Your PDF is ready — open it
                  </a>
                )}
              </>
            )}
            <p className="text-center text-[11px] text-white/40">
              {pages.length} pages · {size.label} · {EXPORT_DPI} DPI, made on your device.
              {skipped > 0 && ` Books hold up to ${MAX_BOOK_PHOTOS} photos; the rest were left out.`}
            </p>
          </div>
        </aside>
      </div>

      {viewIndex !== null && pages.length > 0 && (
        <PageViewer
          pages={pages}
          index={viewIndex}
          drawKey={drawKey(pages[viewIndex], viewIndex)}
          aspect={aspect}
          paper={theme.paper}
          render={renderPreview}
          onChange={(index) => setViewing(Math.min(pages.length - 1, Math.max(0, index)))}
          onClose={() => setViewing(null)}
        />
      )}
    </motion.div>
  );
}
