/** Stats for the "Year in review" story, from the photos shown on the site. */

const MIN_PHOTOS_FOR_A_YEAR = 5;

/** How good a photo is as a highlight: favourites, people, captions and resolution count. */
export function highlightScore(photo, favoriteIds) {
  let value = 0;
  if (favoriteIds?.has(photo.id)) value += 4;
  if (photo.featured) value += 3;
  value += Math.min(photo.people?.length || 0, 4) * 0.8;
  if (photo.caption) value += 1.2;
  if (photo.width && photo.height) value += Math.min((photo.width * photo.height) / 12e6, 1);
  return value;
}

/** Years worth a story, newest first: [{ year, count, covers }] */
export function buildYears(photos, favoriteIds) {
  const byYear = new Map();
  for (const photo of photos) {
    if (!photo.displayDate) continue;
    const year = photo.displayDate.getFullYear();
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push(photo);
  }
  return [...byYear.entries()]
    .filter(([, list]) => list.length >= MIN_PHOTOS_FOR_A_YEAR)
    .sort((a, b) => b[0] - a[0])
    .map(([year, list]) => {
      const images = list.filter((photo) => !photo.isVideo);
      const covers = [...images].sort((a, b) => highlightScore(b, favoriteIds) - highlightScore(a, favoriteIds)).slice(0, 3);
      return { year, count: list.length, covers };
    });
}

const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });
const monthShort = new Intl.DateTimeFormat(undefined, { month: 'narrow' });

/** Everything the story shows for one year. */
export function buildYearReview(photos, year, favoriteIds) {
  const list = photos.filter((photo) => photo.displayDate?.getFullYear() === year).sort((a, b) => a.displayDate - b.displayDate);
  const images = list.filter((photo) => !photo.isVideo);
  const videos = list.length - images.length;
  const ranked = [...images].sort((a, b) => highlightScore(b, favoriteIds) - highlightScore(a, favoriteIds));

  const months = Array.from({ length: 12 }, (_, month) => ({
    month,
    name: monthName.format(new Date(year, month, 1)),
    letter: monthShort.format(new Date(year, month, 1)),
    count: 0,
    cover: null,
  }));
  const days = new Set();
  for (const photo of list) {
    const date = photo.displayDate;
    const month = months[date.getMonth()];
    month.count += 1;
    if (!photo.isVideo && (!month.cover || highlightScore(photo, favoriteIds) > highlightScore(month.cover, favoriteIds))) month.cover = photo;
    days.add(`${date.getMonth()}-${date.getDate()}`);
  }
  const busiest = months.reduce((best, month) => (month.count > best.count ? month : best), months[0]);

  const albums = new Map();
  for (const photo of list) {
    if (!photo.albumId) continue;
    const album = albums.get(photo.albumId) || { id: photo.albumId, name: photo.albumName, count: 0, cover: null };
    album.count += 1;
    if (!photo.isVideo && (!album.cover || photo.cover || highlightScore(photo, favoriteIds) > highlightScore(album.cover, favoriteIds))) {
      if (!album.cover?.cover) album.cover = photo;
    }
    albums.set(photo.albumId, album);
  }
  const topAlbums = [...albums.values()].sort((a, b) => b.count - a.count).slice(0, 4);

  const people = new Map();
  for (const photo of list) {
    photo.people?.forEach((name, i) => {
      const key = photo.peopleKeys?.[i] || name.toLowerCase();
      const person = people.get(key) || { key, name, count: 0, cover: null };
      person.count += 1;
      if (!photo.isVideo && (!person.cover || (photo.people.length < person.cover.people.length))) person.cover = photo;
      people.set(key, person);
    });
  }
  const topPeople = [...people.values()].sort((a, b) => b.count - a.count).slice(0, 5);

  // Places: photos with a location, grouped into roughly 10 km squares.
  const places = new Map();
  for (const photo of images) {
    if (!photo.location) continue;
    const key = `${Math.round(photo.location.lat * 10)}:${Math.round(photo.location.lng * 10)}`;
    const place = places.get(key) || { key, count: 0, cover: photo };
    place.count += 1;
    places.set(key, place);
  }
  const topPlaces = [...places.values()].sort((a, b) => b.count - a.count);

  return {
    year,
    photos: list,
    imageCount: images.length,
    videoCount: videos,
    dayCount: days.size,
    albumCount: albums.size,
    months,
    busiest,
    topAlbums,
    topPeople,
    placeCount: places.size,
    topPlaces: topPlaces.slice(0, 6),
    hero: ranked[0] || null,
    best: ranked.slice(0, 6),
    first: images[0] || null,
    last: images[images.length - 1] || null,
  };
}
