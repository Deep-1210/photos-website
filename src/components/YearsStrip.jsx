import { motion } from 'framer-motion';
import { Play, Sparkles } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { getThumbnailSources } from '../utils/imageHelpers.js';
import { useT } from '../i18n/index.jsx';

const ease = [0.22, 1, 0.36, 1];

/** A card per year; each opens the "Year in review" story. */
export default function YearsStrip({ years, onOpenYear }) {
  const t = useT();
  if (!years.length) return null;
  return (
    <section id="years" className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7 }} className="mb-8">
          <p className="eyebrow flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5" />
            {t('Year in review')}
          </p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{t('Your years, as stories')}</h2>
          <p className="mt-3 text-muted">{t('Numbers, busiest months, the people and places, and the best moments of each year.')}</p>
        </motion.div>

        <div className="no-scrollbar -mx-5 flex snap-x gap-4 overflow-x-auto px-5 pb-2 sm:-mx-8 sm:px-8">
          {years.map((item, i) => (
            <motion.button
              key={item.year}
              type="button"
              onClick={() => onOpenYear(item.year)}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, delay: Math.min(i, 5) * 0.07, ease }}
              className="group relative aspect-[9/14] w-44 shrink-0 cursor-pointer snap-start overflow-hidden rounded-3xl bg-sand text-left shadow-soft sm:w-52"
              aria-label={t('Watch {year} in review', { year: item.year })}
            >
              {item.covers[0] && (
                <FallbackImage
                  sources={getThumbnailSources(item.covers[0], 640)}
                  rotate={item.covers[0].rotate}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-110"
                />
              )}
              <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/10" />
              {item.covers.slice(1, 3).map((photo, k) => (
                <span
                  key={photo.id}
                  className={`absolute top-4 h-14 w-11 overflow-hidden rounded-lg shadow-lg ring-2 ring-white/80 transition-transform duration-500 ${k ? 'right-4 rotate-6 group-hover:rotate-12' : 'right-10 -rotate-6 group-hover:-rotate-12'}`}
                >
                  <FallbackImage sources={getThumbnailSources(photo, 160)} rotate={photo.rotate} alt="" className="h-full w-full object-cover" />
                </span>
              ))}
              <span className="absolute inset-x-0 bottom-0 p-4 text-white">
                <span className="block font-display text-5xl font-semibold leading-none">{item.year}</span>
                <span className="mt-1.5 flex items-center justify-between text-xs text-white/80">
                  {t.plural(item.count, '1 memory', '{count} memories')}
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 backdrop-blur transition-colors group-hover:bg-white group-hover:text-stone-900">
                    <Play className="ml-0.5 h-3.5 w-3.5" fill="currentColor" />
                  </span>
                </span>
              </span>
            </motion.button>
          ))}
        </div>
      </div>
    </section>
  );
}
