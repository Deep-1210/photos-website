const monthYear = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });
const monthOnly = new Intl.DateTimeFormat(undefined, { month: 'short' });
const PREVIEW_COUNT = 5;

/**
 * Build albums from photos that live in subfolders. Each top-level subfolder of the Drive folder
 * is one album; photos in deeper subfolders count toward their top-level album.
 * `photos` is expected newest-first, so the first image seen becomes the cover.
 */
export function buildAlbums(photos) {
  const albums = new Map();
  for (const photo of photos) {
    if (!photo.albumId) continue;
    let album = albums.get(photo.albumId);
    if (!album) {
      album = { id: photo.albumId, name: photo.albumName, count: 0, photoCount: 0, videoCount: 0, cover: null, previews: [], latest: null, earliest: null };
      albums.set(photo.albumId, album);
    }
    album.count += 1;
    if (photo.isVideo) album.videoCount += 1;
    else album.photoCount += 1;
    if (!album.chosenCover && (photo.cover || !album.cover || (album.cover.isVideo && !photo.isVideo))) album.cover = photo;
    if (photo.cover && !photo.isVideo) album.chosenCover = true; // an editor picked this one
    // A few photos to flip through when the album card is hovered.
    if (!photo.isVideo && album.previews.length < PREVIEW_COUNT) album.previews.push(photo);
    const date = photo.displayDate;
    if (date) {
      if (!album.latest || date > album.latest) album.latest = date;
      if (!album.earliest || date < album.earliest) album.earliest = date;
    }
  }
  // The chosen cover leads the hover previews.
  for (const album of albums.values()) if (album.chosenCover) album.previews = [album.cover, ...album.previews.filter((photo) => photo.id !== album.cover.id)].slice(0, PREVIEW_COUNT);
  return [...albums.values()].sort((a, b) => (b.latest?.getTime() || 0) - (a.latest?.getTime() || 0) || a.name.localeCompare(b.name));
}

/** "Mar 2024", "Mar – Apr 2024", "Dec 2023 – Jan 2024" */
export function formatDateRange(start, end) {
  if (!start || !end) return '';
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  if (sameMonth) return monthYear.format(start);
  if (start.getFullYear() === end.getFullYear()) return `${monthOnly.format(start)} – ${monthYear.format(end)}`;
  return `${monthYear.format(start)} – ${monthYear.format(end)}`;
}
