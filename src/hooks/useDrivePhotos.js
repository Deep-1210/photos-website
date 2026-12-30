import { useCallback, useEffect, useState } from 'react';
import { fetchAllPhotos, getDriveConfig } from '../services/googleDriveService.js';

/**
 * Loads all photo metadata from the configured Google Drive folder.
 * Runs on every page load, so newly added Drive images appear after a refresh.
 */
export default function useDrivePhotos() {
  const [photos, setPhotos] = useState([]);
  const [status, setStatus] = useState(() => (getDriveConfig().isConfigured ? 'loading' : 'unconfigured'));
  const [error, setError] = useState(null);
  const [loadedCount, setLoadedCount] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!getDriveConfig().isConfigured) {
      setStatus('unconfigured');
      return undefined;
    }

    const controller = new AbortController();
    setStatus('loading');
    setError(null);
    setLoadedCount(0);

    fetchAllPhotos({
      signal: controller.signal,
      onProgress: (count) => {
        if (!controller.signal.aborted) setLoadedCount(count);
      },
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setPhotos(result);
        setStatus('success');
      })
      .catch((err) => {
        if (controller.signal.aborted || err.name === 'AbortError') return;
        setError(err);
        setStatus('error');
      });

    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return { photos, status, error, loadedCount, retry };
}
