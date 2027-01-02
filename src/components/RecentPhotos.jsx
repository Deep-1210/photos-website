import { useRef } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { formatDate, formatDuration, getThumbnailSources } from '../utils/imageHelpers.js';
import { useT } from '../i18n/index.jsx';

export default function RecentPhotos({ photos, status, onOpen }) {
  const t = useT();
  const trackRef = useRef(null);
  const isLoading = status === 'loading';
  if (!isLoading && photos.length === 0) return null;

  const scrollBy = (direction) => {
    const track = trackRef.current;
    if (track) track.scrollBy({ left: direction * track.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <section id="recent" className="scroll-mt-20 border-y border-line bg-paper py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mb-8 flex items-end justify-between gap-6">
          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7 }}>
            <p className="eyebrow">{t('Recently added')}</p>
            <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{t('Latest moments')}</h2>
            <p className="mt-3 text-muted">{t('The newest photographs from recent events and celebrations.')}</p>
          </motion.div>
          <div className="hidden gap-2 sm:flex">
            <button type="button" onClick={() => scrollBy(-1)} className="btn-ghost h-11 w-11 px-0" aria-label={t('Scroll left')}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => scrollBy(1)} className="btn-ghost h-11 w-11 px-0" aria-label={t('Scroll right')}>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div ref={trackRef} className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-5 px-5 pb-2 sm:-mx-8 sm:scroll-px-8 sm:px-8">
          {isLoading
            ? Array.from({ length: 5 }, (_, i) => <div key={i} className="skeleton h-80 w-60 shrink-0 rounded-3xl sm:w-72" />)
            : photos.map((photo, index) => (
                <motion.button
                  key={photo.id}
                  type="button"
                  initial={{ opacity: 0, x: 30 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.6, delay: Math.min(index, 6) * 0.06 }}
                  onClick={() => onOpen(photo.id)}
                  data-photo-thumb={photo.id}
                  className="group relative h-80 w-60 shrink-0 cursor-zoom-in snap-start overflow-hidden rounded-3xl bg-sand shadow-soft ring-1 ring-black/5 sm:w-72"
                  aria-label={t('Open {name}', { name: photo.name })}
                >
                  <FallbackImage sources={getThumbnailSources(photo, 640)} rotate={photo.rotate} alt={photo.title} className="h-full w-full object-cover transition-transform duration-[1.1s] ease-out group-hover:scale-105" />
                  <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/5 to-transparent" />
                  {photo.isVideo && (
                    <span className="pointer-events-none absolute left-3 top-3 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
                      <Play className="h-3 w-3" fill="currentColor" />
                      {formatDuration(photo.duration) || t('Video')}
                    </span>
                  )}
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 p-5 text-left">
                    <span className="block truncate text-sm font-medium text-white">{photo.title}</span>
                    {photo.createdAt && <span className="mt-1 block text-xs text-white/75">{t('Added {date}', { date: formatDate(photo.createdAt, { short: true }) })}</span>}
                  </span>
                </motion.button>
              ))}
        </div>
      </div>
    </section>
  );
}
