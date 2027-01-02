import { motion, useReducedMotion } from 'framer-motion';
import { BookHeart, BriefcaseBusiness, Cake, Gift, Images, PartyPopper } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { getThumbnailSources } from '../utils/imageHelpers.js';
import { useT } from '../i18n/index.jsx';

/** Day and month in the visitor's language ("14 March", "14 मार्च"). */
const dayMonth = (date, locale) => new Date(2000, date.month - 1, date.day).toLocaleDateString(locale, { day: 'numeric', month: 'long' });

function titleFor(item, t) {
  if (item.kind === 'birthday') return t('{name}’s birthday', { name: item.name });
  return item.years ? t('{name}’s work anniversary · {count} years', { name: item.name, count: item.years }) : t('{name}’s work anniversary', { name: item.name });
}

function whenFor(daysAway, t) {
  if (daysAway === 0) return t('Today');
  if (daysAway === 1) return t('Tomorrow');
  return t('In {count} days', { count: daysAway });
}

const ease = [0.22, 1, 0.36, 1];
const CONFETTI = ['#e8a87c', '#c38d9e', '#85cdca', '#e27d60', '#f4d35e', '#8fb996'];

function Confetti() {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: 18 }, (_, i) => (
        <motion.span
          key={i}
          className="absolute top-0 block h-2.5 w-1.5 rounded-sm"
          style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % CONFETTI.length] }}
          initial={{ y: -20, rotate: 0, opacity: 0 }}
          animate={{ y: [-20, 260], rotate: [0, 240 + i * 20], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 3.2 + (i % 5) * 0.4, delay: (i % 6) * 0.35, repeat: Infinity, repeatDelay: 2.5, ease: 'easeIn' }}
        />
      ))}
    </div>
  );
}

/** A fan of up to three photos of the person. */
function PhotoFan({ photos, name }) {
  if (!photos.length) {
    return (
      <div className="flex h-40 w-32 items-center justify-center rounded-3xl bg-accent-soft font-display text-5xl font-semibold text-accent sm:h-48 sm:w-40">
        {name.slice(0, 1)}
      </div>
    );
  }
  const shown = photos.slice(0, 3);
  const angles = shown.length === 1 ? [0] : shown.length === 2 ? [-6, 6] : [-9, 0, 9];
  return (
    <div className="relative h-44 w-40 shrink-0 sm:h-52 sm:w-48" aria-hidden="true">
      {shown.map((photo, i) => (
        <div
          key={photo.id}
          className="absolute inset-x-3 inset-y-2 overflow-hidden rounded-2xl border-4 border-white bg-sand shadow-lift"
          style={{ transform: `rotate(${angles[i]}deg) translateX(${(i - (shown.length - 1) / 2) * 14}px)`, zIndex: i === Math.floor(shown.length / 2) ? 3 : 1 }}
        >
          <FallbackImage sources={getThumbnailSources(photo, 480)} rotate={photo.rotate} alt="" className="h-full w-full object-cover" />
        </div>
      ))}
    </div>
  );
}

/**
 * Birthdays and work anniversaries: today's get a big card, the coming week's a short list.
 * items: upcomingCelebrations(...) entries, each with `photos` of the person added.
 */
export default function CelebrationBanner({ items, onOpenPerson, onMakeCard, onStory }) {
  const t = useT();
  if (!items?.length) return null;
  const today = items.filter((item) => item.daysAway === 0);
  const soon = items.filter((item) => item.daysAway > 0);

  return (
    <section id="celebrations" aria-label={t('Celebrations')} className="scroll-mt-20 pt-14 sm:pt-16">
      <div className="mx-auto max-w-7xl space-y-4 px-5 sm:px-8">
        {today.map((item, index) => {
          const Icon = item.kind === 'birthday' ? Cake : BriefcaseBusiness;
          return (
            <motion.article
              key={`${item.personId}-${item.kind}`}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, delay: index * 0.08, ease }}
              className="relative overflow-hidden rounded-[2rem] border border-line bg-paper p-6 shadow-soft sm:p-8"
            >
              <Confetti />
              <div className="relative flex flex-col items-center gap-6 text-center sm:flex-row sm:text-left">
                <PhotoFan photos={item.photos} name={item.name} />
                <div className="min-w-0 flex-1">
                  <p className="eyebrow flex items-center justify-center gap-2 sm:justify-start">
                    <Icon className="h-3.5 w-3.5" />
                    {t('Today')} · {dayMonth(item.date, t.locale)}
                  </p>
                  <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-5xl">
                    {item.kind === 'birthday' ? t('Happy birthday, {name}!', { name: item.name }) : t('Happy work anniversary, {name}!', { name: item.name })}
                    <PartyPopper className="ml-2 inline h-7 w-7 -translate-y-1 text-accent sm:h-9 sm:w-9" aria-hidden="true" />
                  </h2>
                  <p className="mt-2 text-muted">
                    {item.kind === 'birthday'
                      ? item.photoCount
                        ? t.plural(item.photoCount, 'A day to celebrate {name}, with 1 photo from the album.', 'A day to celebrate {name}, with {count} photos from the album.', { name: item.name })
                        : t('A day to celebrate {name}.', { name: item.name })
                      : item.years
                        ? t.plural(item.years, '1 year with the team. Thank you!', '{count} years with the team. Thank you!')
                        : t('Another year with the team. Thank you!')}
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2 sm:justify-start">
                    <button type="button" onClick={() => onMakeCard(item)} className="btn-primary">
                      <Gift className="h-4 w-4" />
                      {t('Make a card')}
                    </button>
                    {item.photoCount > 0 && (
                      <button type="button" onClick={() => onOpenPerson(item.personId)} className="btn-ghost">
                        <Images className="h-4 w-4" />
                        {t('See photos')}
                      </button>
                    )}
                    {item.photoCount > 1 && (
                      <button type="button" onClick={() => onStory(item)} className="btn-ghost">
                        <BookHeart className="h-4 w-4" />
                        {t('Their story')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.article>
          );
        })}

        {soon.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7, ease }}
            className="rounded-[1.75rem] border border-line bg-paper p-5 shadow-soft sm:p-6"
          >
            <h2 className="eyebrow flex items-center gap-2">
              <Cake className="h-3.5 w-3.5" />
              {t('Coming up')}
            </h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {soon.map((item) => (
                <li key={`${item.personId}-${item.kind}`}>
                  <button
                    type="button"
                    onClick={() => (item.photoCount ? onOpenPerson(item.personId) : onMakeCard(item))}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-2xl p-2 text-left transition-colors hover:bg-sand"
                  >
                    <span className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-accent-soft">
                      {item.photos[0] ? (
                        <FallbackImage sources={getThumbnailSources(item.photos[0], 160)} rotate={item.photos[0].rotate} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center font-display text-xl font-semibold text-accent">{item.name.slice(0, 1)}</span>
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{titleFor(item, t)}</span>
                      <span className="block text-sm text-muted">
                        {whenFor(item.daysAway, t)} · {dayMonth(item.date, t.locale)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </div>
    </section>
  );
}
