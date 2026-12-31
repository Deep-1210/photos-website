import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpDown, Heart, Images, LoaderCircle, Play, Shuffle } from 'lucide-react';
import PhotoCard from './PhotoCard.jsx';
import SearchBar from './SearchBar.jsx';
import LoadingSkeleton from './LoadingSkeleton.jsx';
import { EmptyState, ErrorState, NoFavoritesState, NoResultsState, UnconfiguredState } from './StatusStates.jsx';
import useInfiniteScroll from '../hooks/useInfiniteScroll.js';
import { formatCount } from '../utils/imageHelpers.js';

const PAGE_SIZE = 30;
const FALLBACK_RATIO = 0.8;

function getColumnCount(width) {
  if (width < 640) return 2;
  if (width < 1024) return 3;
  if (width < 1440) return 4;
  return 5;
}

function useColumnCount() {
  const [count, setCount] = useState(() => (typeof window === 'undefined' ? 4 : getColumnCount(window.innerWidth)));
  useEffect(() => {
    let frame = 0;
    const handleResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setCount(getColumnCount(window.innerWidth)));
    };
    window.addEventListener('resize', handleResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', handleResize);
    };
  }, []);
  return count;
}

/** Place each photo in the currently shortest column; stable as more photos are appended. */
function distributeIntoColumns(photos, columnCount) {
  const columns = Array.from({ length: columnCount }, () => ({ items: [], height: 0 }));
  photos.forEach((photo, index) => {
    let target = columns[0];
    for (const column of columns) if (column.height < target.height) target = column;
    target.items.push({ photo, index });
    target.height += 1 / (photo.aspectRatio || FALLBACK_RATIO);
  });
  return columns;
}

export default function Gallery({
  photos,
  totalCount,
  status,
  error,
  loadedCount,
  query,
  onQueryChange,
  sortOrder,
  onToggleSort,
  onRetry,
  onOpen,
  onSlideshow,
  onSurprise,
  searchRef,
  view,
  onViewChange,
  favoritesCount,
  favoriteIds,
  onToggleFavorite,
}) {
  const columnCount = useColumnCount();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Start from the first page whenever the result set changes (search or sort).
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [photos]);

  const visiblePhotos = useMemo(() => photos.slice(0, visibleCount), [photos, visibleCount]);
  const columns = useMemo(() => distributeIntoColumns(visiblePhotos, columnCount), [visiblePhotos, columnCount]);
  const hasMore = visibleCount < photos.length;

  const loadMore = useCallback(() => {
    setVisibleCount((count) => Math.min(count + PAGE_SIZE, photos.length));
  }, [photos.length]);

  const sentinelRef = useInfiniteScroll({ onLoadMore: loadMore, hasMore, trigger: visibleCount });

  const isReady = status === 'success';
  const resultLabel = query ? `${formatCount(photos.length)} found` : '';

  let content;
  if (status === 'unconfigured') {
    content = <UnconfiguredState />;
  } else if (status === 'loading') {
    content = (
      <>
        <p className="mb-6 flex items-center gap-2 text-sm text-muted">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          {loadedCount > 0 ? `Gathering memories… ${formatCount(loadedCount)} found so far` : 'Gathering memories…'}
        </p>
        <LoadingSkeleton columns={columnCount} />
      </>
    );
  } else if (status === 'error') {
    content = <ErrorState error={error} onRetry={onRetry} />;
  } else if (totalCount === 0) {
    content = <EmptyState />;
  } else if (view === 'favorites' && favoritesCount === 0) {
    content = <NoFavoritesState onBrowseAll={() => onViewChange('all')} />;
  } else if (photos.length === 0) {
    content = <NoResultsState query={query} onClear={() => onQueryChange('')} />;
  } else {
    content = (
      <>
        <div className="flex items-start gap-3 sm:gap-4">
          {columns.map((column, colIndex) => (
            <div key={colIndex} className="flex min-w-0 flex-1 flex-col gap-3 sm:gap-4">
              {column.items.map(({ photo, index }) => (
                <motion.div
                  key={photo.id}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '0px 0px -40px 0px' }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                >
                  <PhotoCard
                    photo={photo}
                    index={index}
                    onOpen={onOpen}
                    priority={index < columnCount}
                    isFavorite={favoriteIds.has(photo.id)}
                    onToggleFavorite={onToggleFavorite}
                  />
                </motion.div>
              ))}
            </div>
          ))}
        </div>

        <div ref={sentinelRef} className="h-px" aria-hidden="true" />

        <div className="mt-12 flex flex-col items-center gap-4">
          <p className="text-sm text-muted">
            Showing {formatCount(visiblePhotos.length)} of {formatCount(photos.length)} photos
          </p>
          {hasMore && (
            <button type="button" onClick={loadMore} className="btn-ghost">
              Load more
            </button>
          )}
        </div>
      </>
    );
  }

  return (
    <section id="gallery" className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto max-w-[96rem] px-4 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7 }}
          className="mb-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between"
        >
          <div>
            <p className="eyebrow">The Gallery</p>
            <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">All Photos</h2>
            <p className="mt-3 max-w-md text-muted">
              {isReady && totalCount > 0 ? `${formatCount(totalCount)} photographs, gathered in one place.` : 'Every photograph, gathered in one place.'}
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchBar ref={searchRef} value={query} onChange={onQueryChange} resultCount={resultLabel} />
            <div className="flex gap-2">
              <button type="button" onClick={onToggleSort} disabled={!isReady || !totalCount} className="btn-ghost h-12 flex-1 sm:flex-none" title="Change sort order">
                <ArrowUpDown className="h-4 w-4" />
                {sortOrder === 'newest' ? 'Newest' : 'Oldest'}
              </button>
              <button type="button" onClick={onSurprise} disabled={!isReady || !totalCount} className="btn-ghost h-12 w-12 px-0" aria-label="Surprise me with a random photo" title="Surprise me">
                <Shuffle className="h-4 w-4" />
              </button>
              <button type="button" onClick={onSlideshow} disabled={!isReady || !photos.length} className="btn-primary h-12 flex-1 py-0 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none">
                <Play className="h-4 w-4" fill="currentColor" />
                Slideshow
              </button>
            </div>
          </div>
        </motion.div>

        {isReady && totalCount > 0 && (
          <div className="mb-8 inline-flex rounded-full border border-line bg-paper p-1 shadow-soft" role="tablist" aria-label="Gallery view">
            {[
              { key: 'all', label: 'All photos', icon: Images, count: totalCount },
              { key: 'favorites', label: 'Favorites', icon: Heart, count: favoritesCount },
            ].map(({ key, label, icon: Icon, count }) => {
              const selected = view === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onViewChange(key)}
                  className={`relative flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors duration-300 ${
                    selected ? 'text-white' : 'text-muted hover:text-ink'
                  }`}
                >
                  {selected && <motion.span layoutId="gallery-tab" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
                  <Icon className="relative h-4 w-4" fill={key === 'favorites' && selected ? 'currentColor' : 'none'} />
                  <span className="relative">{label}</span>
                  <span className={`relative rounded-full px-2 py-0.5 text-xs ${selected ? 'bg-white/15' : 'bg-sand'}`}>{formatCount(count)}</span>
                </button>
              );
            })}
          </div>
        )}

        {content}
      </div>
    </section>
  );
}
