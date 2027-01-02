/**
 * Saves the photo list in localStorage so repeat visits show photos instantly,
 * while a fresh copy is fetched from Drive in the background.
 */
const CACHE_VERSION = 7; // bump when the saved photo shape changes
const MAX_BYTES = 4_500_000; // stay well inside the ~5 MB localStorage limit
const THUMBNAIL_LINK_TTL_MS = 60 * 60 * 1000; // Drive thumbnail links are short-lived
const DATE_FIELDS = ['createdAt', 'takenAt', 'displayDate'];

const cacheKey = (folderId) => `memories:library:v${CACHE_VERSION}:${folderId}`;

export function loadCachedLibrary(folderId) {
  try {
    const raw = window.localStorage.getItem(cacheKey(folderId));
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!Array.isArray(data?.photos)) return null;
    const linksExpired = Date.now() - (data.savedAt || 0) > THUMBNAIL_LINK_TTL_MS;
    const photos = data.photos.map((stored) => {
      const photo = { ...stored };
      for (const field of DATE_FIELDS) photo[field] = stored[field] ? new Date(stored[field]) : null;
      // Expired links would fail; the gallery then uses Drive's stable thumbnail URL instead.
      if (linksExpired) photo.thumbnailLink = null;
      return photo;
    });
    return { savedAt: data.savedAt, photos };
  } catch {
    return null;
  }
}

export function saveCachedLibrary(folderId, photos) {
  try {
    const json = JSON.stringify({ savedAt: Date.now(), photos });
    if (json.length > MAX_BYTES) {
      window.localStorage.removeItem(cacheKey(folderId));
      return;
    }
    window.localStorage.setItem(cacheKey(folderId), json);
  } catch {
    // Storage full or unavailable: the site still works, just without the instant start.
  }
}

/** Cheap fingerprint to tell whether a fresh fetch actually changed anything. */
export function librarySignature(photos) {
  return photos.map((photo) => `${photo.id}:${photo.name}:${photo.albumId || ''}:${(photo.peopleKeys || []).join(',')}:${photo.hidden ? 1 : 0}:${photo.rotate || 0}${photo.featured ? 'f' : ''}${photo.cover ? 'c' : ''}:${photo.dateSetting || ''}:${photo.caption || ''}`).join('|');
}
