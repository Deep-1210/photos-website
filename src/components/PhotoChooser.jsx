import { useMemo, useState } from 'react';
import { motion, Reorder, useDragControls } from 'framer-motion';
import { ArrowDown, ArrowUp, Film, GripVertical, Plus, RotateCcw, X } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { formatCount, formatDate, getThumbnailSources } from '../utils/imageHelpers.js';
import { HOLDS } from '../video/editOptions.js';

function Row({ photo, index, count, caption, hold, onCaption, onHold, onMove, onRemove }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={photo.id}
      dragListener={false}
      dragControls={controls}
      className="flex items-center gap-2 rounded-2xl border border-white/10 bg-stone-900 p-2 sm:gap-3"
      whileDrag={{ scale: 1.02, boxShadow: '0 18px 40px rgba(0,0,0,0.5)' }}
    >
      <button
        type="button"
        onPointerDown={(event) => controls.start(event)}
        className="flex h-10 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-white/40 hover:text-white active:cursor-grabbing"
        aria-label="Drag to reorder"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="w-6 shrink-0 text-center text-xs tabular-nums text-white/45">{index + 1}</span>
      <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-white/5">
        <FallbackImage sources={getThumbnailSources(photo, 160)} rotate={photo.rotate} alt="" className="h-full w-full object-cover" />
        {photo.isVideo && (
          <span className="absolute bottom-1 right-1 rounded bg-black/70 p-0.5">
            <Film className="h-3 w-3" />
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <input
          value={caption ?? ''}
          onChange={(event) => onCaption(photo.id, event.target.value.slice(0, 70))}
          placeholder={photo.caption ? photo.caption.split('\n')[0] : 'Add a caption (optional)'}
          aria-label={`Caption for photo ${index + 1}`}
          className="h-10 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
        />
        <div className="mt-1 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[11px] text-white/40">{[photo.displayDate ? formatDate(photo.displayDate, { short: true }) : null, photo.albumName].filter(Boolean).join(' · ')}</p>
          <select
            value={hold || 'auto'}
            onChange={(event) => onHold(photo.id, event.target.value)}
            aria-label={`Time on screen for photo ${index + 1}`}
            title="How long this photo stays on screen"
            className={`h-6 shrink-0 cursor-pointer rounded-md border bg-transparent px-1 text-[11px] outline-none focus:border-white/40 [&>option]:bg-stone-900 ${hold && hold !== 'auto' ? 'border-amber-300/60 text-amber-200' : 'border-white/10 text-white/55'}`}
          >
            {HOLDS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.key === 'auto' ? 'Time: auto' : option.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex shrink-0 flex-col sm:flex-row">
        <button type="button" onClick={() => onMove(index, -1)} disabled={index === 0} className="icon-btn-dark h-8 w-8 disabled:opacity-25" aria-label="Move earlier">
          <ArrowUp className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => onMove(index, 1)} disabled={index === count - 1} className="icon-btn-dark h-8 w-8 disabled:opacity-25" aria-label="Move later">
          <ArrowDown className="h-4 w-4" />
        </button>
      </div>
      <button type="button" onClick={() => onRemove(photo.id)} disabled={count <= 1} className="icon-btn-dark h-8 w-8 shrink-0 disabled:opacity-25" aria-label="Remove from video">
        <X className="h-4 w-4" />
      </button>
    </Reorder.Item>
  );
}

/**
 * Pick which photos go in the highlight video, in what order, with an optional caption on each.
 * `chosen` is the current list (automatic or by hand); `candidates` is everything that can be added.
 */
export default function PhotoChooser({ chosen, candidates, manual, captions, holds, onOrderChange, onCaption, onHold, onReset, onClose }) {
  const byId = useMemo(() => new Map(candidates.map((photo) => [photo.id, photo])), [candidates]);
  const [ids, setIds] = useState(() => chosen.map((photo) => photo.id));
  const [showAll, setShowAll] = useState(false);
  const inVideo = new Set(ids);
  const rest = candidates.filter((photo) => !inVideo.has(photo.id));
  const visibleRest = showAll ? rest : rest.slice(0, 60);

  const commit = (next) => {
    setIds(next);
    onOrderChange(next);
  };
  const move = (index, delta) => {
    const next = [...ids];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    commit(next);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-[75] flex flex-col bg-stone-950 text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Choose photos for the video"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="font-display text-xl font-semibold sm:text-2xl">Photos in your video</p>
          <p className="text-xs text-white/55">
            {formatCount(ids.length)} in order · {manual ? 'chosen by you' : 'picked automatically'} · drag or use the arrows to reorder
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {manual && (
            <button type="button" onClick={onReset} className="flex h-10 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-medium text-white/75 hover:bg-white/10 hover:text-white" title="Let the video pick photos again">
              <RotateCcw className="h-4 w-4" />
              <span className="hidden sm:inline">Automatic</span>
            </button>
          )}
          <button type="button" onClick={onClose} className="h-10 cursor-pointer rounded-full bg-white px-5 text-sm font-semibold text-stone-900">
            Done
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <section className="p-4 sm:p-6 lg:flex-1 lg:overflow-y-auto">
          <Reorder.Group axis="y" values={ids} onReorder={commit} className="mx-auto max-w-2xl space-y-2">
            {ids.map((id, index) => {
              const photo = byId.get(id);
              if (!photo) return null;
              return (
                <Row
                  key={id}
                  photo={photo}
                  index={index}
                  count={ids.length}
                  caption={captions.get(id)}
                  hold={holds.get(id)}
                  onCaption={onCaption}
                  onHold={onHold}
                  onMove={move}
                  onRemove={(removeId) => commit(ids.filter((item) => item !== removeId))}
                />
              );
            })}
          </Reorder.Group>
        </section>
        <aside className="border-t border-white/10 bg-stone-900/60 p-4 sm:p-6 lg:w-[26rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">Add photos ({formatCount(rest.length)})</h3>
          {rest.length ? (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-4">
              {visibleRest.map((photo) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => commit([...ids, photo.id])}
                  className="group relative aspect-square cursor-pointer overflow-hidden rounded-lg bg-white/5"
                  aria-label={`Add ${photo.title}`}
                  title="Add to the end"
                >
                  <FallbackImage sources={getThumbnailSources(photo, 200)} rotate={photo.rotate} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/40">
                    <Plus className="h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100" />
                  </span>
                  {photo.isVideo && <Film className="absolute bottom-1 right-1 h-3.5 w-3.5 drop-shadow" />}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-white/50">Every photo is already in the video.</p>
          )}
          {!showAll && rest.length > visibleRest.length && (
            <button type="button" onClick={() => setShowAll(true)} className="mt-3 h-10 w-full cursor-pointer rounded-full bg-white/10 text-sm font-medium hover:bg-white/15">
              Show all {formatCount(rest.length)}
            </button>
          )}
        </aside>
      </div>
    </motion.div>
  );
}
