import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Keyboard, X } from 'lucide-react';
import { useT } from '../i18n/index.jsx';

const GROUPS = [
  {
    title: 'Anywhere',
    keys: [
      [['?'], 'Show these shortcuts'],
      [['/'], 'Search the photos'],
      [['Esc'], 'Close what’s open'],
    ],
  },
  {
    title: 'Photo viewer',
    keys: [
      [['←', '→'], 'Previous / next photo'],
      [['+', '−'], 'Zoom in / out'],
      [['0'], 'Reset zoom'],
      [['I'], 'Photo details'],
      [['F'], 'Favourite'],
    ],
  },
  {
    title: 'Slideshow',
    keys: [
      [['Space'], 'Pause / play'],
      [['←', '→'], 'Previous / next'],
      [['F'], 'Full screen'],
      [['M'], 'Mute music'],
      [['S'], 'Shuffle'],
    ],
  },
  {
    title: 'Stories, trip replay and live wall',
    keys: [
      [['Space'], 'Pause / play'],
      [['←', '→'], 'Back / forward'],
    ],
  },
  {
    title: 'Games',
    keys: [
      [['1', '2', '3', '4'], 'Quiz: pick an answer'],
      [['Enter'], 'Quiz: next photo'],
      [['←', '↑', '→', '↓'], 'Sliding puzzle: move a tile'],
    ],
  },
  {
    title: 'Gallery',
    keys: [
      [['↑', '↓'], 'Date bar: previous / next month'],
      [['Home', 'End'], 'Date bar: newest / oldest'],
    ],
  },
];

function Kbd({ children }) {
  return <kbd className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg border border-line bg-canvas px-2 font-sans text-xs font-semibold text-ink shadow-[0_1px_0_rgba(0,0,0,0.08)]">{children}</kbd>;
}

/** The list of keyboard shortcuts (opened with "?"). */
export default function ShortcutsHelp({ onClose }) {
  const t = useT();
  const closeRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    const handleKey = (event) => {
      if (event.key === 'Escape' || event.key === '?') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[96] flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-sm"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="relative max-h-[calc(100dvh-2rem)] w-full max-w-3xl overflow-y-auto rounded-[1.75rem] border border-line bg-paper p-6 text-ink shadow-lift sm:p-8"
      >
        <button ref={closeRef} type="button" onClick={onClose} className="absolute right-4 top-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink" aria-label={t('Close')}>
          <X className="h-4.5 w-4.5" />
        </button>
        <h2 id="shortcuts-title" className="flex items-center gap-3 pr-8 font-display text-3xl font-semibold">
          <Keyboard className="h-6 w-6 text-accent" strokeWidth={1.8} />
          {t('Keyboard shortcuts')}
        </h2>
        <div className="mt-6 grid gap-x-10 gap-y-7 sm:grid-cols-2">
          {GROUPS.map((group) => (
            <section key={group.title}>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t(group.title)}</h3>
              <dl className="space-y-2.5">
                {group.keys.map(([keys, label]) => (
                  <div key={label} className="flex items-center justify-between gap-4">
                    <dt className="text-sm">{t(label)}</dt>
                    <dd className="flex shrink-0 gap-1">
                      {keys.map((key) => (
                        <Kbd key={key}>{['Space', 'Enter', 'Esc', 'Home', 'End'].includes(key) ? t(key) : key}</Kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}
