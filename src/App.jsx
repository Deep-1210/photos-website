import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import Navbar from './components/Navbar.jsx';
import Hero from './components/Hero.jsx';
import RecentPhotos from './components/RecentPhotos.jsx';
import Albums from './components/Albums.jsx';
import People from './components/People.jsx';
import Gallery from './components/Gallery.jsx';
import About from './components/About.jsx';
import Footer from './components/Footer.jsx';
import Toast from './components/Toast.jsx';
import EditorBar from './components/EditorBar.jsx';
import SelectionBar from './components/SelectionBar.jsx';
import useDrivePhotos from './hooks/useDrivePhotos.js';
import useFavorites from './hooks/useFavorites.js';
import useTheme from './hooks/useTheme.js';
import useInstallPrompt from './hooks/useInstallPrompt.js';
import useDriveAuth from './hooks/useDriveAuth.js';
import { addNames, removeKey, renameKey, updateFilePeople } from './services/driveTagService.js';
import { runWithConcurrency } from './utils/async.js';
import { buildAlbums } from './utils/albumHelpers.js';
import { buildPeople, personKey, splitNames } from './utils/peopleHelpers.js';
import { getYearKey } from './utils/imageHelpers.js';
import { buildShareUrl, getUrlParam, setUrlParam } from './utils/shareHelpers.js';

// Code for overlays is only downloaded when first opened.
const Lightbox = lazy(() => import('./components/Lightbox.jsx'));
const Slideshow = lazy(() => import('./components/Slideshow.jsx'));
const QrDialog = lazy(() => import('./components/QrDialog.jsx'));
const PromptDialog = lazy(() => import('./components/PromptDialog.jsx'));

const RECENT_COUNT = 12;
const TOAST_MS = 2600;
const SAVE_CONCURRENCY = 3; // Drive edits in flight at once

const onlyImages = (list) => list.filter((photo) => !photo.isVideo);

/** Sort by date taken (or upload date), keeping undated items at the end. */
function sortByDate(photos, order) {
  const direction = order === 'newest' ? -1 : 1;
  return [...photos].sort((a, b) => {
    const timeA = a.displayDate?.getTime();
    const timeB = b.displayDate?.getTime();
    if (timeA == null && timeB == null) return 0;
    if (timeA == null) return 1;
    if (timeB == null) return -1;
    return (timeA - timeB) * direction;
  });
}

export default function App() {
  const { photos, status, error, loadedCount, retry, isRefreshing, refreshError, update, updatePhotoPeople } = useDrivePhotos();
  const auth = useDriveAuth();
  const { favoriteIds, toggleFavorite } = useFavorites();
  const { theme, toggleTheme } = useTheme();
  const { canInstall, promptInstall } = useInstallPrompt();

  const [query, setQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [galleryView, setGalleryView] = useState('all'); // 'all' | 'favorites'
  const [selectedYear, setSelectedYear] = useState('all');
  // The gallery can be narrowed to one album or one tagged person.
  const [collectionRef, setCollectionRef] = useState(null); // { kind: 'album' | 'person', id }
  // Overlays keep a snapshot of their list, so the open photo doesn't change if the gallery changes underneath.
  const [viewer, setViewer] = useState(null); // { photos, index }
  const [slideshow, setSlideshow] = useState(null); // { photos, index }
  const [qr, setQr] = useState(null); // { url, title, subtitle }
  const [toast, setToast] = useState(null);
  const [busyIds, setBusyIds] = useState(() => new Set()); // photos being saved to Drive
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [dialog, setDialog] = useState(null); // editor prompt: { kind, ... }
  const searchRef = useRef(null);
  const sharedLinkHandled = useRef(false);
  const deferredQuery = useDeferredValue(query);

  const showToast = useCallback((message) => setToast({ id: Date.now(), message }), []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (update?.added > 0) showToast(`${update.added} new ${update.added === 1 ? 'photo' : 'photos'} added`);
  }, [update, showToast]);

  useEffect(() => {
    if (refreshError) showToast('Couldn’t check for new photos — showing your saved copy');
  }, [refreshError, showToast]);

  // ---- Derived lists -------------------------------------------------------------------------
  const albums = useMemo(() => buildAlbums(photos), [photos]);
  const photoMap = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos]);
  const people = useMemo(() => buildPeople(photos), [photos]);
  const collection = useMemo(() => {
    if (!collectionRef) return null;
    const source = collectionRef.kind === 'album' ? albums : people;
    const match = source.find((item) => item.id === collectionRef.id);
    return match ? { ...match, kind: collectionRef.kind } : null;
  }, [collectionRef, albums, people]);
  const sortedPhotos = useMemo(() => sortByDate(photos, sortOrder), [photos, sortOrder]);
  const scopePhotos = useMemo(() => {
    if (!collection) return sortedPhotos;
    if (collection.kind === 'album') return sortedPhotos.filter((photo) => photo.albumId === collection.id);
    return sortedPhotos.filter((photo) => photo.peopleKeys?.includes(collection.id));
  }, [sortedPhotos, collection]);

  const countFavorites = (list) => list.reduce((count, photo) => count + (favoriteIds.has(photo.id) ? 1 : 0), 0);
  const libraryFavoritesCount = useMemo(() => countFavorites(photos), [photos, favoriteIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const scopeFavoritesCount = useMemo(() => countFavorites(scopePhotos), [scopePhotos, favoriteIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const viewPhotos = useMemo(
    () => (galleryView === 'favorites' ? scopePhotos.filter((photo) => favoriteIds.has(photo.id)) : scopePhotos),
    [scopePhotos, galleryView, favoriteIds],
  );

  const yearOptions = useMemo(() => {
    const counts = new Map();
    viewPhotos.forEach((photo) => {
      const key = getYearKey(photo);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return [...counts.entries()]
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => (a.year === 'undated' ? 1 : b.year === 'undated' ? -1 : Number(b.year) - Number(a.year)));
  }, [viewPhotos]);
  const activeYear = yearOptions.some((option) => option.year === selectedYear) ? selectedYear : 'all';

  // Client-side filtering — no extra API requests.
  const galleryPhotos = useMemo(() => {
    const byYear = activeYear === 'all' ? viewPhotos : viewPhotos.filter((photo) => getYearKey(photo) === activeYear);
    const terms = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return byYear;
    return byYear.filter((photo) => terms.every((term) => photo.searchText.includes(term)));
  }, [viewPhotos, activeYear, deferredQuery]);

  const recentPhotos = useMemo(() => photos.slice(0, RECENT_COUNT), [photos]);
  const gallerySlideshowPhotos = useMemo(() => onlyImages(galleryPhotos), [galleryPhotos]);

  // ---- Navigation helpers --------------------------------------------------------------------
  const scrollToGallery = useCallback(() => {
    requestAnimationFrame(() => document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, []);

  const openFromGallery = useCallback((index) => setViewer({ photos: galleryPhotos, index }), [galleryPhotos]);

  const openById = useCallback(
    (id) => {
      const index = photos.findIndex((photo) => photo.id === id);
      if (index !== -1) setViewer({ photos, index });
      return index !== -1;
    },
    [photos],
  );

  const openCollection = useCallback(
    (kind, id) => {
      setCollectionRef({ kind, id });
      setGalleryView('all');
      setSelectedYear('all');
      setQuery('');
      scrollToGallery();
    },
    [scrollToGallery],
  );
  const openAlbum = useCallback((id) => openCollection('album', id), [openCollection]);
  const openPerson = useCallback((id) => openCollection('person', id), [openCollection]);
  const openPersonFromViewer = useCallback(
    (id) => {
      setViewer(null);
      openPerson(id);
    },
    [openPerson],
  );

  const clearCollection = useCallback(() => {
    setCollectionRef(null);
    setSelectedYear('all');
  }, []);

  // Open shared links (?album=<id>, ?person=<name>, ?photo=<id>) once the photos have loaded.
  useEffect(() => {
    if (status !== 'success' || sharedLinkHandled.current) return;
    sharedLinkHandled.current = true;
    for (const [kind, list] of [['album', albums], ['person', people]]) {
      const sharedId = getUrlParam(kind);
      if (!sharedId) continue;
      if (list.some((item) => item.id === sharedId)) {
        setCollectionRef({ kind, id: sharedId });
        scrollToGallery();
      } else {
        setUrlParam(kind, null);
        showToast(`That ${kind} is no longer available`);
      }
    }
    const sharedPhoto = getUrlParam('photo');
    if (sharedPhoto && !openById(sharedPhoto)) {
      setUrlParam('photo', null);
      showToast('That photo is no longer available');
    }
  }, [status, albums, people, openById, showToast, scrollToGallery]);

  // Keep the address bar in step with the open album/person and photo, so it can be copied or bookmarked.
  const openPhotoId = viewer ? viewer.photos[viewer.index]?.id : null;
  useEffect(() => {
    if (status === 'success' && sharedLinkHandled.current) setUrlParam('photo', openPhotoId);
  }, [openPhotoId, status]);
  useEffect(() => {
    if (status !== 'success' || !sharedLinkHandled.current) return;
    setUrlParam('album', collection?.kind === 'album' ? collection.id : null);
    setUrlParam('person', collection?.kind === 'person' ? collection.id : null);
  }, [collection, status]);

  const surpriseMe = useCallback(() => {
    if (!photos.length) return;
    setViewer({ photos, index: Math.floor(Math.random() * photos.length) });
  }, [photos]);

  const closeViewer = useCallback(() => setViewer(null), []);
  const navigateViewer = useCallback((index) => setViewer((current) => (current ? { ...current, index } : current)), []);

  // The slideshow shows photos only; videos are skipped.
  const startSlideshowFromViewer = useCallback(
    (photoId) => {
      const list = onlyImages(viewer?.photos || photos);
      if (!list.length) return;
      setSlideshow({ photos: list, index: Math.max(0, list.findIndex((photo) => photo.id === photoId)) });
      setViewer(null);
    },
    [viewer, photos],
  );

  const startGallerySlideshow = useCallback(() => {
    if (gallerySlideshowPhotos.length) setSlideshow({ photos: gallerySlideshowPhotos, index: 0 });
  }, [gallerySlideshowPhotos]);

  const closeSlideshow = useCallback(() => setSlideshow(null), []);

  const focusSearch = useCallback(() => {
    scrollToGallery();
    searchRef.current?.focus({ preventScroll: true });
  }, [scrollToGallery]);

  const showFavorites = useCallback(() => {
    setGalleryView('favorites');
    scrollToGallery();
  }, [scrollToGallery]);

  const showQr = useCallback((details) => setQr(details), []);
  const closeQr = useCallback(() => setQr(null), []);
  const shareSite = useCallback(() => showQr({ url: buildShareUrl(), title: 'Memories', subtitle: 'Opens the photo album' }), [showQr]);
  const shareCollection = useCallback(() => {
    if (!collection) return;
    showQr({
      url: buildShareUrl({ [collection.kind]: collection.id }),
      title: collection.name,
      subtitle: collection.kind === 'person' ? `Opens photos of ${collection.name}` : 'Opens this album',
    });
  }, [collection, showQr]);

  const installApp = useCallback(async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') showToast('Memories is installed');
  }, [promptInstall, showToast]);

  // The viewer keeps its own list, but shows the latest version of each photo (e.g. after a tag edit).
  const viewerPhotos = useMemo(() => (viewer ? viewer.photos.map((photo) => photoMap.get(photo.id) || photo) : []), [viewer, photoMap]);
  const viewerImageCount = useMemo(() => onlyImages(viewerPhotos).length, [viewerPhotos]);

  // ---- Tag editing ---------------------------------------------------------------------------
  const markBusy = useCallback((ids, busy) => {
    setBusyIds((current) => {
      const next = new Set(current);
      ids.forEach((id) => (busy ? next.add(id) : next.delete(id)));
      return next;
    });
  }, []);

  /**
   * Save a people change to Drive for each photo, then update the site instantly.
   * `transform(currentNames) → newNames` is applied to each photo's latest description in Drive.
   */
  const applyPeopleChange = useCallback(
    async (ids, transform, describe) => {
      if (!ids.length) return true;
      let token;
      try {
        token = await auth.getToken();
      } catch (err) {
        showToast(err.message || 'Sign-in failed');
        return false;
      }
      markBusy(ids, true);
      const updates = new Map();
      const failures = [];
      let changedCount = 0;
      await runWithConcurrency(ids, SAVE_CONCURRENCY, async (id) => {
        try {
          const { people: names, changed } = await updateFilePeople(id, transform, token);
          if (changed) changedCount += 1;
          // Record the result even when unchanged, so the site matches what Drive actually has.
          updates.set(id, names);
        } catch (err) {
          failures.push(err);
        } finally {
          markBusy([id], false);
        }
      });
      updatePhotoPeople(updates);
      if (failures.length) {
        const reason = failures[0].message;
        showToast(failures.length === ids.length ? reason : `${ids.length - failures.length} saved, ${failures.length} failed — ${reason}`);
        if (failures.some((err) => err.code === 'expired' || err.code === 'scope')) auth.signOut();
        return false;
      }
      showToast(changedCount ? describe(changedCount) : 'Already up to date — nothing to change');
      return true;
    },
    [auth, markBusy, photoMap, showToast, updatePhotoPeople],
  );

  const plural = (count) => (count === 1 ? '1 photo' : `${count} photos`);
  const listNames = (names) => (names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(' and '));

  const addPeople = useCallback(
    (ids, names) => applyPeopleChange(ids, addNames(names), (count) => `Tagged ${listNames(names)} in ${plural(count)}`),
    [applyPeopleChange], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const removePeople = useCallback(
    (ids, key, name) => applyPeopleChange(ids, removeKey(key), (count) => `Removed ${name} from ${plural(count)}`),
    [applyPeopleChange], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const signIn = useCallback(async () => {
    try {
      await auth.signIn();
      showToast('Signed in — you can now edit people tags');
    } catch (err) {
      showToast(err.message || 'Sign-in failed');
    }
  }, [auth, showToast]);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  const signOut = useCallback(() => {
    auth.signOut();
    exitSelectMode();
    showToast('Signed out of editing');
  }, [auth, exitSelectMode, showToast]);

  const peopleNames = useMemo(() => people.map((person) => person.name), [people]);

  const editor = useMemo(
    () => ({
      enabled: auth.enabled,
      isSignedIn: auth.isSignedIn,
      signingIn: auth.signingIn,
      signIn,
      signOut,
      suggestions: peopleNames,
      busyIds,
      addPeople,
      removePeople,
    }),
    [auth.enabled, auth.isSignedIn, auth.signingIn, signIn, signOut, peopleNames, busyIds, addPeople, removePeople],
  );

  const toggleSelect = useCallback((id) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!selectMode) return undefined;
    const handleKey = (event) => event.key === 'Escape' && !dialog && exitSelectMode();
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectMode, dialog, exitSelectMode]);

  const selectedNames = useMemo(() => {
    const names = new Map();
    selectedIds.forEach((id) => photoMap.get(id)?.people?.forEach((name, i) => names.set(photoMap.get(id).peopleKeys[i], name)));
    return [...names.values()];
  }, [selectedIds, photoMap]);

  const dialogConfig = (() => {
    if (!dialog) return null;
    const ids = [...selectedIds];
    switch (dialog.kind) {
      case 'bulkAdd':
        return {
          title: `Tag ${plural(ids.length)}`,
          message: 'Separate several names with commas. Existing tags are kept.',
          label: 'People',
          placeholder: 'e.g. Ravi, Anita Shah',
          suggestions: peopleNames,
          confirmLabel: 'Add people',
          onConfirm: async (value) => {
            const names = splitNames(value);
            if (!names.length) return false;
            const ok = await addPeople(ids, names);
            if (ok) exitSelectMode();
            return ok;
          },
        };
      case 'bulkRemove':
        return {
          title: `Remove someone from ${plural(ids.length)}`,
          message: selectedNames.length ? `Tagged in your selection: ${selectedNames.join(', ')}` : 'No one is tagged in the selected photos.',
          label: 'Person to remove',
          placeholder: selectedNames[0] || 'Name',
          suggestions: selectedNames,
          confirmLabel: 'Remove',
          tone: 'danger',
          onConfirm: async (value) => {
            const ok = await removePeople(ids, personKey(value), value);
            if (ok) exitSelectMode();
            return ok;
          },
        };
      case 'rename': {
        const { person } = dialog;
        const targetIds = photos.filter((photo) => photo.peopleKeys?.includes(person.id)).map((photo) => photo.id);
        return {
          title: `Rename ${person.name}`,
          message: `Updates the tag on ${plural(targetIds.length)}. Renaming to someone who already exists merges the two.`,
          label: 'New name',
          initialValue: person.name,
          suggestions: peopleNames.filter((name) => name !== person.name),
          confirmLabel: 'Rename',
          onConfirm: async (value) => {
            const [newName] = splitNames(value);
            if (!newName || newName === person.name) return true;
            const ok = await applyPeopleChange(targetIds, renameKey(person.id, newName), (count) => `Renamed to ${newName} in ${plural(count)}`);
            if (ok) setCollectionRef({ kind: 'person', id: personKey(newName) });
            return ok;
          },
        };
      }
      case 'removePerson': {
        const { person } = dialog;
        const targetIds = photos.filter((photo) => photo.peopleKeys?.includes(person.id)).map((photo) => photo.id);
        return {
          title: `Remove ${person.name}?`,
          message: `This removes the “${person.name}” tag from ${plural(targetIds.length)}. The photos themselves are not deleted.`,
          withInput: false,
          confirmLabel: 'Remove tag',
          tone: 'danger',
          onConfirm: async () => {
            const ok = await removePeople(targetIds, person.id, person.name);
            if (ok) clearCollection();
            return ok;
          },
        };
      }
      default:
        return null;
    }
  })();

  return (
    <MotionConfig reducedMotion="user">
      <Navbar
        onSearchClick={focusSearch}
        onFavoritesClick={showFavorites}
        favoritesCount={libraryFavoritesCount}
        hasAlbums={albums.length > 0}
        hasPeople={people.length > 0}
        theme={theme}
        onToggleTheme={toggleTheme}
        canInstall={canInstall}
        onInstall={installApp}
      />
      <main>
        <Hero photos={photos} status={status} onExplore={scrollToGallery} onSurprise={surpriseMe} onOpenPhoto={openById} />
        <RecentPhotos photos={recentPhotos} status={status} onOpen={openById} />
        <Albums albums={albums} status={status} onOpenAlbum={openAlbum} />
        <People people={people} status={status} onOpenPerson={openPerson} />
        <Gallery
          photos={galleryPhotos}
          libraryCount={photos.length}
          scopeCount={scopePhotos.length}
          status={status}
          error={error}
          loadedCount={loadedCount}
          isRefreshing={isRefreshing}
          query={query}
          onQueryChange={setQuery}
          sortOrder={sortOrder}
          onToggleSort={() => setSortOrder((order) => (order === 'newest' ? 'oldest' : 'newest'))}
          onRetry={retry}
          onOpen={openFromGallery}
          onSlideshow={startGallerySlideshow}
          canSlideshow={gallerySlideshowPhotos.length > 0}
          onSurprise={surpriseMe}
          searchRef={searchRef}
          view={galleryView}
          onViewChange={setGalleryView}
          favoritesCount={scopeFavoritesCount}
          favoriteIds={favoriteIds}
          onToggleFavorite={toggleFavorite}
          collection={collection}
          onClearCollection={clearCollection}
          onShareCollection={shareCollection}
          yearOptions={yearOptions}
          activeYear={activeYear}
          onYearChange={setSelectedYear}
          canEdit={auth.isSignedIn}
          selectMode={selectMode}
          selectedIds={selectedIds}
          onToggleSelectMode={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
          onToggleSelect={toggleSelect}
          onRenamePerson={() => collection?.kind === 'person' && setDialog({ kind: 'rename', person: collection })}
          onRemovePerson={() => collection?.kind === 'person' && setDialog({ kind: 'removePerson', person: collection })}
        />
        <About photos={photos} />
      </main>
      <Footer onShareSite={shareSite} canInstall={canInstall} onInstall={installApp} editor={editor} />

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
              canSlideshow={viewerImageCount > 1}
              favoriteIds={favoriteIds}
              onToggleFavorite={toggleFavorite}
              onToast={showToast}
              onShowQr={showQr}
              onOpenPerson={openPersonFromViewer}
              editor={editor}
            />
          )}
        </AnimatePresence>
      </Suspense>
      {/* Separate boundaries, so loading one overlay never hides another that is already open. */}
      <Suspense fallback={null}>
        <AnimatePresence>
          {slideshow && slideshow.photos.length > 0 && (
            <Slideshow key="slideshow" photos={slideshow.photos} startIndex={slideshow.index} onClose={closeSlideshow} />
          )}
        </AnimatePresence>
      </Suspense>
      <Suspense fallback={null}>
        <AnimatePresence>{qr && <QrDialog key="qr" url={qr.url} title={qr.title} subtitle={qr.subtitle} onClose={closeQr} />}</AnimatePresence>
      </Suspense>

      <Suspense fallback={null}>
        <AnimatePresence>{dialogConfig && <PromptDialog key={dialog.kind} {...dialogConfig} onClose={() => setDialog(null)} />}</AnimatePresence>
      </Suspense>

      <AnimatePresence>{auth.isSignedIn && <EditorBar key="editor" user={auth.user} onSignOut={signOut} hidden={selectMode} />}</AnimatePresence>
      <AnimatePresence>
        {selectMode && (
          <SelectionBar
            key="selection"
            count={selectedIds.size}
            total={galleryPhotos.length}
            busy={busyIds.size > 0}
            onSelectAll={() => setSelectedIds(new Set(galleryPhotos.map((photo) => photo.id)))}
            onClear={() => setSelectedIds(new Set())}
            onAddPeople={() => setDialog({ kind: 'bulkAdd' })}
            onRemovePeople={() => setDialog({ kind: 'bulkRemove' })}
            onDone={exitSelectMode}
          />
        )}
      </AnimatePresence>

      <Toast toast={toast} />
    </MotionConfig>
  );
}
