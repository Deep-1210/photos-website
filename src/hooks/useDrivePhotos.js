import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchLibrary, getDriveConfig } from '../services/googleDriveService.js';
import { librarySignature, loadCachedLibrary, saveCachedLibrary } from '../services/libraryCache.js';
import { withMeta } from '../utils/imageHelpers.js';

const SAVE_DELAY_MS = 500;

function initialState() {
  const { isConfigured, folderId } = getDriveConfig();
  if (!isConfigured) return { photos: [], status: 'unconfigured' };
  const cached = loadCachedLibrary(folderId);
  return cached?.photos.length ? { photos: cached.photos, status: 'success' } : { photos: [], status: 'loading' };
}

/**
 * Loads all photo and video metadata from the configured Google Drive folder.
 * A saved copy (if any) is shown immediately, then Drive is checked on every page load,
 * so newly added files appear after a refresh.
 */
export default function useDrivePhotos() {
  const [initial] = useState(initialState);
  const [photos, setPhotos] = useState(initial.photos);
  const [status, setStatus] = useState(initial.status);
  const [error, setError] = useState(null);
  const [loadedCount, setLoadedCount] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(null);
  const [update, setUpdate] = useState(null); // { id, added } after a background refresh
  const [attempt, setAttempt] = useState(0);
  const photosRef = useRef(photos);
  const editedRef = useRef(false);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // After an edit, save the updated list (debounced, so a bulk edit saves once).
  useEffect(() => {
    if (!editedRef.current) return undefined;
    const timer = setTimeout(() => {
      editedRef.current = false;
      saveCachedLibrary(getDriveConfig().folderId, photos);
    }, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [photos]);

  useEffect(() => {
    const { isConfigured, folderId } = getDriveConfig();
    if (!isConfigured) {
      setStatus('unconfigured');
      return undefined;
    }

    const controller = new AbortController();
    const hasData = photosRef.current.length > 0;
    if (hasData) setIsRefreshing(true);
    else setStatus('loading');
    setError(null);
    setRefreshError(null);
    setLoadedCount(0);

    fetchLibrary({
      signal: controller.signal,
      onProgress: (count) => {
        if (!controller.signal.aborted) setLoadedCount(count);
      },
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        const previous = photosRef.current;
        // Only swap the list if something changed, so the gallery doesn't reload for nothing.
        if (librarySignature(result) !== librarySignature(previous)) {
          if (hasData) {
            const known = new Set(previous.map((photo) => photo.id));
            setUpdate({ id: Date.now(), added: result.filter((photo) => !photo.isAudio && !photo.hidden && !known.has(photo.id)).length });
          }
          setPhotos(result);
        }
        setStatus('success');
        saveCachedLibrary(folderId, result);
      })
      .catch((err) => {
        if (controller.signal.aborted || err.name === 'AbortError') return;
        if (hasData) {
          setRefreshError(err);
        } else {
          setError(err);
          setStatus('error');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsRefreshing(false);
      });

    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  /** Apply edits locally right away. `updates` maps photo id → { caption, people, hidden }. */
  const applyEdits = useCallback((updates) => {
    if (!updates.size) return;
    editedRef.current = true;
    setPhotos((previous) => previous.map((photo) => (updates.has(photo.id) ? withMeta(photo, updates.get(photo.id)) : photo)));
  }, []);

  // Audio files in the folder are slideshow music, not gallery items.
  const media = useMemo(() => photos.filter((item) => !item.isAudio), [photos]);
  const tracks = useMemo(() => photos.filter((item) => item.isAudio), [photos]);

  return { photos: media, tracks, status, error, loadedCount, retry, isRefreshing, refreshError, update, applyEdits };
}
