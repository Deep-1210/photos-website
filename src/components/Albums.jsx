import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, FolderOpen } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { formatMediaCount, getThumbnailSources } from '../utils/imageHelpers.js';
import { formatDateRange } from '../utils/albumHelpers.js';

const INITIAL_VISIBLE = 8;

function AlbumCard({ album, index, onOpen }) {
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -40px 0px' }}
      transition={{ duration: 0.6, delay: (index % 4) * 0.06, ease: [0.22, 1, 0.36, 1] }}
      onClick={() => onOpen(album.id)}
      className="group relative block aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-3xl bg-sand text-left shadow-soft ring-1 ring-black/5 transition-shadow duration-500 hover:shadow-lift"
      aria-label={`Open album ${album.name}`}
    >
      {/* Stacked-photo edge for an album feel. */}
      <span className="absolute inset-x-6 -top-1 h-3 rounded-t-2xl bg-paper/60" aria-hidden="true" />
      {album.cover ? (
        <FallbackImage
          sources={getThumbnailSources(album.cover, 800)}
          alt=""
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-105"
        />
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
    </motion.button>
  );
}

export default function Albums({ albums, status, onOpenAlbum }) {
  const [showAll, setShowAll] = useState(false);
  if (status === 'loading' || albums.length === 0) return null;
  const visible = showAll ? albums : albums.slice(0, INITIAL_VISIBLE);

  return (
    <section id="albums" className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7 }} className="mb-10">
          <p className="eyebrow">Events</p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">Albums</h2>
          <p className="mt-3 text-muted">
            {albums.length} {albums.length === 1 ? 'event' : 'events'}, each with its own collection of moments.
          </p>
        </motion.div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((album, index) => (
            <AlbumCard key={album.id} album={album} index={index} onOpen={onOpenAlbum} />
          ))}
        </div>

        {albums.length > INITIAL_VISIBLE && (
          <div className="mt-10 flex justify-center">
            <button type="button" onClick={() => setShowAll((value) => !value)} className="btn-ghost">
              {showAll ? 'Show fewer albums' : `Show all ${albums.length} albums`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
