import { useCallback, useEffect, useRef, useState } from 'react';
import { embedPhoto, embedQuery, indexKey, loadSmartSearch, rankPhotos, readAllEmbeddings, saveEmbedding } from '../search/smartSearch.js';
import { getDriveConfig } from '../services/googleDriveService.js';

const ENABLED_KEY = 'memories:smartSearch';
const QUERY_DELAY = 350;

const readEnabled = () => {
  try {
    return window.localStorage.getItem(ENABLED_KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * Smart search state for the app. Turned on by the visitor (it downloads a model once); after that
 * it turns itself on again on later visits, fingerprints new photos in the background, and scores
 * photos for the current search text.
 *
 * @returns {{ status: 'off'|'loading'|'indexing'|'ready'|'error', progress: number, done: number, total: number,
 *   scores: Map<string, number>|null, scoresQuery: string, enable: () => void, disable: () => void }}
 */
export default function useSmartSearch(photos, query) {
  const [status, setStatus] = useState(() => (readEnabled() ? 'loading' : 'off'));
  const [progress, setProgress] = useState(0);
  const [counts, setCounts] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState({ query: '', scores: null });
  const engineRef = useRef(null);
  const vectorsRef = useRef(new Map()); // index key → vector
  const runRef = useRef(0); // increases to stop an older indexing run
  const [indexVersion, setIndexVersion] = useState(0); // bumps as photos are fingerprinted, to rescore

  const enable = useCallback(() => {
    try {
      window.localStorage.setItem(ENABLED_KEY, '1');
    } catch {
      // private mode: on for this visit only
    }
    setStatus((current) => (current === 'off' || current === 'error' ? 'loading' : current));
  }, []);

  const disable = useCallback(() => {
    try {
      window.localStorage.removeItem(ENABLED_KEY);
    } catch {
      // ignore
    }
    runRef.current += 1;
    setStatus('off');
    setResult({ query: '', scores: null });
  }, []);

  // Load the model (and the saved fingerprints).
  useEffect(() => {
    if (status !== 'loading') return undefined;
    let cancelled = false;
    setProgress(0);
    Promise.all([loadSmartSearch((value) => !cancelled && setProgress(value)), readAllEmbeddings()])
      .then(([engine, saved]) => {
        if (cancelled) return;
        engineRef.current = engine;
        saved.forEach((vector, key) => vectorsRef.current.set(key, vector));
        setStatus('indexing');
      })
      .catch(() => !cancelled && setStatus('error'));
    return () => {
      cancelled = true;
    };
  }, [status]);

  // Fingerprint photos that aren't in the index yet (new uploads, or turned on the website).
  useEffect(() => {
    if ((status !== 'indexing' && status !== 'ready') || !engineRef.current) return undefined;
    const todo = photos.filter((photo) => !photo.isVideo && !vectorsRef.current.has(indexKey(photo)));
    const images = photos.filter((photo) => !photo.isVideo).length;
    if (!todo.length) {
      setCounts({ done: images, total: images });
      if (status !== 'ready') setStatus('ready');
      return undefined;
    }
    const run = ++runRef.current;
    if (status !== 'indexing') setStatus('indexing');
    const apiKey = getDriveConfig().apiKey;
    let done = images - todo.length;
    setCounts({ done, total: images });
    (async () => {
      for (const photo of todo) {
        if (runRef.current !== run) return;
        const vector = await embedPhoto(engineRef.current, photo, apiKey);
        if (runRef.current !== run) return;
        if (vector) {
          vectorsRef.current.set(indexKey(photo), vector);
          saveEmbedding(photo, vector);
        }
        done += 1;
        if (done % 8 === 0 || done === images) {
          setCounts({ done, total: images });
          setIndexVersion((value) => value + 1);
        }
      }
      if (runRef.current === run) {
        setCounts({ done: images, total: images });
        setIndexVersion((value) => value + 1);
        setStatus('ready');
      }
    })();
    return () => {
      runRef.current += 1;
    };
    // Re-run when the photo list changes (not on every status flip between indexing and ready).
  }, [photos, status === 'off' || status === 'loading' || status === 'error']); // eslint-disable-line react-hooks/exhaustive-deps

  // Score photos for the search text (after typing pauses).
  const text = query.trim();
  const active = status === 'indexing' || status === 'ready';
  useEffect(() => {
    if (!active || text.length < 2 || !engineRef.current) {
      setResult((current) => (current.scores ? { query: '', scores: null } : current));
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const vector = await embedQuery(engineRef.current, text);
        if (cancelled) return;
        const byId = new Map();
        photos.forEach((photo) => {
          const found = vectorsRef.current.get(indexKey(photo));
          if (found) byId.set(photo.id, found);
        });
        setResult({ query: text, scores: rankPhotos(vector, byId) });
      } catch {
        // keep the ordinary search results
      }
    }, QUERY_DELAY);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, text, photos, indexVersion]);

  return {
    status,
    progress,
    done: counts.done,
    total: counts.total,
    scores: result.query === text ? result.scores : null,
    scoresQuery: result.query,
    enable,
    disable,
  };
}
