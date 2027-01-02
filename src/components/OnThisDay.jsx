import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { CalendarHeart, Play } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { formatDuration, getThumbnailSources } from '../utils/imageHelpers.js';
import { useT } from '../i18n/index.jsx';
import { dateFormatter, yearsAgoLabel } from '../i18n/format.js';

const ease = [0.22, 1, 0.36, 1];

/** Photos taken on this date (or this week) in earlier years. */
export default function OnThisDay({ memories, onOpen }) {
  const t = useT();
  const allPhotos = useMemo(() => memories?.groups.flatMap((group) => group.photos) || [], [memories]);
  if (!memories) return null;
  const isDay = memories.mode === 'day';
  let offset = 0;

  return (
    <section id="on-this-day" className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7 }} className="mb-8">
          <p className="eyebrow flex items-center gap-2">
            <CalendarHeart className="h-3.5 w-3.5" />
            {isDay ? t('On this day · {date}', { date: dateFormatter({ day: 'numeric', month: 'long' }, t.lang).format(new Date()) }) : t('This week, years ago')}
          </p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{isDay ? t('On this day') : t('Around this time')}</h2>
          <p className="mt-3 text-muted">{isDay ? t('Moments captured on today’s date in years gone by.') : t('Moments from this week in earlier years.')}</p>
        </motion.div>

        <div className="space-y-8">
          {memories.groups.map((group, groupIndex) => {
            const start = offset;
            offset += group.photos.length;
            return (
              <motion.div
                key={group.year}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '0px 0px -40px 0px' }}
                transition={{ duration: 0.7, delay: groupIndex * 0.08, ease }}
              >
                <p className="mb-3 flex items-baseline gap-3">
                  <span className="font-display text-2xl font-semibold">{yearsAgoLabel(group.yearsAgo)}</span>
                  <span className="text-sm text-muted">{group.year}</span>
                </p>
                <div className="no-scrollbar -mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1 sm:-mx-8 sm:px-8">
                  {group.photos.map((photo, i) => (
                    <button
                      key={photo.id}
                      type="button"
                      data-photo-thumb={photo.id}
                      onClick={() => onOpen(allPhotos, start + i)}
                      className="group relative h-44 shrink-0 cursor-zoom-in snap-start overflow-hidden rounded-2xl bg-sand shadow-soft ring-1 ring-black/5 sm:h-52"
                      style={{ aspectRatio: String(Math.min(Math.max(photo.aspectRatio || 0.8, 0.6), 1.8)) }}
                      aria-label={t('Open {name}', { name: photo.name })}
                    >
                      <FallbackImage sources={getThumbnailSources(photo, 480)} rotate={photo.rotate} alt={photo.title} className="h-full w-full object-cover transition-transform duration-[1.1s] ease-out group-hover:scale-105" />
                      {photo.isVideo && (
                        <span className="pointer-events-none absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-md">
                          <Play className="h-2.5 w-2.5" fill="currentColor" />
                          {formatDuration(photo.duration) || t('Video')}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
