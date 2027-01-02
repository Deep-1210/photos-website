import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, CloudUpload, Crop, Download, Eye, FlipHorizontal2, ImageOff, LoaderCircle, Palette, RotateCcw, RotateCw, SlidersHorizontal, Undo2, Wand2, X } from 'lucide-react';
import { Section, Slider } from './StudioControls.jsx';
import {
  ASPECTS,
  DEFAULT_EDIT,
  FILTERS,
  JPEG_QUALITY,
  MAX_SOURCE_EDGE,
  STRAIGHTEN_LIMIT,
  WORKING_EDGE,
  aspectRatioFor,
  autoEnhance,
  canvasToBlob,
  changedGroups,
  downscale,
  editKey,
  editedFileName,
  fitAspect,
  frameSize,
  isEdited,
  mirrorRect,
  moveRect,
  orientSource,
  outputSize,
  renderEdited,
  resizeRect,
  toNorm,
  toPx,
  turnRect,
} from '../editing/photoEdits.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { getMediaUrl } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';

const TABS = [
  { key: 'crop', label: 'Crop', icon: Crop, group: 'crop' },
  { key: 'rotate', label: 'Rotate', icon: RotateCw, group: 'rotate' },
  { key: 'adjust', label: 'Adjust', icon: SlidersHorizontal, group: 'adjust' },
  { key: 'filters', label: 'Filters', icon: Palette, group: 'filter' },
];
const CORNERS = ['nw', 'ne', 'sw', 'se'];
const HISTORY_LIMIT = 60;
const COALESCE_MS = 900; // slider steps this close together undo as one change
const THUMB_EDGE = 180;

const signed = (v) => (v > 0 ? `+${v}` : String(v));

/** Fetch and decode the photo: Google's resized copy (up to 4096 px), else the original from Drive. */
async function loadImage(photo, apiKey, signal) {
  const sources = [[`https://lh3.googleusercontent.com/d/${encodeURIComponent(photo.id)}=w${MAX_SOURCE_EDGE}-h${MAX_SOURCE_EDGE}`, { mode: 'cors', referrerPolicy: 'no-referrer' }]];
  if (apiKey) sources.push([getMediaUrl(photo, apiKey), { mode: 'cors' }]);
  let lastError = new Error('No image source');
  for (const [url, options] of sources) {
    try {
      const response = await fetch(url, { ...options, signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      return await createImageBitmap(blob);
    } catch (error) {
      if (signal.aborted) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

/** The value, `delay` ms after it stops changing. */
function useSettled(value, delay = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

function ThirdsGrid({ className = 'bg-white/45' }) {
  return (
    <span className="pointer-events-none absolute inset-0" aria-hidden="true">
      <span className={`absolute inset-y-0 left-1/3 w-px ${className}`} />
      <span className={`absolute inset-y-0 left-2/3 w-px ${className}`} />
      <span className={`absolute inset-x-0 top-1/3 h-px ${className}`} />
      <span className={`absolute inset-x-0 top-2/3 h-px ${className}`} />
    </span>
  );
}

function FilterThumb({ source, edit, filterKey }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && source) renderEdited(source, { ...edit, filter: filterKey, intensity: 100 }, { target: ref.current });
  }, [source, edit, filterKey]);
  return <canvas ref={ref} width={1} height={1} className="h-full w-full object-cover" aria-hidden="true" />;
}

function ToolButton({ icon: Icon, children, className = '', ...props }) {
  return (
    <button
      type="button"
      className={`flex h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-medium transition-colors hover:border-white/35 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
      {...props}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0" />}
      <span className="truncate">{children}</span>
    </button>
  );
}

function SmallButton({ icon: Icon, children, ...props }) {
  return (
    <button
      type="button"
      className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent"
      {...props}
    >
      <Icon className="h-3.5 w-3.5" />
      {children}
    </button>
  );
}

/**
 * "Edit photo": crop, turn / flip / straighten, adjust light and colour, apply a filter; then download
 * the result as a JPEG or (when allowed) save a copy to Drive through `onSaveCopy`.
 */
export default function PhotoEditor({ photo, canSaveToDrive = false, onSaveCopy, onClose, onToast }) {
  const apiKey = getDriveConfig().apiKey;
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [info, setInfo] = useState(null); // { workW, workH, baseW, baseH, thumb }
  const sourcesRef = useRef(null); // { base, work, thumb }

  const [edit, setEdit] = useState(DEFAULT_EDIT);
  const editRef = useRef(DEFAULT_EDIT);
  const historyRef = useRef([]);
  const lastCommitRef = useRef({ key: null, time: 0 });
  const [undoCount, setUndoCount] = useState(0);

  const [tab, setTab] = useState('crop');
  const [comparing, setComparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState('idle'); // idle | exporting | saving | saved
  const [hideOriginal, setHideOriginal] = useState(false);
  const [savedKey, setSavedKey] = useState(() => editKey(DEFAULT_EDIT));
  const [confirming, setConfirming] = useState(false);
  const [stage, setStage] = useState({ width: 0, height: 0 });

  const dialogRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const dragRef = useRef(null);
  const photoRef = useRef(photo);
  photoRef.current = photo;

  const ready = status === 'ready';
  const busy = phase === 'exporting' || phase === 'saving';
  const settledEdit = useSettled(edit);
  const groups = changedGroups(edit);
  const edited = isEdited(edit);
  const currentKey = editKey(edit);
  const unsaved = edited && currentKey !== savedKey;
  const showSaved = phase === 'saved' && currentKey === savedKey;
  const fileName = editedFileName(photo);

  useEffect(() => lockScroll(), []);

  // Focus the dialog (so keys land here, not on the viewer underneath); give focus back on close.
  useEffect(() => {
    const previous = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, []);

  // ---- Load the photo ---------------------------------------------------------------------------
  useEffect(() => {
    const current = photoRef.current;
    const controller = new AbortController();
    setStatus('loading');
    setLoadError('');
    if (!current || current.isVideo) {
      setStatus('error');
      setLoadError('Only photos can be edited here, not videos.');
      return undefined;
    }
    loadImage(current, apiKey, controller.signal)
      .then((bitmap) => {
        if (controller.signal.aborted) {
          bitmap.close?.();
          return;
        }
        const base = orientSource(bitmap, current.rotate || 0, MAX_SOURCE_EDGE);
        bitmap.close?.();
        const work = downscale(base, WORKING_EDGE);
        const thumb = downscale(work, THUMB_EDGE);
        sourcesRef.current = { base, work, thumb };
        setInfo({ workW: work.width, workH: work.height, baseW: base.width, baseH: base.height, thumb });
        setStatus('ready');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setLoadError(
          error?.name === 'InvalidStateError' || error?.name === 'EncodingError'
            ? 'This photo’s file type can’t be edited in this browser.'
            : 'The photo couldn’t be loaded from Google Drive. Check your connection and try again.',
        );
        setStatus('error');
      });
    return () => controller.abort();
  }, [photo?.id, photo?.rotate, photo?.isVideo, apiKey, attempt]);

  // Free the big canvases when the editor closes.
  useEffect(
    () => () => {
      const sources = sourcesRef.current;
      if (!sources) return;
      for (const canvas of Object.values(sources)) {
        canvas.width = 0;
        canvas.height = 0;
      }
    },
    [],
  );

  // ---- Stage size --------------------------------------------------------------------------------
  useEffect(() => {
    const element = stageRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setStage((current) => (Math.abs(current.width - width) < 0.5 && Math.abs(current.height - height) < 0.5 ? current : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // ---- Edit state with undo ----------------------------------------------------------------------
  const commit = useCallback((producer, key = null) => {
    const current = editRef.current;
    const next = typeof producer === 'function' ? producer(current) : producer;
    if (!next || next === current) return;
    const now = performance.now();
    const last = lastCommitRef.current;
    const coalesce = key && key === last.key && (key.startsWith('drag:') || now - last.time < COALESCE_MS);
    if (!coalesce) {
      historyRef.current.push(current);
      if (historyRef.current.length > HISTORY_LIMIT) historyRef.current.shift();
    }
    lastCommitRef.current = { key, time: now };
    editRef.current = next;
    setEdit(next);
    setUndoCount(historyRef.current.length);
  }, []);

  const undo = useCallback(() => {
    const previous = historyRef.current.pop();
    if (!previous) return;
    lastCommitRef.current = { key: null, time: 0 };
    editRef.current = previous;
    setEdit(previous);
    setUndoCount(historyRef.current.length);
  }, []);

  const set = (key, value) => commit((current) => (current[key] === value ? current : { ...current, [key]: value }), key);

  // ---- Preview ------------------------------------------------------------------------------------
  const cropping = tab === 'crop' && !comparing;
  const previewEdit = comparing ? DEFAULT_EDIT : edit;
  const previewCrop = tab !== 'crop';
  const content = info ? outputSize(info.workW, info.workH, previewEdit, { crop: previewCrop }) : null;
  const fit = content && stage.width > 0 && stage.height > 0 ? Math.min(stage.width / content.width, stage.height / content.height) : 0;
  const display = content ? { width: Math.max(0, Math.floor(content.width * fit)), height: Math.max(0, Math.floor(content.height * fit)) } : { width: 0, height: 0 };

  // While cropping the whole frame is shown, so moving the crop box doesn't need a redraw.
  const renderEdit = previewCrop ? previewEdit : { ...previewEdit, crop: null };
  const renderEditRef = useRef(renderEdit);
  renderEditRef.current = renderEdit;
  const renderKey = `${previewCrop}|${JSON.stringify(renderEdit)}`;
  useEffect(() => {
    if (!ready) return undefined;
    const raf = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      const sources = sourcesRef.current;
      if (canvas && sources) renderEdited(sources.work, renderEditRef.current, { crop: true, target: canvas });
    });
    return () => cancelAnimationFrame(raf);
  }, [ready, renderKey]);

  // ---- Crop box -------------------------------------------------------------------------------------
  const frame = info ? frameSize(info.workW, info.workH, edit.quarter) : { width: 1, height: 1 };
  const ratio = aspectRatioFor(edit.aspect, frame.width, frame.height);
  const cropPx = toPx(edit.crop, frame.width, frame.height);
  const k = display.width / frame.width || 1; // frame pixels → screen pixels
  const minCrop = Math.min(Math.min(frame.width, frame.height) * 0.5, Math.max(Math.min(frame.width, frame.height) * 0.05, 56 / k));
  const boxStyle = { left: cropPx.x * k, top: cropPx.y * k, width: cropPx.w * k, height: cropPx.h * k };

  const startDrag = (mode) => (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { mode, pointerId: event.pointerId, x: event.clientX, y: event.clientY, rect: cropPx, frame, ratio, k, minCrop, key: `drag:${event.timeStamp}` };
    setDragging(true);
  };
  const moveDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = (event.clientX - drag.x) / drag.k;
    const dy = (event.clientY - drag.y) / drag.k;
    const { width, height } = drag.frame;
    const next = drag.mode === 'move' ? moveRect(drag.rect, dx, dy, width, height) : resizeRect(drag.rect, drag.mode, dx, dy, drag.ratio, width, height, drag.minCrop);
    commit((current) => ({ ...current, crop: toNorm(next, width, height) }), drag.key);
  };
  const endDrag = (event) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
  };
  const cropKey = (event) => {
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const dir = arrows[event.key];
    if (!dir) return;
    event.preventDefault();
    const step = Math.max(1, Math.min(frame.width, frame.height) * 0.01);
    const [dx, dy] = [dir[0] * step, dir[1] * step];
    const next = event.shiftKey ? resizeRect(cropPx, 'se', dx, dy, ratio, frame.width, frame.height, minCrop) : moveRect(cropPx, dx, dy, frame.width, frame.height);
    commit((current) => ({ ...current, crop: toNorm(next, frame.width, frame.height) }), event.shiftKey ? 'key-resize' : 'key-move');
  };

  const chooseAspect = (key) =>
    commit((current) => {
      if (current.aspect === key && key === 'free') return current;
      const f = frameSize(info.workW, info.workH, current.quarter);
      const crop = key === 'free' ? current.crop : fitAspect(aspectRatioFor(key, f.width, f.height), f.width, f.height);
      return { ...current, aspect: key, crop };
    }, null);

  // ---- Rotate ---------------------------------------------------------------------------------------
  const turn = (dir) =>
    commit((current) => {
      const quarter = (((current.quarter + (current.flipH ? -dir : dir)) % 4) + 4) % 4; // screen direction, even when flipped
      const f = frameSize(info.workW, info.workH, quarter);
      const presetRatio = aspectRatioFor(current.aspect, f.width, f.height);
      const crop = presetRatio ? fitAspect(presetRatio, f.width, f.height) : turnRect(current.crop, dir);
      return { ...current, quarter, crop };
    }, null);
  const resetRotation = () =>
    commit((current) => {
      // A turn or flip moved the crop with the picture: start the crop again from the untouched frame.
      const moved = current.quarter % 4 !== 0 || current.flipH;
      const presetRatio = aspectRatioFor(current.aspect, info.workW, info.workH);
      const crop = !moved ? current.crop : presetRatio ? fitAspect(presetRatio, info.workW, info.workH) : null;
      return { ...current, quarter: 0, flipH: false, straighten: 0, crop };
    }, null);
  const flip = () => commit((current) => ({ ...current, flipH: !current.flipH, straighten: -current.straighten, crop: mirrorRect(current.crop) }), null);

  // ---- Auto enhance -----------------------------------------------------------------------------------
  const enhance = () => {
    const sources = sourcesRef.current;
    if (!sources) return;
    try {
      const current = editRef.current;
      const small = renderEdited(sources.work, current, { scale: Math.min(1, 256 / Math.max(sources.work.width, sources.work.height)), color: false });
      const values = autoEnhance(small.getContext('2d').getImageData(0, 0, small.width, small.height).data);
      commit({ ...current, ...values }, null);
      onToast?.('Auto enhance applied');
    } catch {
      onToast?.('Auto enhance isn’t available for this photo');
    }
  };

  const resetAll = () => {
    if (!edited) return;
    commit({ ...DEFAULT_EDIT }, null);
  };
  const resetKeys = (keys) => commit((current) => ({ ...current, ...Object.fromEntries(keys.map((key) => [key, DEFAULT_EDIT[key]])) }), null);

  // ---- Export ---------------------------------------------------------------------------------------------
  const renderFull = async () => {
    await new Promise((resolve) => setTimeout(resolve, 40)); // let the spinner paint first
    const sources = sourcesRef.current;
    const snapshot = editRef.current;
    const canvas = renderEdited(sources.base, snapshot);
    try {
      return { blob: await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY), key: editKey(snapshot) };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  };

  const download = async () => {
    if (!ready || busy) return;
    setPhase('exporting');
    try {
      const { blob, key } = await renderFull();
      downloadBlob(blob, fileName);
      setSavedKey(key);
      onToast?.('Edited photo downloaded');
    } catch {
      onToast?.('The edited photo couldn’t be made. Try again, or use a smaller crop.');
    }
    setPhase('idle');
  };

  const saveCopy = async () => {
    if (!ready || busy || !onSaveCopy) return;
    setPhase('saving');
    try {
      const { blob, key } = await renderFull();
      const ok = await onSaveCopy(blob, { fileName, hideOriginal });
      if (ok) {
        setSavedKey(key);
        setPhase('saved');
        return;
      }
    } catch {
      onToast?.('The copy couldn’t be saved to Drive.');
    }
    setPhase('idle');
  };

  // ---- Closing ------------------------------------------------------------------------------------------
  const requestClose = useCallback(() => {
    if (busy) return;
    if (unsaved) setConfirming(true);
    else onClose();
  }, [busy, unsaved, onClose]);

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        event.preventDefault();
        if (confirming) setConfirming(false);
        else requestClose();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z') {
        event.stopPropagation();
        event.preventDefault();
        if (!confirming && !busy) undo();
        return;
      }
      // Keys aimed outside the editor mustn't reach the viewer underneath.
      if (!dialogRef.current?.contains(event.target)) event.stopPropagation();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [confirming, requestClose, undo, busy]);

  // ---- Compare --------------------------------------------------------------------------------------------
  const compareHandlers = {
    onPointerDown: (event) => {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setComparing(true);
    },
    onPointerUp: () => setComparing(false),
    onPointerCancel: () => setComparing(false),
    onLostPointerCapture: () => setComparing(false),
    onKeyDown: (event) => {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        setComparing(true);
      }
    },
    onKeyUp: () => setComparing(false),
    onBlur: () => setComparing(false),
    onContextMenu: (event) => event.preventDefault(),
  };

  const exportSize = info ? outputSize(info.baseW, info.baseH, edit) : null;
  const straightenFormat = (v) => `${v > 0 ? '+' : ''}${v}°`;

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Edit photo"
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onKeyDown={(event) => event.stopPropagation()}
      className="fixed inset-0 z-[85] flex flex-col overflow-x-hidden bg-stone-950 text-white outline-none"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <Wand2 className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Edit photo</p>
            <p className="truncate text-xs text-white/55">{photo?.title || photo?.name || 'Photo'}</p>
          </div>
        </div>
        <button type="button" onClick={requestClose} disabled={busy} className="icon-btn-dark shrink-0 bg-white/10 disabled:opacity-40" aria-label="Close" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden lg:flex-row lg:overflow-hidden">
        {/* Preview */}
        <div className="flex min-w-0 flex-col lg:flex-1">
          <div ref={stageRef} className="relative flex h-[min(56vh,560px)] shrink-0 items-center justify-center p-6 lg:h-auto lg:min-h-0 lg:flex-1 lg:p-8">
            {ready && (
              <div className="relative" style={{ width: display.width, height: display.height }}>
                <canvas ref={canvasRef} width={1} height={1} className="absolute inset-0 h-full w-full rounded-sm shadow-2xl ring-1 ring-white/10" aria-label={comparing ? 'Original photo' : 'Edited photo preview'} role="img" />
                {tab === 'rotate' && !comparing && <ThirdsGrid className="bg-white/30" />}
                {cropping && (
                  <>
                    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                      <div className="absolute shadow-[0_0_0_9999px_rgba(0,0,0,0.58)]" style={boxStyle} />
                    </div>
                    <div
                      role="group"
                      tabIndex={0}
                      aria-label="Crop area. Drag to move it and drag its corners to resize. Arrow keys move it; Shift and arrow keys resize it."
                      className="absolute cursor-move touch-none outline-1 outline-white/90 [outline-style:solid] focus-visible:outline-2 focus-visible:outline-amber-300"
                      style={boxStyle}
                      onPointerDown={startDrag('move')}
                      onPointerMove={moveDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      onKeyDown={cropKey}
                    >
                      {dragging && <ThirdsGrid />}
                      {CORNERS.map((corner) => (
                        <span
                          key={corner}
                          onPointerDown={startDrag(corner)}
                          className={`absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center ${corner === 'nw' || corner === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'}`}
                          style={{ left: corner.includes('w') ? 0 : '100%', top: corner.includes('n') ? 0 : '100%' }}
                          aria-hidden="true"
                        >
                          <span className="h-4 w-4 rounded-full border-2 border-stone-900/40 bg-white shadow-md" />
                        </span>
                      ))}
                    </div>
                  </>
                )}
                {comparing && <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider">Original</span>}
              </div>
            )}
            {status === 'loading' && (
              <div className="flex flex-col items-center gap-3 text-center" role="status">
                <LoaderCircle className="h-8 w-8 animate-spin text-white/70" />
                <p className="text-sm text-white/70">Loading the full-size photo…</p>
              </div>
            )}
            {status === 'error' && (
              <div className="flex max-w-sm flex-col items-center gap-3 text-center" role="alert">
                <ImageOff className="h-9 w-9 text-white/50" />
                <p className="text-sm text-white/80">{loadError}</p>
                <div className="flex gap-2">
                  {!photo?.isVideo && (
                    <button type="button" onClick={() => setAttempt((n) => n + 1)} className="h-10 cursor-pointer rounded-full bg-white px-4 text-sm font-semibold text-stone-900">
                      Try again
                    </button>
                  )}
                  <button type="button" onClick={onClose} className="h-10 cursor-pointer rounded-full bg-white/10 px-4 text-sm font-medium hover:bg-white/15">
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3 sm:px-5">
            <div className="flex items-center gap-1">
              <SmallButton icon={Undo2} onClick={undo} disabled={!ready || undoCount === 0 || busy} title="Undo (Ctrl+Z)">
                Undo
              </SmallButton>
              <SmallButton icon={RotateCcw} onClick={resetAll} disabled={!ready || !edited || busy}>
                Reset all
              </SmallButton>
            </div>
            <button
              type="button"
              disabled={!ready || !edited}
              aria-pressed={comparing}
              className="flex h-9 cursor-pointer touch-none select-none items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-xs font-medium transition-colors [-webkit-touch-callout:none] hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-35 aria-pressed:bg-white aria-pressed:text-stone-900"
              {...compareHandlers}
            >
              <Eye className="h-3.5 w-3.5" />
              Hold to compare
            </button>
          </div>
        </div>

        {/* Tools */}
        <aside className="flex w-full min-w-0 shrink-0 flex-col border-t border-white/10 bg-stone-900/60 lg:w-[24rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <div className="sticky top-0 z-10 border-b border-white/10 bg-[#1a1715] px-3 pb-2 pt-3 sm:px-4">
            <div className="flex gap-1" role="tablist" aria-label="Editing tools">
              {TABS.map(({ key, label, icon: Icon, group }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  id={`photo-edit-tab-${key}`}
                  aria-selected={tab === key}
                  aria-controls="photo-edit-panel"
                  onClick={() => setTab(key)}
                  className={`relative flex h-14 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors ${tab === key ? 'bg-white/12 text-white' : 'text-white/55 hover:bg-white/5 hover:text-white'}`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                  {groups[group] && (
                    <>
                      <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />
                      <span className="sr-only">(changed)</span>
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>

          <fieldset disabled={!ready} id="photo-edit-panel" role="tabpanel" aria-labelledby={`photo-edit-tab-${tab}`} className="min-w-0 flex-1 space-y-7 p-5 disabled:opacity-50 sm:p-6">
            {tab === 'crop' && (
              <>
                <Section title="Crop shape">
                  <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Crop shape">
                    {ASPECTS.map((option) => {
                      const selected = edit.aspect === option.key;
                      const r = option.ratio === 'original' ? frame.width / frame.height : option.ratio;
                      const iconW = r ? (r >= 1 ? 22 : Math.round(22 * r)) : 20;
                      const iconH = r ? (r >= 1 ? Math.round(22 / r) : 22) : 16;
                      return (
                        <button
                          key={option.key}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => chooseAspect(option.key)}
                          className={`flex h-16 min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border px-1 text-[11px] font-medium transition-colors ${selected ? 'border-white bg-white/10 text-white' : 'border-white/10 text-white/70 hover:border-white/30'}`}
                        >
                          <span className={`rounded-[3px] border-2 border-current ${r ? '' : 'border-dashed'}`} style={{ width: Math.max(8, iconW), height: Math.max(8, iconH) }} aria-hidden="true" />
                          <span className="max-w-full truncate">{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2.5 text-xs text-white/45">Drag the box to move it, or its corners to resize it.</p>
                </Section>
                {groups.crop && (
                  <SmallButton icon={RotateCcw} onClick={() => commit((current) => ({ ...current, crop: null, aspect: 'free' }), null)}>
                    Reset crop
                  </SmallButton>
                )}
              </>
            )}

            {tab === 'rotate' && (
              <>
                <Section title="Turn & flip">
                  <div className="grid grid-cols-3 gap-2">
                    <ToolButton icon={RotateCcw} onClick={() => turn(-1)} title="Turn left" aria-label="Turn left">
                      Left
                    </ToolButton>
                    <ToolButton icon={RotateCw} onClick={() => turn(1)} title="Turn right" aria-label="Turn right">
                      Right
                    </ToolButton>
                    <ToolButton icon={FlipHorizontal2} onClick={flip} title="Flip horizontal" aria-label="Flip horizontal" aria-pressed={edit.flipH} className={edit.flipH ? 'border-white/60 bg-white/15' : ''}>
                      Flip
                    </ToolButton>
                  </div>
                </Section>
                <Section title="Straighten">
                  <Slider label="Angle" value={edit.straighten} min={-STRAIGHTEN_LIMIT} max={STRAIGHTEN_LIMIT} step={0.5} onChange={(value) => set('straighten', value)} format={straightenFormat} marker={0} />
                  <p className="mt-2.5 text-xs text-white/45">Line the horizon up with the grid. The photo zooms in a little so no empty corners show.</p>
                </Section>
                {groups.rotate && (
                  <SmallButton icon={RotateCcw} onClick={resetRotation}>
                    Reset rotation
                  </SmallButton>
                )}
              </>
            )}

            {tab === 'adjust' && (
              <>
                <button
                  type="button"
                  onClick={enhance}
                  className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-gradient-to-r from-amber-300/15 via-white/5 to-sky-300/15 text-sm font-semibold transition-colors hover:border-white/35"
                >
                  <Wand2 className="h-4 w-4" />
                  Auto enhance
                </button>
                <Section title="Light & colour">
                  <div className="space-y-4">
                    <Slider label="Brightness" value={edit.brightness} min={-100} max={100} onChange={(value) => set('brightness', value)} marker={0} format={signed} />
                    <Slider label="Contrast" value={edit.contrast} min={-100} max={100} onChange={(value) => set('contrast', value)} marker={0} format={signed} />
                    <Slider label="Saturation" value={edit.saturation} min={-100} max={100} onChange={(value) => set('saturation', value)} marker={0} format={signed} />
                    <Slider label="Warmth" value={edit.warmth} min={-100} max={100} onChange={(value) => set('warmth', value)} marker={0} format={(v) => (v > 0 ? `Warm ${v}` : v < 0 ? `Cool ${-v}` : '0')} />
                  </div>
                </Section>
                <Section title="Effects">
                  <Slider label="Vignette" value={edit.vignette} min={0} max={100} onChange={(value) => set('vignette', value)} format={String} />
                </Section>
                {groups.adjust && (
                  <SmallButton icon={RotateCcw} onClick={() => resetKeys(['brightness', 'contrast', 'saturation', 'warmth', 'vignette'])}>
                    Reset adjustments
                  </SmallButton>
                )}
              </>
            )}

            {tab === 'filters' && (
              <>
                <Section title="Filter">
                  <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Filter">
                    {FILTERS.map((option) => {
                      const selected = edit.filter === option.key;
                      return (
                        <button
                          key={option.key}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          aria-label={option.label}
                          onClick={() => set('filter', option.key)}
                          className="group min-w-0 cursor-pointer text-center"
                        >
                          <span className={`block aspect-square overflow-hidden rounded-xl border-2 bg-black transition-colors ${selected ? 'border-white' : 'border-transparent group-hover:border-white/30'}`}>
                            {info?.thumb && <FilterThumb source={info.thumb} edit={settledEdit} filterKey={option.key} />}
                          </span>
                          <span className={`mt-1 block truncate text-[11px] font-medium ${selected ? 'text-white' : 'text-white/60'}`}>{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </Section>
                <Section title="Strength">
                  <Slider label="Intensity" value={edit.intensity} min={0} max={100} onChange={(value) => set('intensity', value)} disabled={edit.filter === 'none'} format={(v) => `${v}%`} />
                </Section>
              </>
            )}
          </fieldset>

          <div className="space-y-3 border-t border-white/10 p-5 sm:p-6 lg:sticky lg:bottom-0 lg:bg-[#161311]">
            {showSaved ? (
              <>
                <p className="flex items-center gap-2 text-sm font-medium text-emerald-300" role="status">
                  <Check className="h-4 w-4 shrink-0" />
                  A copy was saved to Drive{hideOriginal ? ' and the original is hidden' : ''}.
                </p>
                <button type="button" onClick={onClose} className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01]">
                  Done
                </button>
                <button type="button" onClick={download} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white">
                  <Download className="h-4 w-4" />
                  Download it too
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={download}
                  disabled={!ready || busy}
                  className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100"
                >
                  {phase === 'exporting' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  {phase === 'exporting' ? 'Preparing…' : 'Download'}
                </button>
                {canSaveToDrive && onSaveCopy && (
                  <>
                    <label className={`flex cursor-pointer items-center gap-2.5 text-sm text-white/80 ${busy ? 'cursor-not-allowed opacity-50' : ''}`}>
                      <input type="checkbox" checked={hideOriginal} disabled={busy} onChange={(event) => setHideOriginal(event.target.checked)} className="h-4 w-4 shrink-0 cursor-pointer accent-white" />
                      Hide the original from the site
                    </label>
                    <button
                      type="button"
                      onClick={saveCopy}
                      disabled={!ready || busy}
                      className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {phase === 'saving' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />}
                      {phase === 'saving' ? 'Saving…' : 'Save a copy to Drive'}
                    </button>
                  </>
                )}
                <p className="text-center text-[11px] text-white/40">
                  {exportSize ? `${exportSize.width} × ${exportSize.height} px JPEG · ` : ''}
                  The original photo isn’t changed.
                </p>
              </>
            )}
          </div>
        </aside>
      </div>

      {confirming && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setConfirming(false)}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="photo-edit-discard-title"
            aria-describedby="photo-edit-discard-text"
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-stone-900 p-5 shadow-2xl"
          >
            <p id="photo-edit-discard-title" className="text-base font-semibold">
              Discard your edits?
            </p>
            <p id="photo-edit-discard-text" className="mt-1.5 text-sm text-white/60">
              Your changes haven’t been downloaded or saved.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" autoFocus onClick={() => setConfirming(false)} className="h-10 cursor-pointer rounded-full bg-white/10 px-4 text-sm font-medium hover:bg-white/15">
                Keep editing
              </button>
              <button type="button" onClick={onClose} className="h-10 cursor-pointer rounded-full bg-red-500 px-4 text-sm font-semibold text-white hover:bg-red-400">
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
