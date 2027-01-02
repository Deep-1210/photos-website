import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowUpDown, BookHeart, BriefcaseBusiness, Cake, CalendarPlus, Clapperboard, Download, EyeOff, Heart, Images, LoaderCircle, Pencil, Play, QrCode, Shuffle, SquareCheckBig, Trash2 } from 'lucide-react';
import PhotoCard from './PhotoCard.jsx';
import DateScrubber from './DateScrubber.jsx';
import SearchBar from './SearchBar.jsx';
import SmartSearchToggle from './SmartSearchToggle.jsx';
import MoreMenu from './MoreMenu.jsx';
import LoadingSkeleton from './LoadingSkeleton.jsx';
import { EmptyState, ErrorState, NoFavoritesState, NoResultsState, UnconfiguredState } from './StatusStates.jsx';
import useInfiniteScroll from '../hooks/useInfiniteScroll.js';
import { formatCount, getMonthKey, getMonthLabel, getYearKey } from '../utils/imageHelpers.js';
import { formatDateRange, formatMediaCount } from '../i18n/format.js';
import { useT } from '../i18n/index.jsx';

const PAGE_SIZE = 30;
const FALLBACK_RATIO = 0.8;
const EASE = [0.22, 1, 0.36, 1];
// Cards glide to their new place when a search, filter or sort changes the layout.
const LAYOUT_TRANSITION = { layout: { duration: 0.55, ease: EASE } };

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

/** Place each item in the currently shortest column; stable as more items are appended. */
function distributeIntoColumns(items, columnCount) {
  const columns = Array.from({ length: columnCount }, () => ({ items: [], height: 0 }));
  items.forEach((item) => {
    let target = columns[0];
    for (const column of columns) if (column.height < target.height) target = column;
    target.items.push(item);
    target.height += 1 / (item.photo.aspectRatio || FALLBACK_RATIO);
  });
  return columns;
}

/** Split the (already date-sorted) visible photos into consecutive month groups. */
function groupByMonth(photos) {
  const groups = [];
  let current = null;
  photos.forEach((photo, index) => {
    const key = getMonthKey(photo);
    if (!current || current.key !== key) {
      current = { key, label: getMonthLabel(photo), items: [] };
      groups.push(current);
    }
    current.items.push({ photo, index });
  });
  return groups;
}

function Chip({ selected, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`shrink-0 cursor-pointer rounded-full border px-4 py-1.5 text-sm font-medium transition-all duration-300 ${
        selected ? 'border-ink bg-ink text-canvas' : 'border-line bg-paper text-muted hover:border-muted hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

export default function Gallery({
  photos,
  libraryCount,
  scopeCount,
  status,
  error,
  loadedCount,
  isRefreshing,
  query,
  onQueryChange,
  sortOrder,
  onToggleSort,
  onRetry,
  onOpen,
  onSlideshow,
  canSlideshow,
  onMakeVideo,
  canMakeVideo,
  onSurprise,
  searchRef,
  view,
  onViewChange,
  favoritesCount,
  favoriteIds,
  onToggleFavorite,
  collection, // an album or a person: { kind: 'album' | 'person', name, photoCount, videoCount, earliest, latest }
  onClearCollection,
  onShareCollection,
  yearOptions,
  activeYear,
  onYearChange,
  canEdit = false,
  selectMode = false,
  selectedIds,
  onToggleSelectMode,
  onToggleSelect,
  onRenamePerson,
  onRemovePerson,
  onDownload,
  hiddenCount = 0,
  smartSearch = null, // useSmartSearch() state, or null when unavailable
  smartMatched = 0, // photos added to the results by smart search
  moreActions = [], // extra actions for the gallery's "More" menu (photo book, live wall…)
  personHeader = null, // on a person's page: { birthday, anniversary, onStory, onEditDates }
}) {
  const t = useT();
  const columnCount = useColumnCount();
  // Photos already revealed don't fade in again when they move to another column.
  const revealedRef = useRef(new Set());
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Start from the first page whenever the result set changes (search, filters, sort).
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [photos]);

  const visiblePhotos = useMemo(() => photos.slice(0, visibleCount), [photos, visibleCount]);
  const monthCounts = useMemo(() => {
    const counts = new Map();
    photos.forEach((photo) => {
      const key = getMonthKey(photo);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [photos]);
  const groups = useMemo(
    () => groupByMonth(visiblePhotos).map((group) => ({ ...group, columns: distributeIntoColumns(group.items, columnCount) })),
    [visiblePhotos, columnCount, t.lang], // eslint-disable-line react-hooks/exhaustive-deps -- month labels follow the language
  );
  const hasMore = visibleCount < photos.length;

  // ---- Date scrubber: months in gallery order, the month at the top of the screen, and jumping.
  const sectionRef = useRef(null);
  const months = useMemo(() => {
    const list = [];
    photos.forEach((photo, index) => {
      const key = getMonthKey(photo);
      const last = list[list.length - 1];
      if (last && last.key === key) last.count += 1;
      else list.push({ key, label: getMonthLabel(photo), year: getYearKey(photo), start: index, count: 1 });
    });
    return list;
  }, [photos, t.lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const showScrubber = status === 'success' && months.length >= 3 && photos.length >= 40;
  const [scrub, setScrub] = useState({ visible: false, active: null });
  useEffect(() => {
    if (!showScrubber) {
      setScrub((current) => (current.visible ? { ...current, visible: false } : current));
      return undefined;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const section = sectionRef.current;
      if (!section) return;
      const rect = section.getBoundingClientRect();
      const visible = rect.top < window.innerHeight * 0.4 && rect.bottom > window.innerHeight * 0.6;
      let active = null;
      for (const element of section.querySelectorAll('[data-month]')) {
        if (element.getBoundingClientRect().top <= 150) active = element.dataset.month;
        else break;
      }
      setScrub((current) => {
        const next = { visible, active: active || current.active || months[0]?.key };
        return current.visible === next.visible && current.active === next.active ? current : next;
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [showScrubber, months]);

  const pendingJumpRef = useRef(null);
  const scrollToMonth = useCallback((key) => {
    const element = sectionRef.current?.querySelector(`[data-month="${CSS.escape(key)}"]`);
    if (!element) return false;
    const navOffset = window.innerWidth >= 1024 ? 80 : 64;
    window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - navOffset + 1, behavior: 'instant' });
    return true;
  }, []);
  const jumpToMonth = useCallback(
    (key) => {
      const month = months.find((item) => item.key === key);
      if (!month) return;
      const needed = Math.min(photos.length, month.start + PAGE_SIZE);
      if (needed > visibleCount) {
        // Render up to that month first; the effect below scrolls once it's there.
        pendingJumpRef.current = key;
        setVisibleCount(needed);
      } else scrollToMonth(key);
    },
    [months, photos.length, visibleCount, scrollToMonth],
  );

  const loadMore = useCallback(() => {
    setVisibleCount((count) => Math.min(count + PAGE_SIZE, photos.length));
  }, [photos.length]);

  const sentinelRef = useInfiniteScroll({ onLoadMore: loadMore, hasMore, trigger: visibleCount });

  useEffect(() => {
    const key = pendingJumpRef.current;
    if (key && scrollToMonth(key)) pendingJumpRef.current = null;
  }, [groups, scrollToMonth]);

  const isReady = status === 'success';
  const resultLabel = query ? t('{count} found', { count: formatCount(photos.length) }) : '';

  let content;
  if (status === 'unconfigured') {
    content = <UnconfiguredState />;
  } else if (status === 'loading') {
    content = (
      <>
        <p className="mb-6 flex items-center gap-2 text-sm text-muted">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          {loadedCount > 0 ? t('Gathering memories… {count} found so far', { count: formatCount(loadedCount) }) : t('Gathering memories…')}
        </p>
        <LoadingSkeleton columns={columnCount} />
      </>
    );
  } else if (status === 'error') {
    content = <ErrorState error={error} onRetry={onRetry} />;
  } else if (libraryCount === 0) {
    content = <EmptyState />;
  } else if (view === 'hidden' && hiddenCount === 0) {
    content = (
      <div className="mx-auto max-w-md py-16 text-center">
        <EyeOff className="mx-auto h-10 w-10 text-muted" strokeWidth={1.4} />
        <p className="mt-4 font-display text-2xl">No hidden photos</p>
        <p className="mt-2 text-sm text-muted">Photos you hide from the site will appear here, so you can bring them back.</p>
      </div>
    );
  } else if (view === 'favorites' && favoritesCount === 0) {
    content = <NoFavoritesState onBrowseAll={() => onViewChange('all')} />;
  } else if (photos.length === 0) {
    content = <NoResultsState query={query || 'these filters'} onClear={() => onQueryChange('')} />;
  } else {
    content = (
      <>
        <div className="space-y-10">
          {groups.map((group) => (
            <div key={group.key} data-month={group.key}>
              <div className="sticky top-16 z-10 -mx-4 mb-4 flex items-baseline gap-3 bg-canvas/90 px-4 py-3 backdrop-blur-md sm:-mx-8 sm:px-8 lg:top-20">
                <h3 className="font-display text-2xl font-semibold tracking-tight">{group.label}</h3>
                <span className="text-sm text-muted">{formatCount(monthCounts.get(group.key) || group.items.length)}</span>
              </div>
              <div className="flex items-start gap-3 sm:gap-4">
                {group.columns.map((column, colIndex) => (
                  <div key={colIndex} className="flex min-w-0 flex-1 flex-col gap-3 sm:gap-4">
                    {column.items.map(({ photo, index }, rowIndex) => (
                      <motion.div
                        key={photo.id}
                        layoutId={`gallery-${photo.id}`}
                        initial={revealedRef.current.has(photo.id) ? false : { opacity: 0, y: 32, scale: 0.97 }}
                        whileInView={{ opacity: 1, y: 0, scale: 1 }}
                        onViewportEnter={() => revealedRef.current.add(photo.id)}
                        viewport={{ once: true, margin: '0px 0px -40px 0px' }}
                        transition={{ duration: 0.7, ease: EASE, delay: rowIndex < 2 ? colIndex * 0.07 : (colIndex % 2) * 0.05, ...LAYOUT_TRANSITION }}
                      >
                        <PhotoCard
                          photo={photo}
                          index={index}
                          onOpen={onOpen}
                          priority={index < columnCount}
                          isFavorite={favoriteIds.has(photo.id)}
                          onToggleFavorite={onToggleFavorite}
                          selectMode={selectMode}
                          selected={selectMode && selectedIds.has(photo.id)}
                          onToggleSelect={onToggleSelect}
                        />
                      </motion.div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div ref={sentinelRef} className="h-px" aria-hidden="true" />

        <div className="mt-12 flex flex-col items-center gap-4">
          <p className="text-sm text-muted">
            Showing {formatCount(visiblePhotos.length)} of {formatCount(photos.length)}
          </p>
          {hasMore && (
            <button type="button" onClick={loadMore} className="btn-ghost">
              {t('Load more')}
            </button>
          )}
        </div>
      </>
    );
  }

  const kindLabel = collection?.kind === 'person' ? 'person' : 'album';
  const subtitle = collection
    ? [formatMediaCount(collection.photoCount, collection.videoCount), formatDateRange(collection.earliest, collection.latest)].filter(Boolean).join(' · ')
    : isReady && libraryCount > 0
      ? t('{count} memories, gathered in one place.', { count: formatCount(libraryCount) })
      : t('Every photograph, gathered in one place.');

  return (
    <section id="gallery" ref={sectionRef} className="scroll-mt-20 py-16 sm:py-24">
      <DateScrubber months={months} total={photos.length} activeKey={scrub.active} visible={showScrubber && scrub.visible} onJump={jumpToMonth} />
      <div className="mx-auto max-w-[96rem] px-4 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7 }}
          className={`mb-8 flex flex-col gap-6 ${collection?.kind === 'person' && personHeader ? '' : 'lg:flex-row lg:items-end lg:justify-between'}`}
        >
          <div className="min-w-0">
            {collection ? (
              <button type="button" onClick={onClearCollection} className="group inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.22em] text-accent">
                <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                {t('All photos')}
              </button>
            ) : (
              <p className="eyebrow">{t('The Gallery')}</p>
            )}
            <AnimatePresence mode="wait" initial={false}>
              <motion.h2
                key={collection ? `${collection.kind}-${collection.id}` : 'all'}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: EASE }}
                className="mt-3 truncate font-display text-4xl font-semibold tracking-tight sm:text-5xl"
              >
                {collection ? collection.name : t('All Photos')}
              </motion.h2>
            </AnimatePresence>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
              <span>{subtitle}</span>
              {isRefreshing && (
                <span className="inline-flex items-center gap-1.5 text-xs">
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                  {t('Checking for new photos…')}
                </span>
              )}
            </p>
            {collection?.kind === 'person' && personHeader && (personHeader.birthday || personHeader.anniversary) && (
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                {personHeader.birthday && (
                  <span className="inline-flex items-center gap-1.5">
                    <Cake className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    {t('Birthday: {date}', { date: personHeader.birthday })}
                  </span>
                )}
                {personHeader.anniversary && (
                  <span className="inline-flex items-center gap-1.5">
                    <BriefcaseBusiness className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    {t('Joined: {date}', { date: personHeader.anniversary })}
                  </span>
                )}
              </p>
            )}
            {collection?.kind === 'person' && personHeader && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={personHeader.onStory} className="btn-primary py-2" disabled={!isReady}>
                  <BookHeart className="h-3.5 w-3.5" />
                  {t('{name}’s story', { name: collection.name.split(/\s+/)[0] })}
                </button>
                {personHeader.onEditDates && (
                  <button type="button" onClick={personHeader.onEditDates} className="btn-ghost py-2">
                    <CalendarPlus className="h-3.5 w-3.5" />
                    {t('Birthday & anniversary')}
                  </button>
                )}
                {canEdit && (
                  <>
                    <button type="button" onClick={onRenamePerson} className="btn-ghost py-2">
                      <Pencil className="h-3.5 w-3.5" />
                      {t('Rename')}
                    </button>
                    <button type="button" onClick={onRemovePerson} className="btn-ghost py-2 hover:!border-red-300 hover:text-red-600">
                      <Trash2 className="h-3.5 w-3.5" />
                      {t('Remove tag')}
                    </button>
                  </>
                )}
              </div>
            )}
            {canEdit && collection?.kind === 'person' && !personHeader && (
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={onRenamePerson} className="btn-ghost py-2">
                  <Pencil className="h-3.5 w-3.5" />
                  {t('Rename')}
                </button>
                <button type="button" onClick={onRemovePerson} className="btn-ghost py-2 hover:!border-red-300 hover:text-red-600">
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('Remove tag')}
                </button>
              </div>
            )}
          </div>

          <div className="min-w-0">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchBar
              ref={searchRef}
              value={query}
              onChange={onQueryChange}
              resultCount={resultLabel}
              placeholder={smartSearch && smartSearch.status !== 'off' && smartSearch.status !== 'error' ? t('Search anything: beach, cake, dog…') : t('Search names, people, captions…')}
            />
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <button
                type="button"
                onClick={onToggleSelectMode}
                disabled={!isReady || !photos.length}
                aria-pressed={selectMode}
                className={`btn-ghost h-12 flex-1 sm:flex-none ${selectMode ? '!border-accent !bg-accent-soft' : ''}`}
                title={canEdit ? t('Select photos to download, tag or hide several at once') : t('Select photos to download several at once')}
              >
                <SquareCheckBig className="h-4 w-4" />
                {selectMode ? t('Selecting') : t('Select')}
              </button>
              <button type="button" onClick={onToggleSort} disabled={!isReady || !libraryCount} className="btn-ghost h-12 flex-1 sm:flex-none" title="Change sort order">
                <ArrowUpDown className="h-4 w-4" />
                {sortOrder === 'newest' ? t('Newest') : t('Oldest')}
              </button>
              <button
                type="button"
                onClick={onDownload}
                disabled={!isReady || !photos.length}
                className="btn-ghost h-12 w-12 shrink-0 px-0"
                aria-label={t('Download these photos as a zip')}
                title={t('Download all shown (zip)')}
              >
                <Download className="h-4 w-4" />
              </button>
              {collection ? (
                <button type="button" onClick={onShareCollection} className="btn-ghost h-12 w-12 shrink-0 px-0" aria-label={`Share this ${kindLabel}`} title={`Share ${kindLabel} (QR code)`}>
                  <QrCode className="h-4 w-4" />
                </button>
              ) : (
                <button type="button" onClick={onSurprise} disabled={!isReady || !libraryCount} className="btn-ghost h-12 w-12 shrink-0 px-0" aria-label="Surprise me with a random photo" title="Surprise me">
                  <Shuffle className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onMakeVideo}
                disabled={!isReady || !canMakeVideo}
                className="btn-ghost h-12 w-12 shrink-0 px-0 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label={t('Make a highlight video')}
                title={t('Make a highlight video')}
              >
                <Clapperboard className="h-4 w-4" />
              </button>
              {moreActions.length > 0 && <MoreMenu items={moreActions.map((item) => ({ ...item, label: t(item.label), hint: item.hint && t(item.hint) }))} label={t('More ways to enjoy these photos')} className="btn-ghost h-12 w-12 shrink-0 px-0" disabled={!isReady} />}
              <button type="button" onClick={onSlideshow} disabled={!isReady || !canSlideshow} className="btn-primary h-12 min-w-[9rem] flex-1 py-0 disabled:cursor-not-allowed disabled:opacity-50 sm:min-w-0 sm:flex-none">
                <Play className="h-4 w-4" fill="currentColor" />
                {t('Slideshow')}
              </button>
            </div>
          </div>
          {isReady && libraryCount > 0 && smartSearch && (
            <div className="mt-3 flex justify-start sm:justify-end">
              <SmartSearchToggle smart={smartSearch} matched={smartMatched} query={query} />
            </div>
          )}
          </div>
        </motion.div>

        {isReady && libraryCount > 0 && (
          <div className="mb-8 flex flex-col gap-4">
            <div className="inline-flex self-start rounded-full border border-line bg-paper p-1 shadow-soft" role="tablist" aria-label="Gallery view">
              {[
                { key: 'all', label: collection?.kind === 'album' ? t('All in album') : t('All photos'), icon: Images, count: scopeCount },
                { key: 'favorites', label: t('Favorites'), icon: Heart, count: favoritesCount },
                ...(canEdit && (hiddenCount > 0 || view === 'hidden') ? [{ key: 'hidden', label: t('Hidden'), icon: EyeOff, count: hiddenCount }] : []),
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
                      selected ? 'text-canvas' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {selected && <motion.span layoutId="gallery-tab" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
                    <Icon className="relative h-4 w-4" fill={key === 'favorites' && selected ? 'currentColor' : 'none'} />
                    <span className="relative">{label}</span>
                    <span className={`relative rounded-full px-2 py-0.5 text-xs ${selected ? 'bg-canvas/15' : 'bg-sand'}`}>{formatCount(count)}</span>
                  </button>
                );
              })}
            </div>

            {yearOptions.length > 1 && (
              <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter by year">
                <Chip selected={activeYear === 'all'} onClick={() => onYearChange('all')}>
                  {t('All years')}
                </Chip>
                {yearOptions.map(({ year, count }) => (
                  <Chip key={year} selected={activeYear === year} onClick={() => onYearChange(year)}>
                    {year === 'undated' ? t('Undated') : year}
                    <span className="ml-1.5 text-xs opacity-60">{formatCount(count)}</span>
                  </Chip>
                ))}
              </div>
            )}
          </div>
        )}

        {content}
      </div>
    </section>
  );
}
