import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clapperboard, MapPin, Pause, Play, RotateCcw, X } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { buildYearReview } from '../utils/yearReview.js';
import { formatCount, getThumbnailSources } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';

const SLIDE_MS = 6500;
const EASE = [0.22, 1, 0.36, 1];

const rise = (delay = 0) => ({
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, ease: EASE, delay },
});

function Photo({ photo, size = 640, className = '' }) {
  if (!photo) return <div className={`bg-white/10 ${className}`} />;
  return (
    <div className={`overflow-hidden ${className}`}>
      <FallbackImage sources={getThumbnailSources(photo, size)} rotate={photo.rotate} alt={photo.title} loading="eager" className="h-full w-full object-cover" />
    </div>
  );
}

/** Full-bleed photo behind a slide, slowly zooming. */
function Backdrop({ photo, dim = 0.55, blur = false }) {
  return (
    <div className="absolute inset-0">
      {photo && (
        <motion.div className="absolute inset-0" initial={{ scale: 1.12 }} animate={{ scale: 1 }} transition={{ duration: SLIDE_MS / 1000 + 1, ease: 'linear' }}>
          <Photo photo={photo} size={1000} className={`h-full w-full ${blur ? 'scale-110 blur-2xl' : ''}`} />
        </motion.div>
      )}
      <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, rgba(12,10,9,${dim * 0.6}) 0%, rgba(12,10,9,${dim}) 55%, rgba(12,10,9,${Math.min(1, dim + 0.3)}) 100%)` }} />
    </div>
  );
}

function Heading({ kicker, children, delay = 0.1 }) {
  return (
    <motion.div {...rise(delay)}>
      {kicker && <p className="text-xs font-semibold uppercase tracking-[0.24em] text-white/60">{kicker}</p>}
      <h2 className="mt-2 font-display text-4xl font-semibold leading-[1.05] sm:text-5xl">{children}</h2>
    </motion.div>
  );
}

function buildSlides(review, onMakeVideo, onReplay, onClose) {
  const slides = [];
  const { year } = review;

  slides.push({
    key: 'intro',
    render: () => (
      <>
        <Backdrop photo={review.hero} dim={0.45} />
        <div className="relative flex h-full flex-col justify-end p-7 pb-14">
          <motion.p {...rise(0.2)} className="text-sm font-semibold uppercase tracking-[0.3em] text-white/75">
            Your year in memories
          </motion.p>
          <motion.p initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1, ease: EASE, delay: 0.35 }} className="font-display text-[7.5rem] font-semibold leading-none tracking-tight sm:text-[9rem]">
            {year}
          </motion.p>
          <motion.p {...rise(0.8)} className="mt-3 text-white/80">
            {formatCount(review.imageCount)} photos{review.videoCount ? ` · ${formatCount(review.videoCount)} videos` : ''} · {formatCount(review.dayCount)} days remembered
          </motion.p>
        </div>
      </>
    ),
  });

  const numbers = [
    { value: review.imageCount, label: review.imageCount === 1 ? 'photo' : 'photos' },
    review.videoCount && { value: review.videoCount, label: review.videoCount === 1 ? 'video' : 'videos' },
    { value: review.dayCount, label: review.dayCount === 1 ? 'day with photos' : 'days with photos' },
    review.albumCount && { value: review.albumCount, label: review.albumCount === 1 ? 'event' : 'events' },
    review.topPeople.length && { value: review.topPeople.length, label: review.topPeople.length === 1 ? 'person tagged' : 'people tagged' },
  ].filter(Boolean);
  slides.push({
    key: 'numbers',
    render: () => (
      <>
        <Backdrop photo={review.best[1] || review.hero} dim={0.78} blur />
        <div className="relative flex h-full flex-col justify-center p-7">
          <Heading kicker="By the numbers">{year} in a glance</Heading>
          <div className="mt-8 space-y-5">
            {numbers.map((item, i) => (
              <motion.div key={item.label} {...rise(0.35 + i * 0.18)} className="flex items-baseline gap-4">
                <span className="min-w-[5.5rem] font-display text-6xl font-semibold tabular-nums">{formatCount(item.value)}</span>
                <span className="text-lg text-white/75">{item.label}</span>
              </motion.div>
            ))}
          </div>
        </div>
      </>
    ),
  });

  const peak = Math.max(1, review.busiest.count);
  slides.push({
    key: 'months',
    render: () => (
      <>
        <div className="absolute inset-0 bg-gradient-to-b from-[#2a1d14] via-[#1c1613] to-[#0c0a09]" />
        <div className="relative flex h-full flex-col p-7 pt-16">
          <Heading kicker="Busiest month">{review.busiest.name} was the big one</Heading>
          <motion.p {...rise(0.3)} className="mt-3 text-white/70">
            {formatCount(review.busiest.count)} photos and videos in {review.busiest.name}.
          </motion.p>
          <motion.div {...rise(0.45)} className="mt-6">
            <Photo photo={review.busiest.cover} className="aspect-[4/3] w-full rounded-2xl shadow-2xl" />
          </motion.div>
          <div className="mt-auto flex h-36 items-end gap-1.5" aria-label="Photos per month">
            {review.months.map((month, i) => (
              <div key={month.month} className="flex flex-1 flex-col items-center gap-1.5">
                <motion.div
                  className={`w-full rounded-t-md ${month === review.busiest ? 'bg-amber-300' : 'bg-white/30'}`}
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(month.count ? 6 : 2, (month.count / peak) * 100)}%` }}
                  transition={{ duration: 0.8, ease: EASE, delay: 0.6 + i * 0.05 }}
                  title={`${month.name}: ${month.count}`}
                  style={{ maxHeight: '7.5rem' }}
                />
                <span className={`text-[10px] font-semibold ${month === review.busiest ? 'text-amber-200' : 'text-white/50'}`}>{month.letter}</span>
              </div>
            ))}
          </div>
        </div>
      </>
    ),
  });

  if (review.topAlbums.length) {
    slides.push({
      key: 'events',
      render: () => (
        <>
          <Backdrop photo={review.topAlbums[0].cover} dim={0.8} blur />
          <div className="relative flex h-full flex-col justify-center p-7">
            <Heading kicker="The big moments">{review.topAlbums.length === 1 ? 'One to remember' : 'Events you captured'}</Heading>
            <div className="mt-7 space-y-3">
              {review.topAlbums.map((album, i) => (
                <motion.div key={album.id} {...rise(0.35 + i * 0.15)} className="flex items-center gap-4 rounded-2xl bg-white/10 p-2.5 pr-4 backdrop-blur">
                  <Photo photo={album.cover} size={240} className="h-16 w-16 shrink-0 rounded-xl" />
                  <div className="min-w-0">
                    <p className="truncate text-lg font-semibold">{album.name}</p>
                    <p className="text-sm text-white/65">{formatCount(album.count)} photos</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </>
      ),
    });
  }

  if (review.topPeople.length) {
    slides.push({
      key: 'people',
      render: () => (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-[#1b2230] via-[#14161d] to-[#0c0a09]" />
          <div className="relative flex h-full flex-col justify-center p-7">
            <Heading kicker="Who was there">The faces of {year}</Heading>
            <div className="mt-8 grid grid-cols-3 gap-x-3 gap-y-6">
              {review.topPeople.map((person, i) => (
                <motion.div key={person.key} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease: EASE, delay: 0.35 + i * 0.12 }} className="flex flex-col items-center text-center">
                  <Photo photo={person.cover} size={240} className={`rounded-full ring-2 ring-white/70 ${i === 0 ? 'h-24 w-24' : 'h-20 w-20'}`} />
                  <p className="mt-2 max-w-full truncate text-sm font-semibold">{person.name}</p>
                  <p className="text-xs text-white/60">{formatCount(person.count)} photos</p>
                </motion.div>
              ))}
            </div>
          </div>
        </>
      ),
    });
  }

  if (review.placeCount) {
    slides.push({
      key: 'places',
      render: () => (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-[#12261f] via-[#111915] to-[#0c0a09]" />
          <div className="relative flex h-full flex-col justify-center p-7">
            <Heading kicker="On the map">
              {review.placeCount === 1 ? 'One place, many memories' : `${formatCount(review.placeCount)} places`}
            </Heading>
            <motion.p {...rise(0.3)} className="mt-3 flex items-center gap-2 text-white/70">
              <MapPin className="h-4 w-4" />
              Photos with a location, grouped by area.
            </motion.p>
            <div className="mt-7 grid grid-cols-3 gap-2">
              {review.topPlaces.map((place, i) => (
                <motion.div key={place.key} initial={{ opacity: 0, rotate: i % 2 ? 4 : -4, y: 20 }} animate={{ opacity: 1, rotate: i % 2 ? 2 : -2, y: 0 }} transition={{ duration: 0.6, ease: EASE, delay: 0.4 + i * 0.1 }} className="relative">
                  <Photo photo={place.cover} size={320} className="aspect-square rounded-xl" />
                  <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold">{formatCount(place.count)}</span>
                </motion.div>
              ))}
            </div>
          </div>
        </>
      ),
    });
  }

  if (review.best.length >= 3) {
    slides.push({
      key: 'best',
      render: () => (
        <>
          <div className="absolute inset-0 bg-[#0c0a09]" />
          <div className="relative flex h-full flex-col p-7 pt-16">
            <Heading kicker="Best moments">The ones worth keeping</Heading>
            <div className="mt-6 grid min-h-0 flex-1 grid-cols-2 grid-rows-3 gap-2 pb-6">
              {review.best.slice(0, 6).map((photo, i) => (
                <motion.div key={photo.id} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, ease: EASE, delay: 0.3 + i * 0.12 }} className="min-h-0">
                  <Photo photo={photo} size={480} className="h-full min-h-0 w-full rounded-xl" />
                </motion.div>
              ))}
            </div>
          </div>
        </>
      ),
    });
  }

  slides.push({
    key: 'finale',
    final: true,
    render: () => (
      <>
        <Backdrop photo={review.last || review.hero} dim={0.6} />
        <div className="relative flex h-full flex-col justify-end p-7 pb-12">
          <Heading kicker="That was" delay={0.15}>
            <span className="text-7xl">{year}</span>
          </Heading>
          <motion.p {...rise(0.4)} className="mt-3 text-white/80">
            Turn it into a highlight video, cut to music.
          </motion.p>
          <motion.div {...rise(0.6)} className="mt-6 space-y-2.5" onPointerDown={(event) => event.stopPropagation()}>
            {review.imageCount >= 2 && (
              <button type="button" onClick={onMakeVideo} className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.02]">
                <Clapperboard className="h-4 w-4" />
                Make the {year} highlight video
              </button>
            )}
            <div className="flex gap-2.5">
              <button type="button" onClick={onReplay} className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-white/15 text-sm font-medium backdrop-blur hover:bg-white/25">
                <RotateCcw className="h-4 w-4" />
                Replay
              </button>
              <button type="button" onClick={onClose} className="flex h-11 flex-1 cursor-pointer items-center justify-center rounded-full bg-white/15 text-sm font-medium backdrop-blur hover:bg-white/25">
                Close
              </button>
            </div>
          </motion.div>
        </div>
      </>
    ),
  });
  return slides;
}

/** A story, one slide at a time: tap the right side for next, the left for back, hold to pause. */
export default function YearInReview({ photos, year, favoriteIds, onClose, onMakeVideo }) {
  const review = useMemo(() => buildYearReview(photos, year, favoriteIds), [photos, year, favoriteIds]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const holdRef = useRef({ timer: 0, held: false });
  const progressRef = useRef(0);

  const makeVideo = useCallback(() => onMakeVideo(review.photos, `${year} in review`), [onMakeVideo, review.photos, year]);
  const slides = useMemo(() => buildSlides(review, makeVideo, () => setIndex(0), onClose), [review, makeVideo, onClose]);
  const slide = slides[index];

  const go = useCallback(
    (delta) => {
      setIndex((current) => {
        const next = current + delta;
        if (next >= slides.length) return current;
        return Math.max(0, next);
      });
    },
    [slides.length],
  );

  useEffect(() => lockScroll(), []);
  useEffect(() => {
    progressRef.current = 0;
    setProgress(0);
  }, [index]);

  // Advance automatically, except on the last slide.
  useEffect(() => {
    if (paused || slide.final) return undefined;
    let frame = 0;
    let last = performance.now();
    const tick = (now) => {
      progressRef.current += (now - last) / SLIDE_MS;
      last = now;
      if (progressRef.current >= 1) {
        go(1);
        return;
      }
      setProgress(progressRef.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paused, slide, go]);

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      } else if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === ' ') {
        event.preventDefault();
        setPaused((value) => !value);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [go, onClose]);

  const onPointerDown = () => {
    holdRef.current.held = false;
    holdRef.current.timer = setTimeout(() => {
      holdRef.current.held = true;
      setPaused(true);
    }, 280);
  };
  const onPointerUp = (event) => {
    clearTimeout(holdRef.current.timer);
    if (holdRef.current.held) {
      setPaused(false);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    go(event.clientX - rect.left < rect.width * 0.3 ? -1 : 1);
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`${year} in review`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/95 backdrop-blur"
    >
      <div className="relative h-full w-full overflow-hidden bg-stone-950 text-white sm:h-[min(92vh,52rem)] sm:w-auto sm:rounded-3xl sm:shadow-2xl" style={{ aspectRatio: '9 / 16', maxWidth: '100vw' }}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={slide.key}
            className="absolute inset-0 select-none"
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.5, ease: EASE }}
            onPointerDown={slide.final ? undefined : onPointerDown}
            onPointerUp={slide.final ? undefined : onPointerUp}
            onPointerCancel={() => clearTimeout(holdRef.current.timer)}
          >
            {slide.render()}
          </motion.div>
        </AnimatePresence>

        {/* Progress bars and controls */}
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/50 to-transparent p-3 pb-8">
          <div className="flex gap-1">
            {slides.map((item, i) => (
              <span key={item.key} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
                <span className="block h-full rounded-full bg-white" style={{ width: `${i < index ? 100 : i === index ? (slide.final ? 100 : progress * 100) : 0}%` }} />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between">
            <p className="text-sm font-semibold">{year} in review</p>
            <div className="pointer-events-auto flex items-center gap-1">
              {!slide.final && (
                <button type="button" onClick={() => setPaused((value) => !value)} className="icon-btn-dark h-9 w-9" aria-label={paused ? 'Play' : 'Pause'}>
                  {paused ? <Play className="h-4 w-4" fill="currentColor" /> : <Pause className="h-4 w-4" fill="currentColor" />}
                </button>
              )}
              <button type="button" onClick={onClose} className="icon-btn-dark h-9 w-9" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
