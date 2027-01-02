import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Download, ExternalLink, LoaderCircle, Printer, RefreshCw, Shuffle, X } from 'lucide-react';
import { CALENDAR_SIZES, CALENDAR_THEMES, calendarPages, defaultCalendarYear, drawCalendarPage, monthCandidates, monthLabel, pickCalendarPhotos } from '../print/calendarLayout.js';
import { photoScore, safeFileName, saveUrl } from '../print/printUtils.js';
import { mmToPt } from '../book/bookLayout.js';
import { buildPdf } from '../book/pdfWriter.js';
import { ImageStore } from '../video/imageStore.js';
import { loadVideoFonts } from '../video/renderer.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { getThumbnailSources } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';
import FallbackImage from './FallbackImage.jsx';

const EXPORT_DPI = 170;
const JPEG_QUALITY = 0.88;
const THUMB_WIDTH = 240;
const STRIP_SIZE = 40; // photos offered when changing a month's photo

const pixelRatio = () => Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
const revokeLater = (url) => setTimeout(() => URL.revokeObjectURL(url), 60000);
const pageLabel = (page) => (page.type === 'cover' ? 'Cover' : monthLabel(page.month));
const slotOf = (page) => (page.type === 'cover' ? 'cover' : page.month);

function Label({ children }) {
  return <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">{children}</h3>;
}

function Choice({ checked, onClick, children, label, className = '' }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
      className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-2 py-2.5 text-xs font-medium transition-colors ${checked ? 'border-white bg-white/10' : 'border-white/10 text-white/70 hover:border-white/30'} ${className}`}
    >
      {children}
    </button>
  );
}

/** One page in the preview grid, drawn once it scrolls near the screen. */
function PageThumb({ page, drawKey, aspect, paper, render, onOpen }) {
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
    render(canvasRef.current, page, THUMB_WIDTH, () => live).then((done) => live && done && setDrawnKey(drawKey));
    return () => {
      live = false;
    };
  }, [visible, drawKey, drawnKey, render, page]);

  const label = pageLabel(page);
  return (
    <button ref={buttonRef} type="button" onClick={onOpen} aria-label={`Open ${label} — change its photo`} className="group block w-full min-w-0 cursor-pointer text-left">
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

function viewerWidth(aspect) {
  const maxWidth = Math.min(window.innerWidth - 32, 1100);
  const maxHeight = window.innerHeight - 250; // room for the buttons and the photo strip
  return Math.max(120, Math.floor(Math.min(maxWidth, maxHeight * aspect)));
}

/** A page shown large, with previous / next and a strip of photos to choose from. */
function PageViewer({ pages, index, drawKey, aspect, paper, render, candidates, current, usedBy, onChoose, onNext, onChange, onClose }) {
  const canvasRef = useRef(null);
  const stripRef = useRef(null);
  const [drawnKey, setDrawnKey] = useState(null);
  const [cssWidth, setCssWidth] = useState(() => viewerWidth(aspect));
  const page = pages[index];
  const label = pageLabel(page);

  useEffect(() => {
    const handleResize = () => setCssWidth(viewerWidth(aspect));
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [aspect]);

  const key = `${drawKey}|${cssWidth}`;
  useEffect(() => {
    let live = true;
    render(canvasRef.current, page, cssWidth, () => live).then((done) => live && done && setDrawnKey(key));
    return () => {
      live = false;
    };
  }, [render, page, cssWidth, key]);

  useEffect(() => {
    stripRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [current, index]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`${label} preview`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 bg-black/85 p-4"
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="relative overflow-hidden rounded-md shadow-2xl" style={{ width: cssWidth, aspectRatio: aspect, background: paper }}>
        <canvas ref={canvasRef} className="h-full w-full" aria-label={label} role="img" />
        {drawnKey !== key && (
          <span className="absolute inset-0 flex items-center justify-center">
            <LoaderCircle className="h-7 w-7 animate-spin text-stone-400" />
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-white/80 sm:gap-3">
        <button type="button" onClick={() => onChange(index - 1)} disabled={index === 0} className="icon-btn-dark bg-white/10 disabled:opacity-30" aria-label="Previous page">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="min-w-[7.5rem] text-center tabular-nums">
          {label} · {index + 1} of {pages.length}
        </span>
        <button type="button" onClick={() => onChange(index + 1)} disabled={index === pages.length - 1} className="icon-btn-dark bg-white/10 disabled:opacity-30" aria-label="Next page">
          <ChevronRight className="h-5 w-5" />
        </button>
        <button type="button" onClick={onNext} disabled={candidates.length < 2} className="flex h-10 cursor-pointer items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold hover:bg-white/15 disabled:opacity-30">
          <Shuffle className="h-4 w-4" />
          Next photo
        </button>
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label="Close page preview" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </div>
      {candidates.length > 1 && (
        <div ref={stripRef} className="flex w-full max-w-[1100px] gap-2 overflow-x-auto pb-1" role="group" aria-label={`Choose the photo for ${label}`}>
          {candidates.map((photo) => {
            const selected = photo.id === current?.id;
            const other = usedBy.get(photo.id);
            return (
              <button
                key={photo.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onChoose(photo)}
                title={other !== undefined && !selected ? `Used for ${other === 'cover' ? 'the cover' : monthLabel(other)} — they’ll swap` : photo.title || ''}
                className={`relative h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-lg ring-2 transition ${selected ? 'ring-white' : 'ring-transparent opacity-80 hover:opacity-100'}`}
              >
                <FallbackImage sources={getThumbnailSources(photo, 160)} rotate={photo.rotate} alt={photo.title || 'Photo'} className="h-full w-full object-cover" />
                {other !== undefined && !selected && (
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-0.5 text-center text-[9px] leading-4 text-white/85">{other === 'cover' ? 'Cover' : monthLabel(other).slice(0, 3)}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}

/** Turn photos into a printable 12-month photo calendar (PDF). */
export default function PhotoCalendar({ photos: allPhotos, title: initialTitle, events = [], onClose, onToast }) {
  const stills = useMemo(() => allPhotos.filter((photo) => !photo.isVideo), [allPhotos]);
  const [sizeKey, setSizeKey] = useState('a4');
  const [themeKey, setThemeKey] = useState('white');
  const [year, setYear] = useState(() => defaultCalendarYear());
  const [weekStart, setWeekStart] = useState('monday');
  const [showEventNames, setShowEventNames] = useState(true);
  const [titleText, setTitleText] = useState(initialTitle || 'Our year');
  const [picks, setPicks] = useState(() => pickCalendarPhotos(stills, 'a4'));
  const [picksFor, setPicksFor] = useState(stills);
  const [viewing, setViewing] = useState(null);
  const [progress, setProgress] = useState(null);
  const [readyPdf, setReadyPdf] = useState(null);
  const [missing, setMissing] = useState(false);
  const [store] = useState(() => new ImageStore({ apiKey: getDriveConfig().apiKey, look: null }));
  const [queue] = useState(() => ({ tail: loadVideoFonts().catch(() => {}) }));
  const abortRef = useRef(null);
  const pdfRef = useRef(null);

  // New photos: choose again (done while rendering, so no frame shows the old choice).
  if (picksFor !== stills) {
    setPicksFor(stills);
    setPicks(pickCalendarPhotos(stills, sizeKey));
  }

  const thisYear = new Date().getFullYear();
  const size = CALENDAR_SIZES[sizeKey];
  const theme = CALENDAR_THEMES[themeKey];
  const aspect = size.widthMm / size.heightMm;
  const eventsKey = JSON.stringify(events || []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const eventList = useMemo(() => (Array.isArray(events) ? events : []), [eventsKey]);
  const pages = useMemo(() => (stills.length ? calendarPages(picks) : []), [picks, stills.length]);
  const settings = useMemo(
    () => ({ sizeKey, themeKey, year, weekStart, showEventNames, title: titleText, events: eventList }),
    [sizeKey, themeKey, year, weekStart, showEventNames, titleText, eventList],
  );
  const eventCount = useMemo(() => eventList.filter((event) => event?.name && event.month >= 1 && event.month <= 12).length, [eventList]);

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

  const paint = useCallback(
    async (canvas, page, width, height, isLive) => {
      if (page.photo) await store.ensure([page.photo]);
      if (!isLive()) return false;
      if (page.photo && !store.get(page.photo.id)) setMissing(true);
      canvas.width = width;
      canvas.height = height;
      drawCalendarPage(canvas.getContext('2d'), page, { ...settings, width, height, images: (id) => store.get(id) });
      return true;
    },
    [store, settings],
  );

  const renderPreview = useCallback(
    (canvas, page, cssWidth, isLive) =>
      enqueue(() => {
        if (!isLive() || !canvas) return false;
        const width = Math.round(cssWidth * pixelRatio());
        return paint(canvas, page, width, Math.round(width / aspect), isLive);
      }).catch(() => false),
    [enqueue, paint, aspect],
  );

  const baseKey = `${sizeKey}|${themeKey}|${year}|${titleText}`;
  const drawKey = (page) =>
    page.type === 'cover'
      ? `${baseKey}|cover|${page.photo?.id || ''}:${page.photo?.rotate || 0}`
      : `${baseKey}|${page.month}|${weekStart}|${showEventNames}|${eventsKey}|${page.photo?.id || ''}:${page.photo?.rotate || 0}`;

  /* ---------- Changing a page's photo ---------- */

  const usedBy = useMemo(() => {
    const map = new Map();
    picks.months.forEach((photo, month) => photo && !map.has(photo.id) && map.set(photo.id, month));
    if (picks.cover) map.set(picks.cover.id, 'cover');
    return map;
  }, [picks]);

  const candidatesFor = useCallback(
    (slot) => {
      if (slot === 'cover') return [...stills].sort((a, b) => photoScore(b) - photoScore(a)).slice(0, STRIP_SIZE);
      return monthCandidates(stills, slot, sizeKey).slice(0, STRIP_SIZE);
    },
    [stills, sizeKey],
  );

  /** Put the photo on this page; if another page had it, the two pages swap. */
  const choose = useCallback((slot, photo) => {
    setPicks((current) => {
      const months = [...current.months];
      let cover = current.cover;
      const previous = slot === 'cover' ? cover : months[slot];
      if (previous?.id === photo.id) return current;
      if (slot !== 'cover' && cover?.id === photo.id) cover = previous;
      else {
        const other = months.findIndex((item, month) => item?.id === photo.id && month !== slot);
        if (other >= 0) months[other] = previous;
      }
      if (slot === 'cover') cover = photo;
      else months[slot] = photo;
      return { cover, months };
    });
  }, []);

  /** The next photo in the page's list that no other page is using (or the next one at all). */
  const nextPhoto = (slot) => {
    const list = candidatesFor(slot);
    if (list.length < 2) return;
    const current = slot === 'cover' ? picks.cover : picks.months[slot];
    const at = list.findIndex((photo) => photo.id === current?.id);
    for (let step = 1; step <= list.length; step += 1) {
      const photo = list[(at + step + list.length) % list.length];
      if (!usedBy.has(photo.id)) return choose(slot, photo);
    }
    choose(slot, list[(at + 1) % list.length]);
  };

  /* ---------- PDF ---------- */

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
          await paint(canvas, pages[i], width, height, () => !signal.aborted);
          if (signal.aborted) return null;
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
          if (!blob) throw new Error('The page could not be encoded');
          return new Uint8Array(await blob.arrayBuffer());
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      });
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      rendered.push({ jpeg, width, height });
      setProgress({ done: i + 1, total: pages.length });
    }
    const pdfTitle = `${titleText.trim() || 'Calendar'} ${year}`;
    const blob = buildPdf(rendered, { widthPt: mmToPt(size.widthMm), heightPt: mmToPt(size.heightMm), title: pdfTitle });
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
      popup = window.open('', '_blank');
      if (popup?.document?.body) {
        popup.document.title = 'Photo calendar';
        popup.document.body.style.cssText = 'font:16px system-ui,sans-serif;padding:2rem;color:#444';
        popup.document.body.textContent = 'Preparing your calendar…';
      }
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setReadyPdf(null);
    try {
      const pdf = await makePdf(controller.signal);
      if (action === 'download') {
        saveUrl(pdf.url, safeFileName(`${titleText.trim() || 'Calendar'} ${year}`, 'Calendar', 'pdf'));
        onToast?.('Calendar saved');
      } else if (popup && !popup.closed) popup.location.href = pdf.url;
      else setReadyPdf(pdf);
    } catch (error) {
      popup?.close();
      if (error?.name !== 'AbortError') onToast?.('The calendar couldn’t be made. Please try again.');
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
        else if (abortRef.current) abortRef.current.abort();
        else onClose();
      } else if (viewing !== null && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        if (event.target?.closest?.('[role="group"]')) return; // moving along the photo strip
        event.stopPropagation();
        setViewing((current) => Math.min(pages.length - 1, Math.max(0, current + (event.key === 'ArrowLeft' ? -1 : 1))));
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [onClose, viewing, pages.length]);

  const busy = Boolean(progress);
  const showReady = readyPdf && readyPdf.pages === pages && readyPdf.settings === settings;
  const viewIndex = viewing !== null && pages.length ? Math.min(viewing, pages.length - 1) : null;
  const viewSlot = viewIndex !== null ? slotOf(pages[viewIndex]) : null;
  const viewPhoto = viewIndex !== null ? pages[viewIndex].photo : null;
  const viewCandidates = useMemo(() => {
    if (viewSlot === null) return [];
    const list = candidatesFor(viewSlot);
    return viewPhoto && !list.some((photo) => photo.id === viewPhoto.id) ? [viewPhoto, ...list] : list;
  }, [viewSlot, viewPhoto, candidatesFor]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Make a photo calendar"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <CalendarDays className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Photo calendar</p>
            <p className="truncate text-xs text-white/55">
              {year} · {pages.length} pages{eventCount ? ` · ${eventCount} birthday${eventCount === 1 ? '' : 's'} & anniversar${eventCount === 1 ? 'y' : 'ies'}` : ''}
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
              Some photos couldn’t be downloaded from Google Drive, so they show as empty boxes. Check your connection and open the calendar again.
            </p>
          )}
          {pages.length ? (
            <>
              <p className="mb-4 text-xs text-white/50">Tap a month to change its photo.</p>
              <div className={`grid gap-4 sm:gap-5 ${aspect > 1.1 ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4'}`}>
                {pages.map((page, index) => (
                  <PageThumb key={index} page={page} drawKey={drawKey(page)} aspect={aspect} paper={theme.paper} render={renderPreview} onOpen={() => setViewing(index)} />
                ))}
              </div>
            </>
          ) : (
            <p className="py-20 text-center text-sm text-white/60">Choose some photos to make a calendar — videos can’t go on a printed page.</p>
          )}
        </div>

        <aside className="w-full shrink-0 space-y-7 border-t border-white/10 bg-stone-900/60 p-5 sm:p-6 lg:w-[24rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <section>
            <Label>Year</Label>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setYear((value) => Math.max(thisYear - 5, value - 1))} disabled={year <= thisYear - 5} className="icon-btn-dark bg-white/10 disabled:opacity-30" aria-label="Previous year">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <span className="flex-1 text-center font-display text-2xl font-semibold tabular-nums" aria-live="polite" aria-label={`Calendar year ${year}`}>
                {year}
              </span>
              <button type="button" onClick={() => setYear((value) => Math.min(thisYear + 5, value + 1))} disabled={year >= thisYear + 5} className="icon-btn-dark bg-white/10 disabled:opacity-30" aria-label="Next year">
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </section>

          <section>
            <Label>Title</Label>
            <input
              value={titleText}
              onChange={(event) => setTitleText(event.target.value.slice(0, 50))}
              placeholder="Our year"
              aria-label="Calendar title"
              className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
            />
          </section>

          <section>
            <Label>Page size</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Page size">
              {Object.entries(CALENDAR_SIZES).map(([key, value]) => (
                <Choice key={key} checked={sizeKey === key} label={value.label} onClick={() => setSizeKey(key)} className="flex-col px-1 py-3 text-[11px]">
                  <span className="rounded-[3px] border-2 border-current" style={{ width: (value.widthMm / Math.max(value.widthMm, value.heightMm)) * 22, height: (value.heightMm / Math.max(value.widthMm, value.heightMm)) * 22 }} />
                  {value.short}
                </Choice>
              ))}
            </div>
          </section>

          <section>
            <Label>Paper</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Paper">
              {Object.entries(CALENDAR_THEMES).map(([key, value]) => (
                <Choice key={key} checked={themeKey === key} onClick={() => setThemeKey(key)}>
                  <span className="h-4 w-4 shrink-0 rounded-full border border-white/30" style={{ background: value.paper }} />
                  {value.label}
                  {themeKey === key && <Check className="h-3.5 w-3.5 shrink-0" />}
                </Choice>
              ))}
            </div>
          </section>

          <section>
            <Label>Weeks start on</Label>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Weeks start on">
              {[
                ['monday', 'Monday'],
                ['sunday', 'Sunday'],
              ].map(([key, label]) => (
                <Choice key={key} checked={weekStart === key} onClick={() => setWeekStart(key)}>
                  {label}
                </Choice>
              ))}
            </div>
          </section>

          <section>
            <Label>Show</Label>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 px-3.5 py-2.5 hover:border-white/30">
              <input type="checkbox" checked={showEventNames} onChange={(event) => setShowEventNames(event.target.checked)} className="h-4 w-4 cursor-pointer accent-white" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">Birthday & anniversary names</span>
                <span className="block text-[11px] text-white/50">{eventCount ? 'Off: just 🎂 / 💍 on the day' : 'None added yet'}</span>
              </span>
            </label>
          </section>

          <section>
            <Label>Photos</Label>
            <p className="mb-2.5 text-[12px] leading-relaxed text-white/55">Each month gets its best photo taken in that month, when there is one. Tap a page to pick another.</p>
            <button
              type="button"
              onClick={() => setPicks(pickCalendarPhotos(stills, sizeKey))}
              disabled={!stills.length}
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 text-sm font-medium hover:bg-white/10 disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" />
              Choose photos again
            </button>
          </section>

          <div className="space-y-2.5 border-t border-white/10 pt-6 lg:sticky lg:-bottom-6 lg:-mx-6 lg:-mb-6 lg:bg-[#161311] lg:px-6 lg:pb-6">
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
            </p>
          </div>
        </aside>
      </div>

      {viewIndex !== null && (
        <PageViewer
          pages={pages}
          index={viewIndex}
          drawKey={drawKey(pages[viewIndex])}
          aspect={aspect}
          paper={theme.paper}
          render={renderPreview}
          candidates={viewCandidates}
          current={viewPhoto}
          usedBy={usedBy}
          onChoose={(photo) => choose(viewSlot, photo)}
          onNext={() => nextPhoto(viewSlot)}
          onChange={(index) => setViewing(Math.min(pages.length - 1, Math.max(0, index)))}
          onClose={() => setViewing(null)}
        />
      )}
    </motion.div>
  );
}
