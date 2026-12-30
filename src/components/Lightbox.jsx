import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar, ChevronLeft, ChevronRight, Download, ExternalLink, ImageOff, LoaderCircle, Play, X } from 'lucide-react';
import {
  formatCount,
  formatDate,
  getDownloadUrl,
  getDriveViewUrl,
  getFullImageSources,
  getFullImageUrl,
  getThumbnailUrl,
  preloadImage,
} from '../utils/imageHelpers.js';

const SWIPE_OFFSET = 80;
const SWIPE_VELOCITY = 500;

const slideVariants = {
  enter: (direction) => ({ opacity: 0, x: direction * 60 }),
  center: { opacity: 1, x: 0 },
  exit: (direction) => ({ opacity: 0, x: direction * -60 }),
};

function ViewerImage({ photo }) {
  const sources = useMemo(() => getFullImageSources(photo), [photo]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const failed = sourceIndex >= sources.length;

  return (
    <div className="relative h-full w-full">
      {/* Already-cached gallery thumbnail shown blurred while the high-resolution file loads. */}
      {!loaded && !failed && (
        <img
          src={getThumbnailUrl(photo, 640)}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full scale-[1.01] object-contain opacity-70 blur-lg"
        />
      )}
      {!loaded && !failed && (
        <div className="absolute inset-0 flex items-center justify-center">
          <LoaderCircle className="h-8 w-8 animate-spin text-white/70" />
        </div>
      )}
      {failed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-white/70">
          <ImageOff className="h-10 w-10" strokeWidth={1.5} />
          <p className="text-sm">This image is unavailable.</p>
          <a href={getDriveViewUrl(photo)} target="_blank" rel="noopener noreferrer" className="text-sm text-white underline underline-offset-4">
            Try opening it in Google Drive
          </a>
        </div>
      ) : (
        <img
          key={sources[sourceIndex]}
          src={sources[sourceIndex]}
          alt={photo.title}
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setSourceIndex((value) => value + 1)}
          className={`relative h-full w-full select-none object-contain transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
}

export default function Lightbox({ photos, index, onClose, onNavigate, onStartSlideshow }) {
  const [direction, setDirection] = useState(0);
  const total = photos.length;
  const photo = photos[index];

  const go = useCallback(
    (delta) => {
      if (total < 2) return;
      setDirection(delta);
      onNavigate((index + delta + total) % total);
    },
    [index, total, onNavigate],
  );

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [go, onClose]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Preload neighbours so next/previous feel instant.
  useEffect(() => {
    if (total < 2) return;
    preloadImage(getFullImageUrl(photos[(index + 1) % total]));
    preloadImage(getFullImageUrl(photos[(index - 1 + total) % total]));
  }, [index, photos, total]);

  if (!photo) return null;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo viewer: ${photo.name}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-50 flex flex-col bg-stone-950/[0.97] text-white backdrop-blur-sm"
    >
      <header className="flex items-center justify-between gap-4 px-3 py-3 sm:px-5">
        <div className="min-w-0 pl-2">
          <p className="truncate text-sm font-medium sm:text-base" title={photo.name}>
            {photo.name}
          </p>
          <p className="mt-0.5 flex items-center gap-3 text-xs text-white/55">
            <span>
              {formatCount(index + 1)} / {formatCount(total)}
            </span>
            {photo.displayDate && (
              <span className="flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {formatDate(photo.displayDate)}
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {total > 1 && (
            <button type="button" onClick={() => onStartSlideshow(index)} className="icon-btn-dark" aria-label="Start slideshow" title="Slideshow">
              <Play className="h-4.5 w-4.5" />
            </button>
          )}
          <a href={getDownloadUrl(photo)} target="_blank" rel="noopener noreferrer" className="icon-btn-dark" aria-label="Download image" title="Download">
            <Download className="h-4.5 w-4.5" />
          </a>
          <a href={getDriveViewUrl(photo)} target="_blank" rel="noopener noreferrer" className="icon-btn-dark" aria-label="Open in Google Drive" title="Open in Google Drive">
            <ExternalLink className="h-4.5 w-4.5" />
          </a>
          <button type="button" onClick={onClose} className="icon-btn-dark ml-1 bg-white/10" aria-label="Close viewer" title="Close (Esc)">
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2 pb-4 sm:px-20 sm:pb-8"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <motion.div
            key={photo.id}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            drag={total > 1 ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.6}
            onDragEnd={(_, { offset, velocity }) => {
              if (offset.x < -SWIPE_OFFSET || velocity.x < -SWIPE_VELOCITY) go(1);
              else if (offset.x > SWIPE_OFFSET || velocity.x > SWIPE_VELOCITY) go(-1);
            }}
            className="h-full w-full touch-pan-y"
          >
            <ViewerImage photo={photo} />
          </motion.div>
        </AnimatePresence>

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              className="absolute left-3 top-1/2 hidden h-12 w-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20 sm:flex"
              aria-label="Previous photo"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              className="absolute right-3 top-1/2 hidden h-12 w-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20 sm:flex"
              aria-label="Next photo"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </div>

      {total > 1 && <p className="pb-4 text-center text-xs text-white/40 sm:hidden">Swipe to browse</p>}
    </motion.div>
  );
}
