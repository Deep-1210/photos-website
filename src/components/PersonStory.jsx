import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Cake, ChevronLeft, ChevronRight, Clapperboard, Images, Maximize2, Pause, Play, RotateCcw, X } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { buildPersonStory, formatBirthday } from '../utils/personStory.js';
import { formatCount, formatDate, getThumbnailSources, getThumbnailUrl, preloadImage } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';

const SLIDE_MS = 5000;
const EASE = [0.22, 1, 0.36, 1];
const FULL_SIZE = 1200;

const rise = (delay = 0) => ({
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, ease: EASE, delay },
});

/** Spread on buttons inside a slide, so pressing them isn't also a tap to the next slide. */
const noTap = {
  onPointerDown: (event) => event.stopPropagation(),
  onPointerUp: (event) => event.stopPropagation(),
};

/** Slow pans for the Ken Burns effect; each photo slide takes the next one. */
const PANS = [
  { initial: { scale: 1.16, x: '-2%', y: '1%' }, animate: { scale: 1.02, x: '1.5%', y: '-1%' } },
  { initial: { scale: 1.02, x: '1.5%', y: '-1.5%' }, animate: { scale: 1.16, x: '-1%', y: '1%' } },
  { initial: { scale: 1.14, x: '2%', y: '-1%' }, animate: { scale: 1.03, x: '-1.5%', y: '1.5%' } },
  { initial: { scale: 1.04, x: '-1%', y: '2%' }, animate: { scale: 1.15, x: '1.5%', y: '-1%' } },
];

const plural = (count, one, many) => `${formatCount(count)} ${count === 1 ? one : many}`;

function Photo({ photo, size = 640, className = '' }) {
  if (!photo) return <div className={`bg-white/10 ${className}`} />;
  return (
    <div className={`overflow-hidden ${className}`}>
      <FallbackImage sources={getThumbnailSources(photo, size)} rotate={photo.rotate} alt={photo.caption || photo.title || ''} loading="eager" className="h-full w-full object-cover" />
    </div>
  );
}

/** A photo slowly drifting and zooming (still when the visitor prefers less motion). */
function KenBurns({ photo, pan = 0, still, className = '', size = FULL_SIZE }) {
  const motionProps = still ? {} : { ...PANS[pan % PANS.length], transition: { duration: SLIDE_MS / 1000 + 1.5, ease: 'linear' } };
  return (
    <motion.div className={`absolute inset-0 ${className}`} {...motionProps}>
      <Photo photo={photo} size={size} className="h-full w-full" />
    </motion.div>
  );
}

/** Full-bleed photo behind a slide. */
function Backdrop({ photo, dim = 0.55, blur = false, still }) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      {photo && (
        <motion.div className="absolute inset-0" initial={still ? false : { scale: 1.12 }} animate={{ scale: 1 }} transition={{ duration: SLIDE_MS / 1000 + 1, ease: 'linear' }}>
          <Photo photo={photo} size={blur ? 480 : FULL_SIZE} className={`h-full w-full ${blur ? 'scale-110 blur-2xl' : ''}`} />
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
      <h2 className="mt-2 font-display text-4xl font-semibold leading-[1.05] [overflow-wrap:anywhere] sm:text-5xl">{children}</h2>
    </motion.div>
  );
}

function OpenButton({ photo, onOpen }) {
  if (!onOpen || !photo) return null;
  return (
    <button
      type="button"
      {...noTap}
      onClick={() => onOpen(photo)}
      className="pointer-events-auto flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-sm font-medium backdrop-blur transition-colors hover:bg-white/25"
      aria-label={`Open ${photo.caption || photo.title || 'photo'}`}
    >
      <Maximize2 className="h-3.5 w-3.5" />
      Open
    </button>
  );
}

/**
 * One photo, Ken Burns style. Landscape photos sit in a frame over a blurred copy of themselves,
 * so they aren't cropped to a sliver; portrait ones fill the screen.
 * `title` (a year) turns the slide into a chapter opener that dissolves from a title card into the photo.
 */
function PhotoSlide({ photo, pan, still, kicker, title, subtitle, note, onOpen }) {
  const landscape = (photo.aspectRatio || 0) > 1.15;
  const meta = [photo.displayDate && formatDate(photo.displayDate), photo.albumName].filter(Boolean).join(' · ');
  return (
    <>
      <div className="absolute inset-0 overflow-hidden">
        {landscape ? (
          <>
            <Photo photo={photo} size={480} className="absolute inset-0 h-full w-full scale-110 blur-2xl" />
            <div className="absolute inset-0 bg-stone-950/45" />
            <motion.div
              className="absolute inset-x-4 top-[20%] overflow-hidden rounded-2xl shadow-2xl ring-1 ring-white/10"
              style={{ aspectRatio: String(photo.aspectRatio) }}
              initial={still ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, ease: EASE, delay: 0.1 }}
            >
              <KenBurns photo={photo} pan={pan} still={still} />
            </motion.div>
          </>
        ) : (
          <KenBurns photo={photo} pan={pan} still={still} />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent via-40% to-black/85" />
        {title && (
          // The title card: dark at first, then fading to reveal the photo.
          <motion.div
            className="absolute inset-0 bg-stone-950"
            initial={{ opacity: 0.92 }}
            animate={{ opacity: 0 }}
            transition={{ duration: still ? 0.6 : 1.3, ease: 'easeOut', delay: 0.9 }}
          />
        )}
      </div>
      <div className="relative flex h-full flex-col justify-end p-6 pb-10 sm:p-7 sm:pb-12">
        {kicker && (
          <motion.p {...rise(0.15)} className="text-xs font-semibold uppercase tracking-[0.24em] text-white/70">
            {kicker}
          </motion.p>
        )}
        {title && (
          <motion.p
            initial={{ opacity: 0, scale: still ? 1 : 0.86 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1, ease: EASE, delay: 0.2 }}
            className={`origin-bottom-left font-display font-semibold leading-none tracking-tight [overflow-wrap:anywhere] ${title.length > 4 ? 'text-6xl sm:text-7xl' : 'text-[5.5rem] sm:text-[7rem]'}`}
          >
            {title}
          </motion.p>
        )}
        {subtitle && (
          <motion.p {...rise(0.45)} className="mt-1 text-white/80">
            {subtitle}
          </motion.p>
        )}
        {photo.caption && (
          <motion.p {...rise(title ? 1.2 : 0.35)} className="mt-3 line-clamp-3 font-display text-2xl italic leading-snug text-white/95 [overflow-wrap:anywhere]">
            “{photo.caption}”
          </motion.p>
        )}
        <motion.div {...rise(title ? 1.35 : 0.5)} className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0 text-sm text-white/75">
            {meta && <p className="truncate">{meta}</p>}
            {note && <p className="truncate text-white/60">{note}</p>}
          </div>
          <OpenButton photo={photo} onOpen={onOpen} />
        </motion.div>
      </div>
    </>
  );
}

function firstName(name = '') {
  return name.trim().split(/\s+/)[0] || name;
}

function yearsBetween(a, b) {
  if (!a?.displayDate || !b?.displayDate) return 0;
  return b.displayDate.getFullYear() - a.displayDate.getFullYear();
}

function buildSlides(story, { name, birthdayLabel, still, onOpenPhoto, onMakeVideo, onReplay, onClose }) {
  const slides = [];
  let pan = 0;
  const range = story.firstYear == null ? '' : story.firstYear === story.lastYear ? String(story.firstYear) : `${story.firstYear} – ${story.lastYear}`;
  const showMosaic = story.mosaic.length >= 3;
  // Long names step down a size, so they wrap at spaces instead of mid-word.
  const longestWord = Math.max(...name.split(/[\s-]+/).map((word) => word.length));
  const nameSize = longestWord > 15 ? 'text-3xl sm:text-4xl' : name.length > 28 || longestWord > 12 ? 'text-4xl sm:text-5xl' : name.length > 16 || longestWord > 9 ? 'text-5xl sm:text-6xl' : 'text-6xl sm:text-7xl';

  slides.push({
    key: 'intro',
    preload: [story.hero],
    render: () => (
      <>
        {story.hero ? <Backdrop photo={story.hero} dim={showMosaic ? 0.8 : 0.5} blur={showMosaic} still={still} /> : <div className="absolute inset-0 bg-gradient-to-b from-[#2a1d14] via-[#1c1613] to-[#0c0a09]" />}
        <div className="relative flex h-full flex-col p-6 pb-10 pt-24 sm:p-7 sm:pb-12 sm:pt-24">
          {showMosaic && (
            <div className="grid grid-cols-3 gap-2" aria-hidden="true">
              {story.mosaic.slice(0, story.mosaic.length >= 6 ? 6 : 3).map((photo, i) => (
                <motion.div
                  key={photo.id}
                  initial={{ opacity: 0, y: 24, rotate: i % 2 ? 5 : -5 }}
                  animate={{ opacity: 1, y: 0, rotate: i % 2 ? 2 : -2 }}
                  transition={{ duration: 0.7, ease: EASE, delay: 0.15 + i * 0.1 }}
                  className={i === 0 ? 'col-span-2 row-span-2' : ''}
                >
                  <Photo photo={photo} size={i === 0 ? 640 : 320} className="aspect-square h-full w-full rounded-xl shadow-xl ring-1 ring-white/15" />
                </motion.div>
              ))}
            </div>
          )}
          <div className="mt-auto">
            <motion.p
              initial={{ opacity: 0, scale: still ? 1 : 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 1, ease: EASE, delay: 0.35 }}
              className={`origin-bottom-left font-display font-semibold leading-[0.95] tracking-tight [overflow-wrap:break-word] ${nameSize}`}
            >
              {name}
            </motion.p>
            <motion.p {...rise(0.6)} className="mt-2 text-sm font-semibold uppercase tracking-[0.3em] text-white/75">
              through the years
            </motion.p>
            <motion.p {...rise(0.85)} className="mt-4 text-white/80">
              {[range, story.imageCount || !story.videoCount ? plural(story.imageCount, 'photo', 'photos') : '', story.videoCount ? plural(story.videoCount, 'video', 'videos') : ''].filter(Boolean).join(' · ')}
            </motion.p>
            {birthdayLabel && (
              <motion.p {...rise(1)} className="mt-2 flex items-center gap-2 text-sm text-white/70">
                <Cake className="h-4 w-4" aria-hidden="true" />
                Birthday: {birthdayLabel}
              </motion.p>
            )}
          </div>
        </div>
      </>
    ),
  });

  if (story.first) {
    const photo = story.first;
    const p = pan++;
    slides.push({
      key: 'first',
      preload: [photo],
      render: () => (
        <PhotoSlide
          photo={photo}
          pan={p}
          still={still}
          kicker={story.imageCount === 1 ? 'The photo' : 'The first photo'}
          subtitle={photo.displayDate && story.imageCount > 1 ? `Where ${firstName(name)}'s story begins` : ''}
          onOpen={onOpenPhoto}
        />
      ),
    });
  }

  story.chapters.forEach((chapter, c) => {
    chapter.photos.forEach((photo, i) => {
      const p = pan++;
      const opener = i === 0;
      slides.push({
        key: `chapter-${chapter.key}-${photo.id}`,
        preload: [photo],
        render: () => (
          <PhotoSlide
            photo={photo}
            pan={p}
            still={still}
            kicker={opener ? `Chapter ${c + 1}` : chapter.label}
            title={opener ? chapter.label : ''}
            subtitle={opener ? plural(chapter.count, 'memory', 'memories') : ''}
            onOpen={onOpenPhoto}
          />
        ),
      });
    });
  });

  if (story.topCompanions.length) {
    const people = story.topCompanions;
    slides.push({
      key: 'with',
      preload: people.map((person) => person.cover),
      render: () => (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-[#1b2230] via-[#14161d] to-[#0c0a09]" />
          <div className="relative flex h-full flex-col justify-center p-6 sm:p-7">
            <Heading kicker="Often seen with">{people.length === 1 ? 'Side by side' : `${firstName(name)}'s people`}</Heading>
            <div className="mt-8 grid grid-cols-3 gap-x-3 gap-y-6">
              {people.map((person, i) => (
                <motion.div key={person.key} initial={{ opacity: 0, scale: still ? 1 : 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease: EASE, delay: 0.35 + i * 0.12 }} className="flex min-w-0 flex-col items-center text-center">
                  <Photo photo={person.cover} size={240} className={`rounded-full ring-2 ring-white/70 ${i === 0 ? 'h-24 w-24' : 'h-20 w-20'}`} />
                  <p className="mt-2 max-w-full truncate text-sm font-semibold">{person.name}</p>
                  <p className="text-xs text-white/60">{plural(person.count, 'photo', 'photos')} together</p>
                </motion.div>
              ))}
            </div>
          </div>
        </>
      ),
    });
  }

  if (story.topAlbums.length) {
    const albums = story.topAlbums;
    slides.push({
      key: 'events',
      preload: [albums[0].cover],
      render: () => (
        <>
          <Backdrop photo={albums[0].cover} dim={0.8} blur still={still} />
          <div className="relative flex h-full flex-col justify-center p-6 sm:p-7">
            <Heading kicker="Favourite events">{albums.length === 1 ? 'One to remember' : 'Where you find them'}</Heading>
            <div className="mt-7 space-y-3">
              {albums.map((album, i) => (
                <motion.div key={album.id} {...rise(0.35 + i * 0.15)} className="flex items-center gap-4 rounded-2xl bg-white/10 p-2.5 pr-4 backdrop-blur">
                  <Photo photo={album.cover} size={240} className="h-16 w-16 shrink-0 rounded-xl" />
                  <div className="min-w-0">
                    <p className="truncate text-lg font-semibold">{album.name}</p>
                    <p className="text-sm text-white/65">{plural(album.count, 'photo', 'photos')}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </>
      ),
    });
  }

  if (story.last) {
    const photo = story.last;
    const p = pan++;
    const gap = yearsBetween(story.first, photo);
    slides.push({
      key: 'latest',
      preload: [photo],
      render: () => (
        <PhotoSlide
          photo={photo}
          pan={p}
          still={still}
          kicker="The latest photo"
          subtitle={gap > 0 ? `${plural(gap, 'year', 'years')} after the first` : ''}
          onOpen={onOpenPhoto}
        />
      ),
    });
  }

  const stats = [
    { value: story.imageCount, label: story.imageCount === 1 ? 'photo' : 'photos' },
    story.videoCount && { value: story.videoCount, label: story.videoCount === 1 ? 'video' : 'videos' },
    story.yearCount && { value: story.yearCount, label: story.yearCount === 1 ? 'year' : 'years' },
    story.albumCount && { value: story.albumCount, label: story.albumCount === 1 ? 'event' : 'events' },
  ].filter(Boolean);
  slides.push({
    key: 'outro',
    final: true,
    render: () => (
      <>
        <Backdrop photo={story.hero} dim={0.72} still={still} />
        <div className="relative flex h-full flex-col justify-end p-6 pb-10 sm:p-7 sm:pb-12">
          <Heading kicker="That's the story of" delay={0.15}>
            <span className={longestWord > 15 ? 'text-3xl sm:text-4xl' : ''}>{name}</span>
          </Heading>
          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3">
            {stats.map((item, i) => (
              <motion.div key={item.label} {...rise(0.35 + i * 0.12)} className="flex min-w-0 items-baseline gap-2">
                <span className="font-display text-5xl font-semibold tabular-nums">{formatCount(item.value)}</span>
                <span className="truncate text-white/75">{item.label}</span>
              </motion.div>
            ))}
          </div>
          <motion.div {...rise(0.75)} className="mt-7 space-y-2.5" {...noTap}>
            <button type="button" onClick={onClose} className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.02]">
              <Images className="h-4 w-4" />
              See all photos
            </button>
            <div className="flex gap-2.5">
              {onMakeVideo && story.imageCount >= 2 && (
                <button type="button" onClick={onMakeVideo} className="flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-white/15 px-3 text-sm font-medium backdrop-blur hover:bg-white/25">
                  <Clapperboard className="h-4 w-4 shrink-0" />
                  Make a video
                </button>
              )}
              <button type="button" onClick={onReplay} className="flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-white/15 px-3 text-sm font-medium backdrop-blur hover:bg-white/25">
                <RotateCcw className="h-4 w-4 shrink-0" />
                Replay
              </button>
            </div>
          </motion.div>
        </div>
      </>
    ),
  });

  return slides;
}

/**
 * "<Name> through the years": a story, one slide at a time. Tap the right side for next, the left for back,
 * hold to pause; arrow keys, space and Esc work too.
 */
export default function PersonStory({ person, photos, favoriteIds, birthday, onClose, onOpenPhoto, onMakeVideo }) {
  const name = person?.name || 'Someone';
  const story = useMemo(() => buildPersonStory(person, photos, favoriteIds), [person, photos, favoriteIds]);
  const reduceMotion = useReducedMotion();
  const still = Boolean(reduceMotion);
  const birthdayLabel = formatBirthday(birthday);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const holdRef = useRef({ timer: 0, held: false });
  const progressRef = useRef(0);
  const rootRef = useRef(null);

  const openPhoto = useMemo(
    () =>
      onOpenPhoto
        ? (photo) => {
            setPaused(true);
            onOpenPhoto(photo);
          }
        : null,
    [onOpenPhoto],
  );
  const makeVideo = useMemo(() => {
    if (!onMakeVideo) return null;
    const ordered = [...story.photos].sort((a, b) => (a.displayDate?.getTime() ?? Infinity) - (b.displayDate?.getTime() ?? Infinity));
    return () => onMakeVideo(ordered, `${name} through the years`);
  }, [onMakeVideo, story.photos, name]);
  const replay = useCallback(() => {
    setIndex(0);
    setPaused(false);
  }, []);

  const slides = useMemo(
    () => buildSlides(story, { name, birthdayLabel, still, onOpenPhoto: openPhoto, onMakeVideo: makeVideo, onReplay: replay, onClose }),
    [story, name, birthdayLabel, still, openPhoto, makeVideo, replay, onClose],
  );
  const safeIndex = Math.min(index, slides.length - 1);
  const slide = slides[safeIndex];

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

  // Focus the story while it's open, and give focus back afterwards.
  useEffect(() => {
    const previous = document.activeElement;
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    progressRef.current = 0;
    setProgress(0);
  }, [safeIndex]);

  // Warm up the next slide's photos.
  useEffect(() => {
    slides[safeIndex + 1]?.preload?.forEach((photo) => photo && preloadImage(getThumbnailUrl(photo, FULL_SIZE)));
  }, [slides, safeIndex]);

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
      // Keys typed in another overlay opened on top (e.g. the photo viewer) are not ours.
      const target = event.target;
      const ours = target === document.body || target === document.documentElement || rootRef.current?.contains(target);
      if (!ours) return;
      const onControl = target instanceof Element && target.closest('button, a, input, textarea, select');
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        go(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        go(-1);
      } else if (event.key === ' ' && !onControl) {
        event.preventDefault();
        setPaused((value) => !value);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [go, onClose]);

  const onPointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    holdRef.current.held = false;
    holdRef.current.down = true;
    holdRef.current.timer = setTimeout(() => {
      holdRef.current.held = true;
      setPaused(true);
    }, 280);
  };
  const onPointerUp = (event) => {
    clearTimeout(holdRef.current.timer);
    if (!holdRef.current.down) return;
    holdRef.current.down = false;
    if (holdRef.current.held) {
      setPaused(false);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    go(event.clientX - rect.left < rect.width * 0.3 ? -1 : 1);
  };

  const thumb = story.hero;

  return (
    <motion.div
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`${name}'s story`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden bg-black/95 outline-none backdrop-blur"
    >
      <div className="relative h-full w-full overflow-hidden bg-stone-950 text-white sm:h-[min(92vh,52rem)] sm:w-auto sm:rounded-3xl sm:shadow-2xl" style={{ aspectRatio: '9 / 16', maxWidth: '100vw' }}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={slide.key}
            className="absolute inset-0 select-none overflow-hidden"
            initial={{ opacity: 0, scale: still ? 1 : 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: still ? 1 : 0.98 }}
            transition={{ duration: still ? 0.25 : 0.5, ease: EASE }}
            onPointerDown={slide.final ? undefined : onPointerDown}
            onPointerUp={slide.final ? undefined : onPointerUp}
            onPointerCancel={() => {
              clearTimeout(holdRef.current.timer);
              holdRef.current.down = false;
              if (holdRef.current.held) setPaused(false);
            }}
          >
            {slide.render()}
          </motion.div>
        </AnimatePresence>

        {/* Progress bars and controls */}
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/55 to-transparent p-3 pb-8">
          <div className={`flex ${slides.length > 20 ? 'gap-[3px]' : 'gap-1'}`} aria-hidden="true">
            {slides.map((item, i) => (
              <span key={item.key} className="h-[3px] min-w-0 flex-1 overflow-hidden rounded-full bg-white/30">
                <span className="block h-full rounded-full bg-white" style={{ width: `${i < safeIndex ? 100 : i === safeIndex ? (slide.final ? 100 : progress * 100) : 0}%` }} />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {thumb && <Photo photo={thumb} size={96} className="h-8 w-8 shrink-0 rounded-full ring-1 ring-white/60" />}
              <div className="min-w-0 leading-tight">
                <p className="truncate text-sm font-semibold">{name}</p>
                <p className="truncate text-xs text-white/65">Through the years</p>
              </div>
            </div>
            <div className="pointer-events-auto flex shrink-0 items-center">
              <p className="sr-only" aria-live="polite">
                Slide {safeIndex + 1} of {slides.length}
                {paused ? ', paused' : ''}
              </p>
              <button type="button" onClick={() => go(-1)} disabled={safeIndex === 0} className="icon-btn-dark h-9 w-9 disabled:pointer-events-none disabled:opacity-35" aria-label="Previous">
                <ChevronLeft className="h-5 w-5" />
              </button>
              {!slide.final && (
                <button type="button" onClick={() => setPaused((value) => !value)} className="icon-btn-dark h-9 w-9" aria-label={paused ? 'Play' : 'Pause'}>
                  {paused ? <Play className="h-4 w-4" fill="currentColor" /> : <Pause className="h-4 w-4" fill="currentColor" />}
                </button>
              )}
              <button type="button" onClick={() => go(1)} disabled={slide.final} className="icon-btn-dark h-9 w-9 disabled:pointer-events-none disabled:opacity-35" aria-label="Next">
                <ChevronRight className="h-5 w-5" />
              </button>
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
