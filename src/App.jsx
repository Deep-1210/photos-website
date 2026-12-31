import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import Navbar from './components/Navbar.jsx';
import Hero from './components/Hero.jsx';
import RecentPhotos from './components/RecentPhotos.jsx';
import Gallery from './components/Gallery.jsx';
import About from './components/About.jsx';
import Footer from './components/Footer.jsx';
import Toast from './components/Toast.jsx';
import useDrivePhotos from './hooks/useDrivePhotos.js';
import useFavorites from './hooks/useFavorites.js';
import { getSharedPhotoId, setSharedPhotoId } from './utils/shareHelpers.js';

// Viewer and slideshow code is only downloaded when first opened.
const Lightbox = lazy(() => import('./components/Lightbox.jsx'));
const Slideshow = lazy(() => import('./components/Slideshow.jsx'));

const RECENT_COUNT = 12;
const TOAST_MS = 2400;

export default function App() {
  const { photos, status, error, loadedCount, retry } = useDrivePhotos();
  const { favoriteIds, toggleFavorite } = useFavorites();
  const [query, setQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [galleryView, setGalleryView] = useState('all'); // 'all' | 'favorites'
  // The viewer and slideshow keep a snapshot of their photo list, so the open photo
  // doesn't change if the gallery list changes underneath (e.g. un-favoriting in Favorites view).
  const [viewer, setViewer] = useState(null); // { photos, index }
  const [slideshow, setSlideshow] = useState(null); // { photos, index }
  const [toast, setToast] = useState(null);
  const searchRef = useRef(null);
  const sharedLinkHandled = useRef(false);
  const deferredQuery = useDeferredValue(query);

  const showToast = useCallback((message) => setToast({ id: Date.now(), message }), []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // `photos` arrives newest-first from the service.
  const sortedPhotos = useMemo(() => (sortOrder === 'newest' ? photos : [...photos].reverse()), [photos, sortOrder]);

  const favoritesCount = useMemo(() => photos.reduce((count, photo) => count + (favoriteIds.has(photo.id) ? 1 : 0), 0), [photos, favoriteIds]);

  // Client-side filtering — no extra API requests.
  const galleryPhotos = useMemo(() => {
    const base = galleryView === 'favorites' ? sortedPhotos.filter((photo) => favoriteIds.has(photo.id)) : sortedPhotos;
    const terms = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return base;
    return base.filter((photo) => terms.every((term) => photo.searchText.includes(term)));
  }, [sortedPhotos, galleryView, favoriteIds, deferredQuery]);

  const recentPhotos = useMemo(() => photos.slice(0, RECENT_COUNT), [photos]);

  const openFromGallery = useCallback((index) => setViewer({ photos: galleryPhotos, index }), [galleryPhotos]);

  const openById = useCallback(
    (id) => {
      const index = photos.findIndex((photo) => photo.id === id);
      if (index !== -1) setViewer({ photos, index });
      return index !== -1;
    },
    [photos],
  );

  // Open a shared link (?photo=<id>) once the photos have loaded.
  useEffect(() => {
    if (status !== 'success' || sharedLinkHandled.current) return;
    sharedLinkHandled.current = true;
    const sharedId = getSharedPhotoId();
    if (sharedId && !openById(sharedId)) {
      setSharedPhotoId(null);
      showToast('That photo is no longer available');
    }
  }, [status, openById, showToast]);

  // Keep the address bar pointing at the open photo, so it can be copied or bookmarked.
  const openPhotoId = viewer ? viewer.photos[viewer.index]?.id : null;
  useEffect(() => {
    if (status === 'success' && sharedLinkHandled.current) setSharedPhotoId(openPhotoId);
  }, [openPhotoId, status]);

  const surpriseMe = useCallback(() => {
    if (!photos.length) return;
    setViewer({ photos, index: Math.floor(Math.random() * photos.length) });
  }, [photos]);

  const closeViewer = useCallback(() => setViewer(null), []);
  const navigateViewer = useCallback((index) => setViewer((current) => (current ? { ...current, index } : current)), []);

  const startSlideshowFromViewer = useCallback(
    (index) => {
      setSlideshow({ photos: viewer?.photos || photos, index });
      setViewer(null);
    },
    [viewer, photos],
  );

  const startGallerySlideshow = useCallback(() => {
    if (galleryPhotos.length) setSlideshow({ photos: galleryPhotos, index: 0 });
  }, [galleryPhotos]);

  const closeSlideshow = useCallback(() => setSlideshow(null), []);

  const scrollToGallery = useCallback(() => {
    document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const focusSearch = useCallback(() => {
    scrollToGallery();
    searchRef.current?.focus({ preventScroll: true });
  }, [scrollToGallery]);

  const showFavorites = useCallback(() => {
    setGalleryView('favorites');
    scrollToGallery();
  }, [scrollToGallery]);

  return (
    <MotionConfig reducedMotion="user">
      <Navbar onSearchClick={focusSearch} onFavoritesClick={showFavorites} favoritesCount={favoritesCount} />
      <main>
        <Hero photos={photos} status={status} onExplore={scrollToGallery} onSurprise={surpriseMe} onOpenPhoto={openById} />
        <RecentPhotos photos={recentPhotos} status={status} onOpen={openById} />
        <Gallery
          photos={galleryPhotos}
          totalCount={photos.length}
          status={status}
          error={error}
          loadedCount={loadedCount}
          query={query}
          onQueryChange={setQuery}
          sortOrder={sortOrder}
          onToggleSort={() => setSortOrder((order) => (order === 'newest' ? 'oldest' : 'newest'))}
          onRetry={retry}
          onOpen={openFromGallery}
          onSlideshow={startGallerySlideshow}
          onSurprise={surpriseMe}
          searchRef={searchRef}
          view={galleryView}
          onViewChange={setGalleryView}
          favoritesCount={favoritesCount}
          favoriteIds={favoriteIds}
          onToggleFavorite={toggleFavorite}
        />
        <About photos={photos} />
      </main>
      <Footer />

      <Suspense fallback={null}>
        <AnimatePresence>
          {viewer && viewer.photos[viewer.index] && (
            <Lightbox
              key="lightbox"
              photos={viewer.photos}
              index={viewer.index}
              onClose={closeViewer}
              onNavigate={navigateViewer}
              onStartSlideshow={startSlideshowFromViewer}
              favoriteIds={favoriteIds}
              onToggleFavorite={toggleFavorite}
              onToast={showToast}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {slideshow && slideshow.photos.length > 0 && (
            <Slideshow key="slideshow" photos={slideshow.photos} startIndex={slideshow.index} onClose={closeSlideshow} />
          )}
        </AnimatePresence>
      </Suspense>

      <Toast toast={toast} />
    </MotionConfig>
  );
}
