import { lazy, Suspense, useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import Navbar from './components/Navbar.jsx';
import Hero from './components/Hero.jsx';
import RecentPhotos from './components/RecentPhotos.jsx';
import Gallery from './components/Gallery.jsx';
import About from './components/About.jsx';
import Footer from './components/Footer.jsx';
import useDrivePhotos from './hooks/useDrivePhotos.js';

// Viewer and slideshow code is only downloaded when first opened.
const Lightbox = lazy(() => import('./components/Lightbox.jsx'));
const Slideshow = lazy(() => import('./components/Slideshow.jsx'));

const RECENT_COUNT = 12;

export default function App() {
  const { photos, status, error, loadedCount, retry } = useDrivePhotos();
  const [query, setQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [viewer, setViewer] = useState(null); // { source: 'gallery' | 'all', index }
  const [slideshow, setSlideshow] = useState(null); // { source, index }
  const searchRef = useRef(null);
  const deferredQuery = useDeferredValue(query);

  // `photos` arrives newest-first from the service.
  const sortedPhotos = useMemo(() => (sortOrder === 'newest' ? photos : [...photos].reverse()), [photos, sortOrder]);

  // Client-side filename search — no extra API requests.
  const galleryPhotos = useMemo(() => {
    const terms = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return sortedPhotos;
    return sortedPhotos.filter((photo) => terms.every((term) => photo.searchText.includes(term)));
  }, [sortedPhotos, deferredQuery]);

  const recentPhotos = useMemo(() => photos.slice(0, RECENT_COUNT), [photos]);

  const listFor = useCallback((source) => (source === 'gallery' ? galleryPhotos : photos), [galleryPhotos, photos]);

  const openFromGallery = useCallback((index) => setViewer({ source: 'gallery', index }), []);

  const openById = useCallback(
    (id) => {
      const index = photos.findIndex((photo) => photo.id === id);
      if (index !== -1) setViewer({ source: 'all', index });
    },
    [photos],
  );

  const surpriseMe = useCallback(() => {
    if (!photos.length) return;
    setViewer({ source: 'all', index: Math.floor(Math.random() * photos.length) });
  }, [photos.length]);

  const closeViewer = useCallback(() => setViewer(null), []);
  const navigateViewer = useCallback((index) => setViewer((current) => (current ? { ...current, index } : current)), []);

  const startSlideshowFromViewer = useCallback(
    (index) => {
      setSlideshow({ source: viewer?.source || 'all', index });
      setViewer(null);
    },
    [viewer?.source],
  );

  const startGallerySlideshow = useCallback(() => {
    if (galleryPhotos.length) setSlideshow({ source: 'gallery', index: 0 });
  }, [galleryPhotos.length]);

  const closeSlideshow = useCallback(() => setSlideshow(null), []);

  const scrollToGallery = useCallback(() => {
    document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const focusSearch = useCallback(() => {
    scrollToGallery();
    searchRef.current?.focus({ preventScroll: true });
  }, [scrollToGallery]);

  const viewerPhotos = viewer ? listFor(viewer.source) : [];
  const slideshowPhotos = slideshow ? listFor(slideshow.source) : [];

  return (
    <MotionConfig reducedMotion="user">
      <Navbar onSearchClick={focusSearch} />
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
        />
        <About photos={photos} />
      </main>
      <Footer />

      <Suspense fallback={null}>
        <AnimatePresence>
          {viewer && viewerPhotos[viewer.index] && (
            <Lightbox
              key="lightbox"
              photos={viewerPhotos}
              index={viewer.index}
              onClose={closeViewer}
              onNavigate={navigateViewer}
              onStartSlideshow={startSlideshowFromViewer}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {slideshow && slideshowPhotos.length > 0 && (
            <Slideshow key="slideshow" photos={slideshowPhotos} startIndex={slideshow.index} onClose={closeSlideshow} />
          )}
        </AnimatePresence>
      </Suspense>
    </MotionConfig>
  );
}
