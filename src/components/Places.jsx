import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { MapPin, Route } from 'lucide-react';
import { useT } from '../i18n/index.jsx';
import { buildStops } from '../utils/tripStops.js';

// The map library (~150 KB) is only downloaded when this section comes near the screen.
const MapView = lazy(() => import('./MapView.jsx'));

/** A map of every photo that has a GPS location. */
export default function Places({ photos, onOpenPhotos, onReplay }) {
  const t = useT();
  const sectionRef = useRef(null);
  const [near, setNear] = useState(false);
  const stopCount = useMemo(() => buildStops(photos).length, [photos]);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || near) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: '600px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [near, photos.length]);

  if (!photos.length) return null;
  const placeholder = <div className="skeleton h-full w-full" />;

  return (
    <section id="places" ref={sectionRef} className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7 }} className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
          <p className="eyebrow flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5" />
            {t('Places')}
          </p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{t('Where memories were made')}</h2>
          <p className="mt-3 text-muted">
            {t.plural(photos.length, '1 photo has a location.', '{count} photos have a location.')} {t('Click a pin to zoom in or open the photos.')}
          </p>
          </div>
          {onReplay && stopCount >= 2 && (
            <button type="button" onClick={() => onReplay(photos)} className="btn-primary self-start sm:self-auto">
              <Route className="h-4 w-4" />
              {t('Replay the journey')}
            </button>
          )}
        </motion.div>
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          className="relative isolate z-0 h-[26rem] overflow-hidden rounded-3xl border border-line bg-sand shadow-soft sm:h-[32rem]"
        >
          {near ? (
            <Suspense fallback={placeholder}>
              <MapView photos={photos} onOpenPhotos={onOpenPhotos} />
            </Suspense>
          ) : (
            placeholder
          )}
        </motion.div>
      </div>
    </section>
  );
}
