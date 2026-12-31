import { motion } from 'framer-motion';
import { Heart, PartyPopper, Users } from 'lucide-react';
import { formatCount, formatDate } from '../utils/imageHelpers.js';

const HIGHLIGHTS = [
  { icon: PartyPopper, title: 'Celebrations', text: 'Festivals, parties and milestones — the days we gathered to celebrate together.' },
  { icon: Users, title: 'Gatherings', text: 'Office functions, team outings and events that brought everyone into one frame.' },
  { icon: Heart, title: 'Special moments', text: 'Candid smiles and quiet details that are worth remembering for years to come.' },
];

export default function About({ photos }) {
  const total = photos.length;
  const dates = photos.map((photo) => photo.displayDate).filter(Boolean);
  const earliest = dates.length ? new Date(Math.min(...dates.map((date) => date.getTime()))) : null;

  return (
    <section id="about" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto grid max-w-7xl gap-14 px-5 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.8 }}>
          <p className="eyebrow">About</p>
          <h2 className="mt-3 font-display text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
            A home for the moments <span className="italic text-accent">we share</span>
          </h2>
          <p className="mt-6 text-lg leading-relaxed text-muted">
            Memories is a living collection of events, celebrations and special occasions. Every photograph here comes straight from our shared
            album, so new pictures appear as soon as they are added.
          </p>
          <p className="mt-4 leading-relaxed text-muted">
            Browse at your own pace, relive a favourite day, or let the slideshow carry you through the years.
          </p>

          {total > 0 && (
            <dl className="mt-10 grid grid-cols-2 gap-6 border-t border-line pt-8">
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-muted">{photos.some((photo) => photo.isVideo) ? 'Photos & videos' : 'Photographs'}</dt>
                <dd className="mt-1 font-display text-4xl font-semibold">{formatCount(total)}</dd>
              </div>
              {earliest && (
                <div>
                  <dt className="text-xs uppercase tracking-[0.18em] text-muted">Since</dt>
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
                <h3 className="font-display text-2xl font-semibold">{title}</h3>
                <p className="mt-1.5 leading-relaxed text-muted">{text}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
