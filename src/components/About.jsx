import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Heart, PartyPopper, Users } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { formatCount, formatDate, getThumbnailSources } from '../utils/imageHelpers.js';
import { personKey } from '../utils/peopleHelpers.js';
import { useT } from '../i18n/index.jsx';

/** The person behind the site, shown in the About section. */
const CREATOR = {
  name: 'Deep Patel',
  titles: ['Software Developer', 'Technology Enthusiast'],
  bio: 'I’m a passionate software developer who enjoys exploring new technologies, building innovative solutions, and continuously learning. I love being part of team activities, capturing memorable moments, and celebrating the people and experiences that make every occasion special.',
  // Photos tagged with one of these names are preferred for the card; otherwise a random photo is used.
  tagNames: ['Deep Patel', 'Deep'],
};

function pickCreatorPhoto(photos) {
  const images = photos.filter((photo) => !photo.isVideo && !photo.hidden);
  const keys = new Set(CREATOR.tagNames.map(personKey));
  const tagged = images.filter((photo) => (photo.people || []).some((name) => keys.has(personKey(name))));
  const pool = tagged.length ? tagged : images;
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

function CreatorCard({ photos }) {
  const t = useT();
  const hasPhotos = photos.length > 0;
  // Picked once per visit (when the photos first arrive), so it doesn't change while scrolling.
  const photo = useMemo(() => pickCreatorPhoto(photos), [hasPhotos]);
  const initials = CREATOR.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();

  return (
    <motion.figure
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.8 }}
      className="mx-auto mt-16 grid max-w-7xl gap-8 px-5 sm:mt-20 sm:px-8"
      aria-labelledby="creator-name"
    >
      <div className="grid items-center gap-8 overflow-hidden rounded-[2rem] border border-line bg-paper p-6 shadow-soft sm:p-10 md:grid-cols-[minmax(0,16rem)_1fr] md:gap-12">
        <div className="relative mx-auto aspect-[4/5] w-48 overflow-hidden rounded-3xl bg-accent-soft shadow-lift sm:w-56 md:w-full">
          {photo ? (
            <FallbackImage sources={getThumbnailSources(photo, 600)} rotate={photo.rotate} alt={t('Photo chosen for {name}’s card', { name: CREATOR.name })} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center font-display text-6xl font-semibold text-accent">{initials}</span>
          )}
        </div>
        <figcaption>
          <p className="eyebrow">{t('Made by')}</p>
          <h3 id="creator-name" className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{CREATOR.name}</h3>
          <ul className="mt-4 flex flex-wrap gap-2" aria-label={t('Role')}>
            {CREATOR.titles.map((title) => (
              <li key={title} className="rounded-full bg-accent-soft px-3.5 py-1 text-sm font-medium text-accent">{t(title)}</li>
            ))}
          </ul>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">{t(CREATOR.bio)}</p>
        </figcaption>
      </div>
    </motion.figure>
  );
}

const HIGHLIGHTS = [
  { icon: PartyPopper, title: 'Celebrations', text: 'Festivals, parties and milestones — the days we gathered to celebrate together.' },
  { icon: Users, title: 'Gatherings', text: 'Office functions, team outings and events that brought everyone into one frame.' },
  { icon: Heart, title: 'Special moments', text: 'Candid smiles and quiet details that are worth remembering for years to come.' },
];

export default function About({ photos }) {
  const t = useT();
  const heading = t('A home for the moments [we share]').split(/\[|\]/);
  const total = photos.length;
  const dates = photos.map((photo) => photo.displayDate).filter(Boolean);
  const earliest = dates.length ? new Date(Math.min(...dates.map((date) => date.getTime()))) : null;

  return (
    <section id="about" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto grid max-w-7xl gap-14 px-5 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.8 }}>
          <p className="eyebrow">{t('About')}</p>
          <h2 className="mt-3 font-display text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
            {heading[0]}
            <span className="italic text-accent">{heading[1]}</span>
            {heading[2]}
          </h2>
          <p className="mt-6 text-lg leading-relaxed text-muted">
            {t('Memories is a living collection of events, celebrations and special occasions. Every photograph here comes straight from our shared album, so new pictures appear as soon as they are added.')}
          </p>
          <p className="mt-4 leading-relaxed text-muted">
            {t('Browse at your own pace, relive a favourite day, or let the slideshow carry you through the years.')}
          </p>

          {total > 0 && (
            <dl className="mt-10 grid grid-cols-2 gap-6 border-t border-line pt-8">
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-muted">{photos.some((photo) => photo.isVideo) ? t('Photos & videos') : t('Photographs')}</dt>
                <dd className="mt-1 font-display text-4xl font-semibold">{formatCount(total)}</dd>
              </div>
              {earliest && (
                <div>
                  <dt className="text-xs uppercase tracking-[0.18em] text-muted">{t('Since')}</dt>
                  <dd className="mt-1 font-display text-4xl font-semibold">{earliest.getFullYear()}</dd>
                  <dd className="text-xs text-muted">{formatDate(earliest)}</dd>
                </div>
              )}
            </dl>
          )}
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-1">
          {HIGHLIGHTS.map(({ icon: Icon, title, text }, i) => (
            <motion.div
              key={title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, delay: i * 0.1 }}
              className="flex gap-5 rounded-3xl border border-line bg-paper p-6 shadow-soft transition-shadow duration-500 hover:shadow-lift sm:p-8"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <Icon className="h-5 w-5" strokeWidth={1.8} />
              </span>
              <div>
                <h3 className="font-display text-2xl font-semibold">{t(title)}</h3>
                <p className="mt-1.5 leading-relaxed text-muted">{t(text)}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
      <CreatorCard photos={photos} />
    </section>
  );
}
