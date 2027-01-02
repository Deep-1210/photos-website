import { useMemo, useRef } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';
import { ArrowDown, Shuffle } from 'lucide-react';
import { formatCount, formatDate, getThumbnailSources } from '../utils/imageHelpers.js';
import FallbackImage from './FallbackImage.jsx';
import { useT } from '../i18n/index.jsx';

const ease = [0.22, 1, 0.36, 1];

// How far each collage column drifts (px) as the hero scrolls away, for a sense of depth.
const PARALLAX = [-50, 40, -100];

// Heights for the three staggered collage columns (two tiles each).
const COLLAGE_LAYOUT = [
  ['h-56 sm:h-64 lg:h-72', 'h-40 sm:h-44 lg:h-52'],
  ['h-40 sm:h-44 lg:h-52', 'h-56 sm:h-64 lg:h-72'],
  ['h-56 sm:h-64 lg:h-72', 'h-40 sm:h-44 lg:h-52'],
];

function CollageTile({ photo, className, delay, onOpen }) {
  const t = useT();
  if (!photo) {
    return <div className={`skeleton rounded-3xl ${className}`} aria-hidden="true" />;
  }
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 28, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.9, delay, ease }}
      onClick={() => onOpen(photo.id)}
      data-photo-thumb={photo.id}
      className={`group relative block w-full cursor-pointer overflow-hidden rounded-3xl bg-sand shadow-soft ring-1 ring-black/5 ${className}`}
      aria-label={t('Open {name}', { name: photo.title })}
    >
      <FallbackImage
        sources={getThumbnailSources(photo, 800)}
        rotate={photo.rotate}
        alt={photo.title}
        loading="eager"
        className="h-full w-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-105"
      />
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
    </motion.button>
  );
}

export default function Hero({ photos, status, onExplore, onSurprise, onOpenPhoto }) {
  const t = useT();
  // The [bracketed] words are shown in the accent colour; translations move the brackets as needed.
  const headline = t('Every Moment [Tells] a Story').split(/\[|\]/);
  const total = photos.length;
  const isLoading = status === 'loading';
  const images = useMemo(() => photos.filter((photo) => !photo.isVideo), [photos]);
  const videoCount = total - images.length;
  // Photos an editor featured come first, then the newest.
  const collagePhotos = useMemo(() => [...images.filter((photo) => photo.featured), ...images.filter((photo) => !photo.featured)].slice(0, 6), [images]);
  const showCollageSkeleton = isLoading || (status === 'success' && images.length > 0);
  const latestDate = photos[0]?.createdAt;

  const sectionRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end start'] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });
  const columnY = [
    useTransform(progress, [0, 1], [0, reduceMotion ? 0 : PARALLAX[0]]),
    useTransform(progress, [0, 1], [0, reduceMotion ? 0 : PARALLAX[1]]),
    useTransform(progress, [0, 1], [0, reduceMotion ? 0 : PARALLAX[2]]),
  ];
  const textY = useTransform(progress, [0, 1], [0, reduceMotion ? 0 : 70]);
  const textOpacity = useTransform(progress, [0, 0.85], [1, reduceMotion ? 1 : 0.15]);

  return (
    <section id="home" ref={sectionRef} className="relative overflow-hidden pt-28 pb-16 sm:pt-32 lg:pt-36 lg:pb-24">
      <div
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            'radial-gradient(60% 50% at 85% 10%, rgba(168,132,79,0.10) 0%, rgba(250,248,245,0) 70%), radial-gradient(40% 40% at 0% 90%, rgba(120,113,108,0.08) 0%, rgba(250,248,245,0) 70%)',
        }}
      />

      <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <motion.div className="max-w-xl" style={{ y: textY, opacity: textOpacity }}>
          <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease }} className="eyebrow">
            {t('A collection of moments')}
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.08, ease }}
            className="mt-5 font-display text-5xl leading-[1.02] font-semibold tracking-tight text-ink sm:text-6xl lg:text-7xl"
          >
            {headline[0]}
            <span className="italic text-accent">{headline[1]}</span>
            {headline[2]}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.16, ease }}
            className="mt-6 text-lg leading-relaxed text-muted"
          >
            {t('Explore beautiful memories, celebrations and unforgettable moments captured through photographs.')}
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.24, ease }}
            className="mt-9 flex flex-wrap items-center gap-3"
          >
            <button type="button" onClick={onExplore} className="btn-primary">
              {t('Explore Gallery')}
              <ArrowDown className="h-4 w-4" />
            </button>
            <button type="button" onClick={onSurprise} disabled={!total} className="btn-ghost py-3">
              <Shuffle className="h-4 w-4" />
              {t('Surprise Me')}
            </button>
          </motion.div>

          <motion.dl
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1, delay: 0.4 }}
            className="mt-12 flex items-center gap-8 border-t border-line pt-8"
          >
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-muted">{t('Photographs')}</dt>
              <dd className="mt-1 font-display text-4xl font-semibold text-ink">
                {isLoading ? <span className="skeleton inline-block h-9 w-20 rounded-lg align-middle" /> : status === 'success' ? formatCount(images.length) : '—'}
              </dd>
            </div>
            {videoCount > 0 && (
              <div className="border-l border-line pl-8">
                <dt className="text-xs uppercase tracking-[0.18em] text-muted">{t('Videos')}</dt>
                <dd className="mt-1 font-display text-4xl font-semibold text-ink">{formatCount(videoCount)}</dd>
              </div>
            )}
            {latestDate && (
              <div className="hidden border-l border-line pl-8 sm:block">
                <dt className="text-xs uppercase tracking-[0.18em] text-muted">{t('Latest upload')}</dt>
                <dd className="mt-2 text-base font-medium text-ink">{formatDate(latestDate)}</dd>
              </div>
            )}
          </motion.dl>
        </motion.div>

        <div className="relative" aria-label={t('Featured photographs')}>
          {showCollageSkeleton ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
              {COLLAGE_LAYOUT.map((column, colIndex) => (
                <motion.div key={colIndex} style={{ y: columnY[colIndex] }} className={`flex flex-col gap-3 sm:gap-4 ${colIndex === 1 ? 'mt-10' : ''} ${colIndex === 2 ? 'hidden sm:flex' : ''}`}>
                  {column.map((heightClass, rowIndex) => {
                    const photoIndex = colIndex * 2 + rowIndex;
                    return (
                      <CollageTile
                        key={rowIndex}
                        photo={isLoading ? null : collagePhotos[photoIndex] || collagePhotos[photoIndex % Math.max(collagePhotos.length, 1)]}
                        className={heightClass}
                        delay={0.15 + photoIndex * 0.08}
                        onOpen={onOpenPhoto}
                      />
                    );
                  })}
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="flex aspect-[4/3] items-center justify-center rounded-[2rem] border border-line bg-paper shadow-soft">
              <div className="text-center">
                <p className="font-display text-3xl italic text-muted">{t('Memories await')}</p>
                <p className="mt-2 text-sm text-muted">{t('Photos from the Drive folder will appear here.')}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
