import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'memories:favorites';

function readFavorites() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeFavorites(ids) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Storage can be unavailable (private mode, quota); favorites then last for this visit only.
  }
}

/** Favorite photo IDs, saved in this browser and kept in sync across open tabs. */
export default function useFavorites() {
  const [favoriteIds, setFavoriteIds] = useState(readFavorites);

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === STORAGE_KEY) setFavoriteIds(readFavorites());
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const toggleFavorite = useCallback((id) => {
    setFavoriteIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeFavorites(next);
      return next;
    });
  }, []);

  return { favoriteIds, toggleFavorite };
}
