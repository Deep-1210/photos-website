import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { BookOpen, CalendarDays, CircleHelp, LayoutGrid, Puzzle, Route, Tv } from 'lucide-react';
import Navbar from './components/Navbar.jsx';
import Hero from './components/Hero.jsx';
import RecentPhotos from './components/RecentPhotos.jsx';
import Albums from './components/Albums.jsx';
import People from './components/People.jsx';
import OnThisDay from './components/OnThisDay.jsx';
import YearsStrip from './components/YearsStrip.jsx';
import { buildYears } from './utils/yearReview.js';
import Places from './components/Places.jsx';
import PhotoFlight from './components/PhotoFlight.jsx';
import DownloadPanel from './components/DownloadPanel.jsx';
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
import useSmartSearch from './hooks/useSmartSearch.js';
import { saveCopyToDrive } from './uploads/saveCopy.js';
import { composeDescription } from './utils/descriptionHelpers.js';
import { buildStops } from './utils/tripStops.js';
import { addNames, removeKey, renameKey, rotateBy, setCaption, setCover, setFeatured, setHidden, updateDescriptionText, updateFileMeta } from './services/driveTagService.js';
import { cacheFolderText, fetchFolderText, readCachedFolderText } from './services/peopleDatesService.js';
import CelebrationBanner from './components/CelebrationBanner.jsx';
import { calendarEvents, formatDayMonth, parsePeopleDates, upcomingCelebrations, withPersonDates } from './utils/peopleDates.js';
import { getDriveConfig, getUploadFolder } from './services/googleDriveService.js';
import { getClientId } from './services/driveAuth.js';
import GuestUploadCta from './components/GuestUploadCta.jsx';
import { runWithConcurrency } from './utils/async.js';
import { buildAlbums } from './utils/albumHelpers.js';
import { buildPeople, personKey, splitNames } from './utils/peopleHelpers.js';
import { formatBytes, formatMediaCount, getYearKey } from './utils/imageHelpers.js';
import { buildOnThisDay } from './utils/memoriesHelpers.js';
import { canStreamToDisk, IN_MEMORY_WARNING_BYTES, pickZipDestination } from './utils/zipPicker.js';
import { findVisibleThumb, fitRect, getViewerStage, prefersReducedMotion, rememberClickedThumb, takeClickedThumb } from './utils/flightHelpers.js';
import { buildShareUrl, getUrlParam, setUrlParam } from './utils/shareHelpers.js';

// Code for overlays is only downloaded when first opened.
const Lightbox = lazy(() => import('./components/Lightbox.jsx'));
const Slideshow = lazy(() => import('./components/Slideshow.jsx'));
const HighlightMaker = lazy(() => import('./components/HighlightMaker.jsx'));
const CollageMaker = lazy(() => import('./components/CollageMaker.jsx'));
const YearInReview = lazy(() => import('./components/YearInReview.jsx'));
const CleanUp = lazy(() => import('./components/CleanUp.jsx'));
const FaceSuggestions = lazy(() => import('./components/FaceSuggestions.jsx'));
const QrDialog = lazy(() => import('./components/QrDialog.jsx'));
const PromptDialog = lazy(() => import('./components/PromptDialog.jsx'));
const BulkEditDialog = lazy(() => import('./components/BulkEditDialog.jsx'));
const PhotoBook = lazy(() => import('./components/PhotoBook.jsx'));
const GreetingCard = lazy(() => import('./components/GreetingCard.jsx'));
const ThenAndNow = lazy(() => import('./components/ThenAndNow.jsx'));
const EventWall = lazy(() => import('./components/EventWall.jsx'));
const PhotoEditor = lazy(() => import('./components/PhotoEditor.jsx'));
const TripReplay = lazy(() => import('./components/TripReplay.jsx'));
const PeopleQuiz = lazy(() => import('./components/PeopleQuiz.jsx'));
const PhotoPuzzle = lazy(() => import('./components/PhotoPuzzle.jsx'));
const PhotoCalendar = lazy(() => import('./components/PhotoCalendar.jsx'));
const PhotoPoster = lazy(() => import('./components/PhotoPoster.jsx'));
const PersonStory = lazy(() => import('./components/PersonStory.jsx'));
const PeopleDatesDialog = lazy(() => import('./components/PeopleDatesDialog.jsx'));
const ShortcutsHelp = lazy(() => import('./components/ShortcutsHelp.jsx'));

const RECENT_COUNT = 12;
const TOAST_MS = 2600;
const SAVE_CONCURRENCY = 3; // Drive edits in flight at once

const onlyImages = (list) => list.filter((photo) => !photo.isVideo);
const zipName = (label) => `${String(label || 'Memories').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Memories'}.zip`;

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
  const { photos: allPhotos, tracks, status, error, loadedCount, retry, isRefreshing, refreshError, update, applyEdits } = useDrivePhotos();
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
  const [videoMaker, setVideoMaker] = useState(null); // { photos, title }
  const [collage, setCollage] = useState(null); // { photos, title }
  const [yearStory, setYearStory] = useState(null); // a year number
  const [editorTool, setEditorTool] = useState(null); // 'cleanup' | 'faces'
  const [creative, setCreative] = useState(null); // { kind: 'book' | 'card' | 'compare' | 'wall' | 'trip' | 'edit' | 'quiz' | 'puzzle' | 'calendar' | 'poster' | 'story', photos, title, photo, person }
  const [folderText, setFolderText] = useState(readCachedFolderText); // the main folder's description: birthdays and work anniversaries
  const [datesFor, setDatesFor] = useState(null); // person whose dates are being edited
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [bulk, setBulk] = useState(null); // editor dialog for many photos: { kind: 'caption' | 'date', photos }
  const [qr, setQr] = useState(null); // { url, title, subtitle }
  const [toast, setToast] = useState(null);
  const [busyIds, setBusyIds] = useState(() => new Set()); // photos being saved to Drive
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [dialog, setDialog] = useState(null); // editor prompt: { kind, ... }
  const [flight, setFlight] = useState(null); // photo flying between a card and the viewer
  const [download, setDownload] = useState(null); // zip download progress
  const downloadAbortRef = useRef(null);
  const clickedThumbRef = useRef(null);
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

  // Remember which thumbnail was clicked, so the viewer can grow out of it.
  useEffect(() => {
    const handleClick = (event) => rememberClickedThumb(clickedThumbRef, event);
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, []);

  // ---- Derived lists -------------------------------------------------------------------------
  const canEdit = auth.isSignedIn;
  // Hidden photos are left out everywhere; editors can find them in the gallery's Hidden tab.
  const photos = useMemo(() => allPhotos.filter((photo) => !photo.hidden), [allPhotos]);
  const smartSearch = useSmartSearch(allPhotos, deferredQuery);
  const albums = useMemo(() => buildAlbums(photos), [photos]);
  const photoMap = useMemo(() => new Map(allPhotos.map((photo) => [photo.id, photo])), [allPhotos]);
  const onThisDay = useMemo(() => buildOnThisDay(photos), [photos]);
  const years = useMemo(() => buildYears(photos, favoriteIds), [photos, favoriteIds]);
  // Found by the latest Drive scan; re-read whenever the library changes.
  const uploadFolder = useMemo(() => (status === 'success' && getClientId() ? getUploadFolder() : null), [status, allPhotos]); // eslint-disable-line react-hooks/exhaustive-deps
  const uploadPhotos = useCallback(async () => {
    try {
      const { openGuestUploader } = await import('./uploads/guestUpload.js');
      const count = await openGuestUploader({ folder: uploadFolder, apiKey: getDriveConfig().apiKey });
      if (count) {
        showToast(`Thank you! ${count === 1 ? '1 photo' : `${count} photos`} added. They appear in a moment.`);
        setTimeout(retry, 4000); // give Drive a moment to make thumbnails
      }
    } catch (err) {
      showToast(err.message || 'Upload failed');
    }
  }, [uploadFolder, showToast, retry]);
  const placePhotos = useMemo(() => photos.filter((photo) => photo.location), [photos]);
  const people = useMemo(() => buildPeople(photos), [photos]);
  const personNames = useMemo(() => new Map(people.map((person) => [person.id, person.name])), [people]);
  const peopleDates = useMemo(() => parsePeopleDates(folderText), [folderText]);
  /** A person's photos, best first: favourites, then featured, then newest. */
  const photosOfPerson = useCallback(
    (id) =>
      photos
        .filter((photo) => !photo.isVideo && photo.peopleKeys?.includes(id))
        .sort((a, b) => Number(favoriteIds.has(b.id)) - Number(favoriteIds.has(a.id)) || Number(!!b.featured) - Number(!!a.featured) || (b.displayDate?.getTime() || 0) - (a.displayDate?.getTime() || 0)),
    [photos, favoriteIds],
  );
  const celebrations = useMemo(
    () =>
      upcomingCelebrations(peopleDates, { days: 7, names: personNames }).map((item) => {
        const list = photosOfPerson(item.personId);
        return { ...item, photos: list.slice(0, 3), photoCount: list.length };
      }),
    [peopleDates, personNames, photosOfPerson],
  );
  const collection = useMemo(() => {
    if (!collectionRef) return null;
    const source = collectionRef.kind === 'album' ? albums : people;
    const match = source.find((item) => item.id === collectionRef.id);
    return match ? { ...match, kind: collectionRef.kind } : null;
  }, [collectionRef, albums, people]);
  const sortedAll = useMemo(() => sortByDate(allPhotos, sortOrder), [allPhotos, sortOrder]);
  const inCollection = useCallback(
    (photo) => !collection || (collection.kind === 'album' ? photo.albumId === collection.id : photo.peopleKeys?.includes(collection.id)),
    [collection],
  );
  const scopePhotos = useMemo(() => sortedAll.filter((photo) => !photo.hidden && inCollection(photo)), [sortedAll, inCollection]);
  const hiddenScope = useMemo(() => (canEdit ? sortedAll.filter((photo) => photo.hidden && inCollection(photo)) : []), [sortedAll, inCollection, canEdit]);
  const activeView = galleryView === 'hidden' && !canEdit ? 'all' : galleryView;

  const countFavorites = (list) => list.reduce((count, photo) => count + (favoriteIds.has(photo.id) ? 1 : 0), 0);
  const libraryFavoritesCount = useMemo(() => countFavorites(photos), [photos, favoriteIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const scopeFavoritesCount = useMemo(() => countFavorites(scopePhotos), [scopePhotos, favoriteIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const viewPhotos = useMemo(() => {
    if (activeView === 'favorites') return scopePhotos.filter((photo) => favoriteIds.has(photo.id));
    if (activeView === 'hidden') return hiddenScope;
    return scopePhotos;
  }, [scopePhotos, hiddenScope, activeView, favoriteIds]);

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

  // Client-side filtering — no extra API requests. Smart search adds photos that match by what's in them,
  // after the ones whose name, people or caption match.
  const smartScores = smartSearch.scores;
  const { galleryPhotos, smartMatched } = useMemo(() => {
    const byYear = activeYear === 'all' ? viewPhotos : viewPhotos.filter((photo) => getYearKey(photo) === activeYear);
    const terms = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return { galleryPhotos: byYear, smartMatched: 0 };
    const byText = byYear.filter((photo) => terms.every((term) => photo.searchText.includes(term)));
    if (!smartScores?.size) return { galleryPhotos: byText, smartMatched: 0 };
    const found = new Set(byText.map((photo) => photo.id));
    const extra = byYear.filter((photo) => !found.has(photo.id) && smartScores.has(photo.id)).sort((a, b) => smartScores.get(b.id) - smartScores.get(a.id));
    return { galleryPhotos: [...byText, ...extra], smartMatched: extra.length };
  }, [viewPhotos, activeYear, deferredQuery, smartScores]);

  const recentPhotos = useMemo(() => photos.slice(0, RECENT_COUNT), [photos]);
  const gallerySlideshowPhotos = useMemo(() => onlyImages(galleryPhotos), [galleryPhotos]);

  // ---- Navigation helpers --------------------------------------------------------------------
  const scrollToGallery = useCallback(() => {
    requestAnimationFrame(() => document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, []);

  /** Open the viewer; if a thumbnail of the photo was just clicked, the photo grows out of it. */
  const openViewer = useCallback((list, index) => {
    const photo = list[index];
    if (!photo) return;
    setViewer({ photos: list, index });
    const thumb = !photo.isVideo && !prefersReducedMotion() ? takeClickedThumb(clickedThumbRef, photo.id) : null;
    if (thumb) {
      setFlight({ key: Date.now(), phase: 'open', src: thumb.src, from: thumb.rect, radius: thumb.radius, ratio: photo.aspectRatio || thumb.rect.width / thumb.rect.height, rotate: photo.rotate || 0 });
    }
  }, []);

  const openFromGallery = useCallback((index) => openViewer(galleryPhotos, index), [galleryPhotos, openViewer]);
  const openPhotoList = useCallback((list, index = 0) => openViewer(list, index), [openViewer]);

  const openById = useCallback(
    (id) => {
      const index = photos.findIndex((photo) => photo.id === id);
      if (index !== -1) openViewer(photos, index);
      return index !== -1;
    },
    [photos, openViewer],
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
    openViewer(photos, Math.floor(Math.random() * photos.length));
  }, [photos, openViewer]);
  const navigateViewer = useCallback((index) => setViewer((current) => (current ? { ...current, index } : current)), []);

  // The slideshow shows photos only; videos are skipped.
  const startSlideshowFromViewer = useCallback(
    (photoId) => {
      const list = onlyImages(viewer?.photos || photos);
      if (!list.length) return;
      setSlideshow({ photos: list, index: Math.max(0, list.findIndex((photo) => photo.id === photoId)), title: null });
      setViewer(null);
    },
    [viewer, photos],
  );

  const startGallerySlideshow = useCallback(() => {
    if (!gallerySlideshowPhotos.length) return;
    const title = collection?.name || (activeView === 'favorites' ? 'Favorites' : null);
    setSlideshow({ photos: gallerySlideshowPhotos, index: 0, title });
  }, [gallerySlideshowPhotos, collection, activeView]);

  const playAlbum = useCallback(
    (id) => {
      const album = albums.find((item) => item.id === id);
      const list = onlyImages(sortByDate(photos.filter((photo) => photo.albumId === id), 'oldest'));
      if (album && list.length) setSlideshow({ photos: list, index: 0, title: album.name });
    },
    [albums, photos],
  );

  const closeSlideshow = useCallback(() => setSlideshow(null), []);

  const startVideo = useCallback((list, title) => {
    // Videos come along too: the studio can use them as clips.
    if (onlyImages(list).length >= 2) setVideoMaker({ photos: list, title });
  }, []);
  const closeVideo = useCallback(() => setVideoMaker(null), []);
  const closeCollage = useCallback(() => setCollage(null), []);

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

  /** Close the viewer; if the photo's card is on screen, the photo shrinks back into it. */
  const closeViewer = useCallback(
    ({ zoomed = false } = {}) => {
      const photo = viewer ? viewerPhotos[viewer.index] : null;
      const stage = getViewerStage();
      if (photo && stage && !photo.isVideo && !zoomed && !prefersReducedMotion()) {
        const thumb = findVisibleThumb(photo.id);
        if (thumb) {
          const ratio = photo.aspectRatio || thumb.rect.width / thumb.rect.height;
          const from = fitRect(stage.getBoundingClientRect(), ratio);
          stage.style.opacity = '0'; // the flying copy takes its place
          setFlight({ key: Date.now(), phase: 'close', src: thumb.src, from, to: thumb.rect, radius: thumb.radius, ratio, rotate: photo.rotate || 0 });
        }
      }
      setViewer(null);
    },
    [viewer, viewerPhotos],
  );

  // ---- Tag editing ---------------------------------------------------------------------------
  const markBusy = useCallback((ids, busy) => {
    setBusyIds((current) => {
      const next = new Set(current);
      ids.forEach((id) => (busy ? next.add(id) : next.delete(id)));
      return next;
    });
  }, []);

  /**
   * Save a change to each photo's description in Drive, then update the site instantly.
   * `transform(meta) → meta` is applied to each photo's latest { caption, people, hidden } in Drive.
   */
  const applyMetaChange = useCallback(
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
          const { meta, changed } = await updateFileMeta(id, transform, token);
          if (changed) changedCount += 1;
          // Record the result even when unchanged, so the site matches what Drive actually has.
          updates.set(id, meta);
        } catch (err) {
          failures.push(err);
        } finally {
          markBusy([id], false);
        }
      });
      applyEdits(updates);
      if (failures.length) {
        const reason = failures[0].message;
        showToast(failures.length === ids.length ? reason : `${ids.length - failures.length} saved, ${failures.length} failed — ${reason}`);
        if (failures.some((err) => err.code === 'expired' || err.code === 'scope')) auth.signOut();
        return false;
      }
      showToast(changedCount ? describe(changedCount) : 'Already up to date — nothing to change');
      return true;
    },
    [auth, markBusy, showToast, applyEdits],
  );

  const plural = (count) => (count === 1 ? '1 photo' : `${count} photos`);
  const listNames = (names) => (names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(' and '));

  const addPeople = useCallback(
    (ids, names) => applyMetaChange(ids, addNames(names), (count) => `Tagged ${listNames(names)} in ${plural(count)}`),
    [applyMetaChange], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const removePeople = useCallback(
    (ids, key, name) => applyMetaChange(ids, removeKey(key), (count) => `Removed ${name} from ${plural(count)}`),
    [applyMetaChange], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const saveCaption = useCallback(
    (id, text) => applyMetaChange([id], setCaption(text), () => (text.trim() ? 'Caption saved' : 'Caption removed')),
    [applyMetaChange],
  );
  const setPhotosHidden = useCallback(
    (ids, hidden) => applyMetaChange(ids, setHidden(hidden), (count) => (hidden ? `Hidden ${plural(count)} from the site` : `${plural(count)} back on the site`)),
    [applyMetaChange], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const rotatePhotos = useCallback(
    (ids, degrees) => applyMetaChange(ids, rotateBy(degrees), (count) => `Turned ${plural(count)} ${degrees > 0 ? 'right' : 'left'}`),
    [applyMetaChange], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const setPhotosFeatured = useCallback(
    (ids, featured) =>
      applyMetaChange(ids, setFeatured(featured), (count) => (featured ? `Featured ${plural(count)} on the home page` : `${plural(count)} no longer featured`)),
    [applyMetaChange], // eslint-disable-line react-hooks/exhaustive-deps
  );
  /** One cover per album: choosing a new one clears the old. */
  const setAlbumCover = useCallback(
    async (photo, on = true) => {
      if (!photo.albumId) return false;
      if (!on) return applyMetaChange([photo.id], setCover(false), () => `${photo.albumName} uses its newest photo as the cover again`);
      const previous = allPhotos.filter((item) => item.albumId === photo.albumId && item.cover && item.id !== photo.id).map((item) => item.id);
      if (previous.length && !(await applyMetaChange(previous, setCover(false), () => 'Old cover cleared'))) return false;
      return applyMetaChange([photo.id], setCover(true), () => `New cover for ${photo.albumName}`);
    },
    [applyMetaChange, allPhotos],
  );

  const signIn = useCallback(async () => {
    try {
      await auth.signIn();
      showToast('Signed in — you can now edit tags, captions and hidden photos');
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

  /** An edited photo saved as a new file next to the original, keeping its caption, people and date. */
  const saveEditedCopy = useCallback(
    async (photo, blob, { fileName, hideOriginal }) => {
      const { apiKey, folderId } = getDriveConfig();
      const pad = (n) => String(n).padStart(2, '0');
      const when = photo.displayDate;
      const date = photo.dateSetting || (when ? `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())} ${pad(when.getHours())}:${pad(when.getMinutes())}` : '');
      try {
        const saved = await saveCopyToDrive({
          blob,
          fileName,
          folder: { id: photo.parentId || folderId, name: photo.albumName || 'your photos folder' },
          description: composeDescription({ caption: photo.caption, people: photo.people, date }),
          apiKey,
        });
        if (!saved) return false;
        if (hideOriginal) await setPhotosHidden([photo.id], true);
        showToast(`Saved “${saved.name}” to Google Drive. It appears in a moment.`);
        setTimeout(retry, 3000); // give Drive a moment to make the thumbnail
        return true;
      } catch (err) {
        showToast(err.message || 'The copy couldn’t be saved to Google Drive.');
        return false;
      }
    },
    [setPhotosHidden, showToast, retry],
  );
  const creativeTools = useMemo(
    () => ({
      editPhoto: (photo) => setCreative({ kind: 'edit', photo }),
      makeCard: (photo) => setCreative({ kind: 'card', photos: [photo] }),
    }),
    [],
  );
  const editDate = useCallback((photo) => setBulk({ kind: 'date', photos: [photo] }), []);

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
      setCaption: saveCaption,
      setHidden: setPhotosHidden,
      rotate: rotatePhotos,
      setFeatured: setPhotosFeatured,
      setAlbumCover,
      editDate,
      tools: creativeTools,
    }),
    [auth.enabled, auth.isSignedIn, auth.signingIn, signIn, signOut, peopleNames, busyIds, addPeople, removePeople, saveCaption, setPhotosHidden, rotatePhotos, setPhotosFeatured, setAlbumCover, editDate, creativeTools],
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

  // ---- Zip downloads -------------------------------------------------------------------------
  const startDownload = useCallback(
    async (items, label) => {
      const fileName = zipName(label);
      let handle = null;
      try {
        handle = await pickZipDestination(fileName); // must happen straight after the click
      } catch (err) {
        if (err.name === 'AbortError') return;
        handle = null;
      }
      const controller = new AbortController();
      downloadAbortRef.current = controller;
      setDownload({ label, done: 0, total: items.length, failed: 0, status: 'running' });
      try {
        const { downloadAsZip } = await import('./utils/zipDownload.js');
        const { failed } = await downloadAsZip({
          items,
          fileName,
          apiKey: getDriveConfig().apiKey,
          handle,
          signal: controller.signal,
          onProgress: (progress) => setDownload((current) => current && { ...current, ...progress, status: progress.done >= progress.total ? 'saving' : 'running' }),
        });
        setDownload((current) => current && { ...current, failed, status: 'done' });
      } catch (err) {
        if (err.name === 'AbortError') {
          setDownload(null);
          showToast('Download cancelled');
        } else {
          setDownload((current) => current && { ...current, status: 'error', message: err.message });
        }
      } finally {
        if (downloadAbortRef.current === controller) downloadAbortRef.current = null;
      }
    },
    [showToast],
  );

  const requestDownload = useCallback(
    (items, label) => {
      if (!items.length) return;
      if (download && (download.status === 'running' || download.status === 'saving')) {
        showToast('A download is already in progress');
        return;
      }
      setDialog({ kind: 'download', items, label });
    },
    [download, showToast],
  );

  const galleryLabel = collection?.name || (activeView === 'favorites' ? 'Favorites' : activeView === 'hidden' ? 'Hidden photos' : 'Memories');
  const selectedPhotos = useMemo(() => galleryPhotos.filter((photo) => selectedIds.has(photo.id)), [galleryPhotos, selectedIds]);
  const galleryTitle = galleryLabel === 'Hidden photos' ? 'Memories' : galleryLabel;
  const galleryHasTrip = useMemo(() => buildStops(galleryPhotos).length >= 2, [galleryPhotos]);
  const galleryMore = useMemo(
    () => [
      { key: 'book', label: 'Photo book (PDF)', icon: BookOpen, onClick: () => setCreative({ kind: 'book', photos: gallerySlideshowPhotos, title: galleryTitle }), disabled: !gallerySlideshowPhotos.length },
      { key: 'calendar', label: 'Photo calendar', icon: CalendarDays, onClick: () => setCreative({ kind: 'calendar', photos: gallerySlideshowPhotos, title: galleryTitle }), disabled: !gallerySlideshowPhotos.length },
      { key: 'poster', label: 'Poster', icon: LayoutGrid, onClick: () => setCreative({ kind: 'poster', photos: gallerySlideshowPhotos, title: galleryTitle }), disabled: !gallerySlideshowPhotos.length, hint: 'One big print packed with photos' },
      { key: 'wall', label: 'Live event wall', icon: Tv, onClick: () => setCreative({ kind: 'wall', title: galleryTitle, albumId: collection?.kind === 'album' ? collection.id : null }), hint: 'Full-screen show for a TV or projector; new photos appear by themselves' },
      galleryHasTrip && { key: 'trip', label: 'Trip replay', icon: Route, onClick: () => setCreative({ kind: 'trip', photos: galleryPhotos, title: galleryTitle }) },
      { key: 'quiz', label: 'Who’s in this photo? quiz', icon: CircleHelp, onClick: () => setCreative({ kind: 'quiz' }), disabled: people.length < 2, hint: people.length < 2 ? 'Needs photos tagged with at least 2 people' : 'Guess who’s in the photo', divider: true },
      { key: 'puzzle', label: 'Photo puzzle', icon: Puzzle, onClick: () => setCreative({ kind: 'puzzle', photos: gallerySlideshowPhotos }), disabled: !gallerySlideshowPhotos.length },
    ].filter(Boolean),
    [gallerySlideshowPhotos, galleryPhotos, galleryTitle, galleryHasTrip, collection, people.length],
  );
  // The wall follows the live library, so new guest uploads show up while it runs (newest first).
  const wallPhotos = useMemo(() => {
    if (creative?.kind !== 'wall') return [];
    const list = photos.filter((photo) => !photo.isVideo && (!creative.albumId || photo.albumId === creative.albumId));
    return [...list].sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
  }, [creative, photos]);
  const closeCreative = useCallback(() => setCreative(null), []);

  // ---- Birthdays and work anniversaries (kept in the main folder's description) -------------
  useEffect(() => {
    if (status !== 'success') return undefined;
    const controller = new AbortController();
    fetchFolderText(controller.signal).then(setFolderText, () => {}); // no dates is fine
    return () => controller.abort();
  }, [status]);

  const savePersonDates = useCallback(
    async (person, dates) => {
      let token;
      try {
        token = await auth.getToken();
      } catch (err) {
        showToast(err.message || 'Sign-in failed');
        return false;
      }
      try {
        const { text } = await updateDescriptionText(getDriveConfig().folderId, (current) => withPersonDates(current, person.name, dates), token);
        setFolderText(text);
        cacheFolderText(text);
        showToast(`Saved ${person.name}’s dates`);
        return true;
      } catch (err) {
        showToast(err.message || 'Could not save the dates');
        if (err.code === 'expired' || err.code === 'scope') auth.signOut();
        return false;
      }
    },
    [auth, showToast],
  );

  const firstName = (name) => name.split(/\s+/)[0];
  const fitHeadline = (text, fallback) => (text.length <= 32 ? text : fallback);
  const makeCelebrationCard = useCallback(
    (item) => {
      const own = photosOfPerson(item.personId);
      const list = own.length ? own : onlyImages(photos);
      if (!list.length) return;
      const birthday = item.kind === 'birthday';
      setCreative({
        kind: 'card',
        photos: list.slice(0, 40),
        template: birthday ? 'birthday' : 'thankyou',
        headline: birthday
          ? fitHeadline(`Happy Birthday, ${firstName(item.name)}!`, 'Happy Birthday!')
          : fitHeadline(item.years ? `Happy ${item.years} ${item.years === 1 ? 'Year' : 'Years'}, ${firstName(item.name)}!` : `Happy Anniversary, ${firstName(item.name)}!`, 'Happy Work Anniversary'),
      });
    },
    [photosOfPerson, photos],
  );
  const openPersonStory = useCallback(
    (personId) => {
      const name = personNames.get(personId);
      if (!name) return;
      setCreative({ kind: 'story', person: { id: personId, name }, photos: photos.filter((photo) => photo.peopleKeys?.includes(personId)) });
    },
    [personNames, photos],
  );
  const personHeader = useMemo(() => {
    if (collection?.kind !== 'person') return null;
    const dates = peopleDates.get(collection.id);
    return {
      birthday: dates?.birthday ? formatDayMonth(dates.birthday, { year: false }) : '',
      anniversary: dates?.anniversary ? formatDayMonth(dates.anniversary) : '',
      onStory: () => openPersonStory(collection.id),
      onEditDates: canEdit ? () => setDatesFor({ id: collection.id, name: collection.name }) : null,
    };
  }, [collection, peopleDates, openPersonStory, canEdit]);

  // "?" lists the keyboard shortcuts, "/" jumps to search (when nothing else is open and no one is typing).
  useEffect(() => {
    const handleKey = (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (document.querySelector('[role=dialog][aria-modal=true]')) return;
      if (event.key === '?') {
        event.preventDefault();
        setShowShortcuts(true);
      } else if (event.key === '/') {
        event.preventDefault();
        focusSearch();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [focusSearch]);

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
      case 'download': {
        const { items, label } = dialog;
        const bytes = items.reduce((sum, item) => sum + (item.size || 0), 0);
        const videos = items.filter((item) => item.isVideo).length;
        const tooBig = bytes > IN_MEMORY_WARNING_BYTES && !canStreamToDisk();
        return {
          title: `Download ${label}`,
          message: [
            `${formatMediaCount(items.length - videos, videos)}${bytes ? `, about ${formatBytes(bytes)}` : ''}. The original files are packed into one zip file.`,
            tooBig ? 'That’s a lot for this browser to hold in memory. Chrome or Edge can save it straight to disk; otherwise select fewer photos.' : '',
          ]
            .filter(Boolean)
            .join(' '),
          withInput: false,
          confirmLabel: 'Download zip',
          onConfirm: () => {
            startDownload(items, label);
            exitSelectMode();
            return true;
          },
        };
      }
      case 'rename': {
        const { person } = dialog;
        const targetIds = allPhotos.filter((photo) => photo.peopleKeys?.includes(person.id)).map((photo) => photo.id);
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
            const ok = await applyMetaChange(targetIds, renameKey(person.id, newName), (count) => `Renamed to ${newName} in ${plural(count)}`);
            if (ok) setCollectionRef({ kind: 'person', id: personKey(newName) });
            return ok;
          },
        };
      }
      case 'removePerson': {
        const { person } = dialog;
        const targetIds = allPhotos.filter((photo) => photo.peopleKeys?.includes(person.id)).map((photo) => photo.id);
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
        hasPlaces={placePhotos.length > 0}
        theme={theme}
        onToggleTheme={toggleTheme}
        canInstall={canInstall}
        onInstall={installApp}
      />
      <main>
        <Hero photos={photos} status={status} onExplore={scrollToGallery} onSurprise={surpriseMe} onOpenPhoto={openById} />
        <CelebrationBanner items={celebrations} onOpenPerson={openPerson} onMakeCard={makeCelebrationCard} onStory={(item) => openPersonStory(item.personId)} />
        <RecentPhotos photos={recentPhotos} status={status} onOpen={openById} />
        <OnThisDay memories={onThisDay} onOpen={openPhotoList} />
        <YearsStrip years={years} onOpenYear={setYearStory} />
        <Albums albums={albums} status={status} onOpenAlbum={openAlbum} onPlayAlbum={playAlbum} />
        <People people={people} status={status} onOpenPerson={openPerson} />
        <Places photos={placePhotos} onOpenPhotos={openPhotoList} onReplay={(list) => setCreative({ kind: 'trip', photos: list, title: 'Where memories were made' })} />
        <GuestUploadCta folder={uploadFolder} onUpload={uploadPhotos} />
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
          onMakeVideo={() => startVideo(galleryPhotos, galleryLabel === 'Hidden photos' ? 'Memories' : galleryLabel)}
          canMakeVideo={gallerySlideshowPhotos.length >= 2}
          onSurprise={surpriseMe}
          searchRef={searchRef}
          view={activeView}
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
          onDownload={() => requestDownload(galleryPhotos, galleryLabel)}
          hiddenCount={hiddenScope.length}
          smartSearch={smartSearch}
          smartMatched={smartMatched}
          moreActions={galleryMore}
          personHeader={personHeader}
        />
        <About photos={photos} />
      </main>
      <Footer onShareSite={shareSite} canInstall={canInstall} onInstall={installApp} editor={editor} onShowShortcuts={() => setShowShortcuts(true)} />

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
              stageHidden={flight?.phase === 'open' && !flight.landed}
            />
          )}
        </AnimatePresence>
      </Suspense>
      {/* Separate boundaries, so loading one overlay never hides another that is already open. */}
      <Suspense fallback={null}>
        <AnimatePresence>
          {slideshow && slideshow.photos.length > 0 && (
            <Slideshow key="slideshow" photos={slideshow.photos} startIndex={slideshow.index} title={slideshow.title} tracks={tracks} onClose={closeSlideshow} />
          )}
        </AnimatePresence>
      </Suspense>
      <Suspense fallback={null}>
        <AnimatePresence>
          {videoMaker && (
            <HighlightMaker key="video" photos={videoMaker.photos} title={videoMaker.title} tracks={tracks} favoriteIds={favoriteIds} onClose={closeVideo} onToast={showToast} />
          )}
        </AnimatePresence>
      </Suspense>
      <Suspense fallback={null}>
        <AnimatePresence>
          {yearStory && (
            <YearInReview
              key="year"
              photos={photos}
              year={yearStory}
              favoriteIds={favoriteIds}
              onClose={() => setYearStory(null)}
              onMakeVideo={(list, title) => {
                setYearStory(null);
                startVideo(list, title);
              }}
            />
          )}
        </AnimatePresence>
      </Suspense>
      <Suspense fallback={null}>
        <AnimatePresence>
          {auth.isSignedIn && editorTool === 'cleanup' && <CleanUp key="cleanup" photos={photos} favoriteIds={favoriteIds} editor={editor} onClose={() => setEditorTool(null)} />}
          {auth.isSignedIn && editorTool === 'faces' && <FaceSuggestions key="faces" photos={photos} editor={editor} onClose={() => setEditorTool(null)} />}
        </AnimatePresence>
      </Suspense>
      <Suspense fallback={null}>
        <AnimatePresence>{collage && <CollageMaker key="collage" photos={collage.photos} title={collage.title} onClose={closeCollage} onToast={showToast} />}</AnimatePresence>
      </Suspense>
      <Suspense fallback={null}>
        <AnimatePresence>
          {creative?.kind === 'book' && <PhotoBook key="book" photos={creative.photos} title={creative.title} onClose={closeCreative} onToast={showToast} />}
          {creative?.kind === 'card' && <GreetingCard key="card" photos={creative.photos} initialTemplate={creative.template} initialHeadline={creative.headline ?? null} onClose={closeCreative} onToast={showToast} />}
          {creative?.kind === 'calendar' && <PhotoCalendar key="calendar" photos={creative.photos} title={creative.title} events={calendarEvents(peopleDates, personNames)} onClose={closeCreative} onToast={showToast} />}
          {creative?.kind === 'poster' && <PhotoPoster key="poster" photos={creative.photos} title={creative.title} onClose={closeCreative} onToast={showToast} />}
          {creative?.kind === 'puzzle' && <PhotoPuzzle key="puzzle" photos={creative.photos} initialPhoto={creative.photo} onClose={closeCreative} onToast={showToast} />}
          {creative?.kind === 'quiz' && (
            <PeopleQuiz
              key="quiz"
              photos={photos}
              people={people}
              onClose={closeCreative}
              onToast={showToast}
              onOpenPhoto={(photo) => {
                setCreative(null);
                openById(photo.id);
              }}
            />
          )}
          {creative?.kind === 'story' && (
            <PersonStory
              key="story"
              person={creative.person}
              photos={creative.photos}
              favoriteIds={favoriteIds}
              birthday={peopleDates.get(creative.person.id)?.birthday}
              onClose={closeCreative}
              onOpenPhoto={(photo) => {
                setCreative(null);
                openById(photo.id);
              }}
              onMakeVideo={(list, title) => {
                setCreative(null);
                startVideo(list, title || creative.person.name);
              }}
            />
          )}
          {creative?.kind === 'compare' && <ThenAndNow key="compare" photos={creative.photos} onClose={closeCreative} onToast={showToast} />}
          {creative?.kind === 'wall' && (
            <EventWall
              key="wall"
              photos={wallPhotos}
              title={creative.title}
              uploadUrl={uploadFolder ? `${window.location.origin}${window.location.pathname}#add-photos` : null}
              onRefresh={retry}
              onExit={closeCreative}
            />
          )}
          {creative?.kind === 'trip' && (
            <TripReplay
              key="trip"
              photos={creative.photos}
              title={creative.title}
              onClose={closeCreative}
              onOpenPhotos={(list) => {
                setCreative(null);
                openPhotoList(list);
              }}
            />
          )}
          {creative?.kind === 'edit' && (
            <PhotoEditor
              key="edit"
              photo={creative.photo}
              canSaveToDrive={auth.isSignedIn}
              onSaveCopy={(blob, options) => saveEditedCopy(creative.photo, blob, options)}
              onClose={closeCreative}
              onToast={showToast}
            />
          )}
        </AnimatePresence>
      </Suspense>
      <Suspense fallback={null}>
        <AnimatePresence>
          {datesFor && auth.isSignedIn && (
            <PeopleDatesDialog key="dates" person={datesFor} dates={peopleDates.get(datesFor.id)} onSave={(dates) => savePersonDates(datesFor, dates)} onClose={() => setDatesFor(null)} />
          )}
          {showShortcuts && <ShortcutsHelp key="shortcuts" onClose={() => setShowShortcuts(false)} />}
          {bulk && auth.isSignedIn && (
            <BulkEditDialog
              key="bulk"
              kind={bulk.kind}
              photos={bulk.photos}
              onApply={async (transform, describe, ids = bulk.photos.map((photo) => photo.id)) => {
                const ok = await applyMetaChange(ids, transform, describe);
                if (ok && selectMode) exitSelectMode();
                return ok;
              }}
              onClose={() => setBulk(null)}
            />
          )}
        </AnimatePresence>
      </Suspense>
      <Suspense fallback={null}>
        <AnimatePresence>{qr && <QrDialog key="qr" url={qr.url} title={qr.title} subtitle={qr.subtitle} onClose={closeQr} />}</AnimatePresence>
      </Suspense>

      <Suspense fallback={null}>
        <AnimatePresence>{dialogConfig && <PromptDialog key={dialog.kind} {...dialogConfig} onClose={() => setDialog(null)} />}</AnimatePresence>
      </Suspense>

      <AnimatePresence>{auth.isSignedIn && <EditorBar key="editor" user={auth.user} onSignOut={signOut} hidden={selectMode} onCleanUp={() => setEditorTool('cleanup')} onFaces={() => setEditorTool('faces')} />}</AnimatePresence>
      <AnimatePresence>
        {selectMode && (
          <SelectionBar
            key="selection"
            count={selectedIds.size}
            total={galleryPhotos.length}
            busy={busyIds.size > 0}
            onSelectAll={() => setSelectedIds(new Set(galleryPhotos.map((photo) => photo.id)))}
            onClear={() => setSelectedIds(new Set())}
            onDownload={() => requestDownload(selectedPhotos, `${galleryLabel} (${selectedPhotos.length})`)}
            onMakeVideo={() => startVideo(selectedPhotos, galleryLabel === 'Hidden photos' ? 'Memories' : galleryLabel)}
            canMakeVideo={onlyImages(selectedPhotos).length >= 2}
            onMakeCollage={() => setCollage({ photos: onlyImages(selectedPhotos), title: collection?.name || '' })}
            canMakeCollage={onlyImages(selectedPhotos).length >= 2}
            allFeatured={selectedPhotos.length > 0 && selectedPhotos.every((photo) => photo.featured)}
            onToggleFeatured={async () => {
              const ok = await setPhotosFeatured([...selectedIds], !selectedPhotos.every((photo) => photo.featured));
              if (ok) exitSelectMode();
            }}
            canEdit={canEdit}
            onAddPeople={() => setDialog({ kind: 'bulkAdd' })}
            onRemovePeople={() => setDialog({ kind: 'bulkRemove' })}
            hiddenView={activeView === 'hidden'}
            onToggleHidden={async () => {
              const ok = await setPhotosHidden([...selectedIds], activeView !== 'hidden');
              if (ok) exitSelectMode();
            }}
            onDone={exitSelectMode}
            imageCount={onlyImages(selectedPhotos).length}
            onMakeBook={() => setCreative({ kind: 'book', photos: onlyImages(selectedPhotos), title: galleryTitle })}
            onMakeCard={() => setCreative({ kind: 'card', photos: onlyImages(selectedPhotos) })}
            onCompare={() => setCreative({ kind: 'compare', photos: onlyImages(selectedPhotos) })}
            onMakeCalendar={() => setCreative({ kind: 'calendar', photos: onlyImages(selectedPhotos), title: galleryTitle })}
            onMakePoster={() => setCreative({ kind: 'poster', photos: onlyImages(selectedPhotos), title: galleryTitle })}
            onPuzzle={() => setCreative({ kind: 'puzzle', photos: onlyImages(selectedPhotos), photo: onlyImages(selectedPhotos)[0] })}
            onBulkCaption={() => setBulk({ kind: 'caption', photos: selectedPhotos })}
            onBulkDate={() => setBulk({ kind: 'date', photos: selectedPhotos })}
          />
        )}
      </AnimatePresence>

      {flight && (
        <PhotoFlight
          key={flight.key}
          flight={flight}
          onLanded={() => setFlight((current) => (current?.key === flight.key ? { ...current, landed: true } : current))}
          onDone={() => setFlight((current) => (current?.key === flight.key ? null : current))}
        />
      )}

      <AnimatePresence>
        {download && (
          <DownloadPanel
            key="download"
            download={download}
            onCancel={() => downloadAbortRef.current?.abort()}
            onClose={() => setDownload(null)}
          />
        )}
      </AnimatePresence>

      <Toast toast={toast} />
    </MotionConfig>
  );
}
