import { useState } from 'react';
import { motion } from 'framer-motion';
import { UserRound } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { getThumbnailSources } from '../utils/imageHelpers.js';
import { useT } from '../i18n/index.jsx';

const INITIAL_VISIBLE = 18;

function PersonCard({ person, index, onOpen }) {
  const t = useT();
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -30px 0px' }}
      transition={{ duration: 0.5, delay: (index % 6) * 0.04, ease: [0.22, 1, 0.36, 1] }}
      onClick={() => onOpen(person.id)}
      className="group flex w-28 cursor-pointer flex-col items-center text-center sm:w-32"
      aria-label={t('Show photos of {name}', { name: person.name })}
    >
      <span className="relative block h-24 w-24 overflow-hidden rounded-full bg-sand shadow-soft ring-2 ring-paper ring-offset-2 ring-offset-line transition-all duration-500 group-hover:shadow-lift group-hover:ring-offset-accent sm:h-28 sm:w-28">
        {person.cover ? (
          <FallbackImage
            sources={getThumbnailSources(person.cover, 320)}
            rotate={person.cover.rotate}
            alt=""
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-muted">
            <UserRound className="h-10 w-10" strokeWidth={1.4} />
          </span>
        )}
      </span>
      <span className="mt-3 block w-full truncate text-sm font-medium text-ink">{person.name}</span>
      <span className="text-xs text-muted">{t.plural(person.count, '1 photo', '{count} photos')}</span>
    </motion.button>
  );
}

/** Everyone tagged with "People: …" in a Drive file description. Hidden until someone is tagged. */
export default function People({ people, status, onOpenPerson }) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  if (status === 'loading' || people.length === 0) return null;
  const visible = showAll ? people : people.slice(0, INITIAL_VISIBLE);

  return (
    <section id="people" className="scroll-mt-20 border-y border-line bg-paper py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7 }} className="mb-10">
          <p className="eyebrow">{t('People')}</p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{t('Faces in the album')}</h2>
          <p className="mt-3 text-muted">{t('Pick a person to see every photo they appear in.')}</p>
        </motion.div>

        <div className="flex flex-wrap justify-center gap-x-4 gap-y-8 sm:justify-start sm:gap-x-6">
          {visible.map((person, index) => (
            <PersonCard key={person.id} person={person} index={index} onOpen={onOpenPerson} />
          ))}
        </div>

        {people.length > INITIAL_VISIBLE && (
          <div className="mt-10 flex justify-center">
            <button type="button" onClick={() => setShowAll((value) => !value)} className="btn-ghost">
              {showAll ? t('Show fewer people') : t('Show all {count} people', { count: t.number(people.length) })}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
