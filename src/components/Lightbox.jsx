import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar, ChevronLeft, ChevronRight, Download, ExternalLink, Heart, Info, Link, Play, QrCode, X, ZoomIn, ZoomOut } from 'lucide-react';
import ZoomableImage from './ZoomableImage.jsx';
import VideoPlayer from './VideoPlayer.jsx';
import ThumbnailStrip from './ThumbnailStrip.jsx';
import InfoPanel from './InfoPanel.jsx';
import HeartBurst from './HeartBurst.jsx';
import { lockScroll } from '../utils/scrollLock.js';
import { formatCount, formatDate, getDownloadUrl, getDriveViewUrl, getFullImageUrl, preloadImage } from '../utils/imageHelpers.js';
import { getPhotoShareUrl, sharePhotoLink } from '../utils/shareHelpers.js';
import { useT } from '../i18n/index.jsx';

const slideVariants = {
  enter: (direction) => ({ opacity: 0, x: direction * 60 }),
  center: { opacity: 1, x: 0 },
  exit: (direction) => ({ opacity: 0, x: direction * -60 }),
};

const SHARE_MESSAGES = {
  copied: 'Link copied to clipboard',
  shared: 'Link shared',
  failed: 'Couldn’t copy the link',
};

export default function Lightbox({ photos, index, onClose, onNavigate, onStartSlideshow, favoriteIds, onToggleFavorite, onToast, onShowQr, canSlideshow, onOpenPerson, editor, stageHidden = false }) {
  const t = useT();
  const [direction, setDirection] = useState(0);
  const [burstKey, setBurstKey] = useState(0);
  const [infoOpen, setInfoOpen] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1280);
  const [zoomed, setZoomed] = useState(false);
  const zoomRef = useRef(null);
  const total = photos.length;
  const photo = photos[index];
  const isFavorite = photo ? favoriteIds.has(photo.id) : false;
  const isVideo = Boolean(photo?.isVideo);
  const photoId = photo?.id;

  // A new photo starts unzoomed.
  useEffect(() => {
    setZoomed(false);
  }, [photoId]);

  const go = useCallback(
    (delta) => {
      if (total < 2) return;
      setDirection(delta);
      onNavigate((index + delta + total) % total);
    },
    [index, total, onNavigate],
  );

  const jumpTo = useCallback(
    (target) => {
      if (target === index) return;
      setDirection(target > index ? 1 : -1);
      onNavigate(target);
    },
    [index, onNavigate],
  );

  // The parent animates the photo back into its card unless it is zoomed in.
  const handleClose = useCallback(() => onClose({ zoomed: Boolean(zoomRef.current?.isZoomed?.()) }), [onClose]);

  const toggleFavorite = useCallback(() => {
    if (!photo) return;
    if (!isFavorite) setBurstKey(Date.now());
    onToast(isFavorite ? t('Removed from favorites') : t('Added to favorites'));
    onToggleFavorite(photo.id);
  }, [photo, isFavorite, onToggleFavorite, onToast, t]);

  const share = useCallback(async () => {
    if (!photo) return;
    const result = await sharePhotoLink(photo);
    if (SHARE_MESSAGES[result]) onToast(t(SHARE_MESSAGES[result]));
  }, [photo, onToast, t]);

  useEffect(() => {
    const handleKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if (typing) {
        if (event.key === 'Escape') target.blur();
        return;
      }
      switch (event.key) {
        case 'ArrowRight':
          go(1);
          break;
        case 'ArrowLeft':
          go(-1);
          break;
        case 'Escape':
          if (zoomRef.current?.isZoomed()) zoomRef.current.reset();
          else handleClose();
          break;
        case '+':
        case '=':
          zoomRef.current?.zoomIn();
          break;
        case '-':
          zoomRef.current?.zoomOut();
          break;
        case '0':
          zoomRef.current?.reset();
          break;
        case 'i':
          setInfoOpen((open) => !open);
          break;
        case 'f':
          toggleFavorite();
          break;
        default:
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [go, handleClose, toggleFavorite]);

  useEffect(() => lockScroll(), []);

  // Preload neighbours so next/previous feel instant.
  useEffect(() => {
    if (total < 2) return;
    [photos[(index + 1) % total], photos[(index - 1 + total) % total]].forEach((neighbour) => {
      if (!neighbour.isVideo) preloadImage(getFullImageUrl(neighbour));
    });
  }, [index, photos, total]);

  if (!photo) return null;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={t('Photo viewer: {name}', { name: photo.name })}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-50 flex flex-col bg-stone-950/[0.97] text-white backdrop-blur-sm"
    >
      <header className="flex items-center justify-between gap-3 px-3 py-3 sm:px-5">
        <div className="min-w-0 pl-1 sm:pl-2">
          <p className="truncate text-sm font-medium sm:text-base" title={photo.name}>
            {photo.name}
          </p>
          <p className="mt-0.5 flex items-center gap-3 text-xs text-white/55">
            {photo.hidden && <span className="rounded-full bg-amber-300/15 px-2 py-0.5 font-medium text-amber-200">{t('Hidden')}</span>}
            <span>
              {formatCount(index + 1)} / {formatCount(total)}
            </span>
            {photo.displayDate && (
              <span className="hidden items-center gap-1 sm:flex">
                <Calendar className="h-3 w-3" />
                {formatDate(photo.displayDate)}
              </span>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <button
            type="button"
            onClick={toggleFavorite}
            className={`icon-btn-dark relative ${isFavorite ? 'text-rose-400 hover:text-rose-300' : ''}`}
            aria-label={isFavorite ? t('Remove from favorites') : t('Add to favorites')}
            aria-pressed={isFavorite}
            title={isFavorite ? t('Remove from favorites (F)') : t('Add to favorites (F)')}
          >
            <motion.span key={String(isFavorite)} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 15 }}>
              <Heart className="h-4.5 w-4.5" fill={isFavorite ? 'currentColor' : 'none'} />
            </motion.span>
            <HeartBurst burstKey={burstKey} radius={20} />
          </button>
          <button type="button" onClick={share} className="icon-btn-dark" aria-label={t('Copy link to this photo')} title={t('Copy link')}>
            <Link className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={() => onShowQr({ url: getPhotoShareUrl(photo), title: photo.title, subtitle: t('Opens this photo') })}
            className="icon-btn-dark hidden sm:inline-flex"
            aria-label={t('Show QR code for this photo')}
            title={t('QR code')}
          >
            <QrCode className="h-4.5 w-4.5" />
          </button>
          {!isVideo && <span className="mx-1 hidden h-5 w-px bg-white/15 md:block" />}
          {!isVideo && (
          <button type="button" onClick={() => zoomRef.current?.zoomOut()} disabled={!zoomed} className="icon-btn-dark hidden disabled:opacity-35 md:inline-flex" aria-label={t('Zoom out')} title={t('Zoom out (−)')}>
            <ZoomOut className="h-4.5 w-4.5" />
          </button>
          )}
          {!isVideo && (
          <button type="button" onClick={() => zoomRef.current?.zoomIn()} className="icon-btn-dark hidden md:inline-flex" aria-label={t('Zoom in')} title={t('Zoom in (+)')}>
            <ZoomIn className="h-4.5 w-4.5" />
          </button>
          )}
          <span className="mx-1 hidden h-5 w-px bg-white/15 md:block" />
          <button
            type="button"
            onClick={() => setInfoOpen((open) => !open)}
            className={`icon-btn-dark ${infoOpen ? 'bg-white/15 text-white' : ''}`}
            aria-label={t('Photo details')}
            aria-pressed={infoOpen}
            title={t('Details (I)')}
          >
            <Info className="h-4.5 w-4.5" />
          </button>
          {canSlideshow && (
            <button type="button" onClick={() => onStartSlideshow(photo.id)} className="icon-btn-dark hidden sm:inline-flex" aria-label={t('Start slideshow')} title={t('Slideshow')}>
              <Play className="h-4.5 w-4.5" />
            </button>
          )}
          <a href={getDownloadUrl(photo)} target="_blank" rel="noopener noreferrer" className="icon-btn-dark" aria-label={t('Download image')} title={t('Download')}>
            <Download className="h-4.5 w-4.5" />
          </a>
          <a
            href={getDriveViewUrl(photo)}
            target="_blank"
            rel="noopener noreferrer"
            className="icon-btn-dark hidden sm:inline-flex"
            aria-label={t('Open in Google Drive')}
            title={t('Open in Google Drive')}
          >
            <ExternalLink className="h-4.5 w-4.5" />
          </a>
          <button type="button" onClick={handleClose} className="icon-btn-dark ml-1 bg-white/10" aria-label={t('Close viewer')} title={t('Close (Esc)')}>
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1 overflow-hidden px-2 pb-2 sm:px-20">
          <AnimatePresence initial={false} custom={direction} mode="popLayout">
            <motion.div
              key={photo.id}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="h-full w-full"
            >
              {/* Hidden while the opening animation flies the photo into place. */}
              <div className="h-full w-full transition-opacity duration-200" style={{ opacity: stageHidden ? 0 : 1 }}>
                {isVideo ? (
                  <VideoPlayer photo={photo} />
                ) : (
                  <ZoomableImage ref={zoomRef} photo={photo} onSwipe={go} onBackdropTap={handleClose} onZoomChange={setZoomed} />
                )}
              </div>
            </motion.div>
          </AnimatePresence>

          {total > 1 && !zoomed && (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                className="absolute left-3 top-1/2 hidden h-12 w-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20 sm:flex"
                aria-label={t('Previous photo')}
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                className="absolute right-3 top-1/2 hidden h-12 w-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20 sm:flex"
                aria-label={t('Next photo')}
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}

          <AnimatePresence>
            {photo.caption && !zoomed && !stageHidden && (
              <motion.p
                key={photo.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35, delay: 0.1 }}
                className="pointer-events-none absolute inset-x-0 bottom-5 mx-auto line-clamp-2 w-fit max-w-[min(88%,42rem)] rounded-2xl bg-black/55 px-4 py-2 text-center text-sm leading-relaxed text-white/90 backdrop-blur-md"
              >
                {photo.caption}
              </motion.p>
            )}
          </AnimatePresence>

          {zoomed && (
            <button
              type="button"
              onClick={() => zoomRef.current?.reset()}
              className="absolute bottom-4 left-1/2 -translate-x-1/2 cursor-pointer rounded-full bg-black/60 px-4 py-2 text-xs font-medium text-white backdrop-blur transition-colors hover:bg-black/80"
            >
              {t('Reset zoom')}
            </button>
          )}
        </div>

        <AnimatePresence>{infoOpen && <InfoPanel key="info" photo={photo} onClose={() => setInfoOpen(false)} onOpenPerson={onOpenPerson} editor={editor} />}</AnimatePresence>
      </div>

      <ThumbnailStrip photos={photos} index={index} onSelect={jumpTo} />
    </motion.div>
  );
}
