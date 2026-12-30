import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, LoaderCircle, Maximize, Minimize, Pause, Play, X } from 'lucide-react';
import { formatCount, formatDate, getFullImageSources, getFullImageUrl, preloadImage } from '../utils/imageHelpers.js';

const SLIDE_DURATION = 5000;
const CONTROLS_IDLE_MS = 2800;

function SlideImage({ photo, onReady, onUnavailable }) {
  const sources = useMemo(() => getFullImageSources(photo), [photo]);
  const [sourceIndex, setSourceIndex] = useState(0);

  return (
    <motion.img
      key={sources[sourceIndex]}
      src={sources[sourceIndex]}
      alt={photo.title}
      referrerPolicy="no-referrer"
      draggable={false}
      onLoad={onReady}
      onError={() => {
        if (sourceIndex + 1 >= sources.length) onUnavailable();
        else setSourceIndex(sourceIndex + 1);
      }}
      initial={{ scale: 1 }}
      animate={{ scale: 1.05 }}
      transition={{ duration: (SLIDE_DURATION + 1500) / 1000, ease: 'linear' }}
      className="h-full w-full select-none object-contain"
    />
  );
}

export default function Slideshow({ photos, startIndex = 0, onClose }) {
  const containerRef = useRef(null);
  const idleTimerRef = useRef(0);
  const [index, setIndex] = useState(() => Math.min(Math.max(startIndex, 0), Math.max(photos.length - 1, 0)));
  const [readyIndex, setReadyIndex] = useState(-1);
  const [playing, setPlaying] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const total = photos.length;
  const photo = photos[index];
  const isReady = readyIndex === index;

  const next = useCallback(() => setIndex((value) => (value + 1) % total), [total]);
  const prev = useCallback(() => setIndex((value) => (value - 1 + total) % total), [total]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else containerRef.current?.requestFullscreen?.().catch(() => {});
  }, []);

  // Advance only after the current slide has actually loaded.
  useEffect(() => {
    if (!playing || !isReady || total < 2) return undefined;
    const timer = setTimeout(next, SLIDE_DURATION);
    return () => clearTimeout(timer);
  }, [playing, isReady, next, total]);

  useEffect(() => {
    if (total > 1) preloadImage(getFullImageUrl(photos[(index + 1) % total]));
  }, [index, photos, total]);

  // Try to enter fullscreen on open; always leave it on close.
  useEffect(() => {
    const node = containerRef.current;
    node?.requestFullscreen?.().catch(() => {});
    const handleChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleChange);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => setControlsVisible(false), CONTROLS_IDLE_MS);
  }, []);

  useEffect(() => {
    revealControls();
    return () => clearTimeout(idleTimerRef.current);
  }, [revealControls]);

  useEffect(() => {
    const handleKey = (event) => {
      revealControls();
      if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') prev();
      else if (event.key === ' ' || event.key === 'k') {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (event.key === 'f') toggleFullscreen();
      else if (event.key === 'Escape' && !document.fullscreenElement) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [next, prev, onClose, toggleFullscreen, revealControls]);

  if (!photo) return null;

  const controlsClass = `transition-opacity duration-500 ${controlsVisible || !playing ? 'opacity-100' : 'pointer-events-none opacity-0'}`;

  return (
    <motion.div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Photo slideshow"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      className={`fixed inset-0 z-[60] overflow-hidden bg-black text-white ${controlsVisible ? '' : 'cursor-none'}`}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={photo.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.1, ease: 'easeInOut' }}
          className="absolute inset-0 flex items-center justify-center"
        >
          <SlideImage photo={photo} onReady={() => setReadyIndex(index)} onUnavailable={() => (total > 1 ? next() : setReadyIndex(index))} />
        </motion.div>
      </AnimatePresence>

      {!isReady && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <LoaderCircle className="h-8 w-8 animate-spin text-white/60" />
        </div>
      )}

      {/* Progress */}
      <div className="absolute inset-x-0 top-0 h-0.5 bg-white/10">
        {playing && isReady && total > 1 && (
          <motion.div key={index} className="h-full bg-white/80" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: SLIDE_DURATION / 1000, ease: 'linear' }} />
        )}
      </div>

      <div className={`absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-4 pb-10 pt-4 sm:px-6 ${controlsClass}`}>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{photo.title}</p>
          <p className="mt-0.5 text-xs text-white/60">
            {formatCount(index + 1)} / {formatCount(total)}
            {photo.displayDate ? ` · ${formatDate(photo.displayDate)}` : ''}
          </p>
        </div>
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label="Exit slideshow" title="Exit (Esc)">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className={`absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black/60 to-transparent pb-6 pt-16 ${controlsClass}`}>
        <div className="flex items-center gap-1 rounded-full bg-white/10 p-1.5 backdrop-blur-md">
          <button type="button" onClick={prev} className="icon-btn-dark" aria-label="Previous photo">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setPlaying((value) => !value)}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-ink transition-transform hover:scale-105"
            aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
          >
            {playing ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="ml-0.5 h-5 w-5" fill="currentColor" />}
          </button>
          <button type="button" onClick={next} className="icon-btn-dark" aria-label="Next photo">
            <ChevronRight className="h-5 w-5" />
          </button>
          <span className="mx-1 h-6 w-px bg-white/20" />
          <button type="button" onClick={toggleFullscreen} className="icon-btn-dark" aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>
            {isFullscreen ? <Minimize className="h-4.5 w-4.5" /> : <Maximize className="h-4.5 w-4.5" />}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
