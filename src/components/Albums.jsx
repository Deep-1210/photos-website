import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, FolderOpen, Play } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { getThumbnailSources, getThumbnailUrl, preloadImage } from '../utils/imageHelpers.js';
import { useT } from '../i18n/index.jsx';
import { formatDateRange, formatMediaCount } from '../i18n/format.js';

const INITIAL_VISIBLE = 8;
const PREVIEW_MS = 1100;

/** While hovered, the cover flips through a few of the album's photos. */
function useCyclingCover(album, active) {
  const [index, setIndex] = useState(0);
  const previews = album.previews?.length ? album.previews : album.cover ? [album.cover] : [];

  useEffect(() => {
    if (!active || previews.length < 2) {
      setIndex(0);
      return undefined;
    }
    previews.forEach((photo) => preloadImage(getThumbnailUrl(photo, 800)));
    const timer = setInterval(() => setIndex((value) => (value + 1) % previews.length), PREVIEW_MS);
    return () => clearInterval(timer);
  }, [active, previews.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return previews[index] || album.cover;
}

function AlbumCard({ album, index, onOpen, onPlay }) {
  const t = useT();
  const [hovered, setHovered] = useState(false);
  const cover = useCyclingCover(album, hovered);
  const canPlay = album.photoCount > 0 && onPlay;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -40px 0px' }}
      transition={{ duration: 0.6, delay: (index % 4) * 0.06, ease: [0.22, 1, 0.36, 1] }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      className="group relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-sand shadow-soft ring-1 ring-black/5 transition-shadow duration-500 hover:shadow-lift"
    >
      <button type="button" onClick={() => onOpen(album.id)} className="absolute inset-0 block h-full w-full cursor-pointer text-left" aria-label={t('Open album {name}', { name: album.name })}>
        {/* Stacked-photo edge for an album feel. */}
        <span className="absolute inset-x-6 -top-1 z-10 h-3 rounded-t-2xl bg-paper/60" aria-hidden="true" />
        {cover ? (
          <AnimatePresence initial={false}>
            <motion.span
              key={cover.id}
              className="absolute inset-0"
              initial={{ opacity: 0, scale: 1.06 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.7, ease: 'easeOut' }}
            >
              <FallbackImage
                sources={getThumbnailSources(cover, 800)}
                rotate={cover.rotate}
                alt=""
                className="h-full w-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-105"
              />
            </motion.span>
          </AnimatePresence>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-muted">
            <FolderOpen className="h-10 w-10" strokeWidth={1.4} />
          </span>
        )}
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
        <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5">
          <span className="min-w-0">
            <span className="block truncate font-display text-2xl font-semibold text-white">{album.name}</span>
            <span className="mt-1 block text-xs text-white/75">
              {formatMediaCount(album.photoCount, album.videoCount)}
              {album.earliest ? ` · ${formatDateRange(album.earliest, album.latest)}` : ''}
            </span>
          </span>
          <span className="flex h-9 w-9 shrink-0 translate-x-2 items-center justify-center rounded-full bg-white/90 text-stone-900 opacity-0 transition-all duration-500 group-hover:translate-x-0 group-hover:opacity-100">
            <ArrowRight className="h-4 w-4" />
          </span>
        </span>
      </button>
      {canPlay && (
        <button
          type="button"
          onClick={() => onPlay(album.id)}
          className="absolute right-3 top-3 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur-md transition-all duration-300 hover:scale-105 hover:bg-black/55 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
          aria-label={t('Play a slideshow of {name}', { name: album.name })}
          title={t('Play slideshow')}
        >
          <Play className="ml-0.5 h-4 w-4" fill="currentColor" />
        </button>
      )}
    </motion.div>
  );
}

export default function Albums({ albums, status, onOpenAlbum, onPlayAlbum }) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  if (status === 'loading' || albums.length === 0) return null;
  const visible = showAll ? albums : albums.slice(0, INITIAL_VISIBLE);

  return (
    <section id="albums" className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7 }} className="mb-10">
          <p className="eyebrow">{t('Events')}</p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{t('Albums')}</h2>
          <p className="mt-3 text-muted">
            {t.plural(albums.length, '1 event, each with its own collection of moments.', '{count} events, each with its own collection of moments.')}
          </p>
        </motion.div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((album, index) => (
            <AlbumCard key={album.id} album={album} index={index} onOpen={onOpenAlbum} onPlay={onPlayAlbum} />
          ))}
        </div>

        {albums.length > INITIAL_VISIBLE && (
          <div className="mt-10 flex justify-center">
            <button type="button" onClick={() => setShowAll((value) => !value)} className="btn-ghost">
              {showAll ? t('Show fewer albums') : t('Show all {count} albums', { count: t.number(albums.length) })}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
