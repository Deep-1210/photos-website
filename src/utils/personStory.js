/** What the "<Name> through the years" story shows, from one person's photos. */
import { highlightScore } from './yearReview.js';
import { personKey } from './peopleHelpers.js';

/** Photo slides used by the year chapters; the fixed slides (intro, first, people, places, latest, outro) come on top. */
const CHAPTER_BUDGET = 22;
const MAX_PER_CHAPTER = 3;
const DAY = 24 * 60 * 60 * 1000;

const byDate = (a, b) => a.displayDate - b.displayDate;

/** Best photos of a chapter, spread across its time span, returned oldest first. */
function pickPhotos(images, count, favoriteIds) {
  if (count <= 0 || !images.length) return [];
  const scored = images.map((photo) => ({ photo, score: highlightScore(photo, favoriteIds) }));
  const picks = [];
  while (picks.length < count && scored.length) {
    let bestIndex = 0;
    let bestValue = -Infinity;
    scored.forEach((item, i) => {
      // Photos close in time to one already picked lose points, so a chapter isn't three shots of one afternoon.
      let penalty = 0;
      for (const picked of picks) {
        const days = Math.abs(item.photo.displayDate - picked.displayDate) / DAY;
        penalty += Math.max(0, 3 - days / 20);
      }
      const value = item.score - penalty;
      if (value > bestValue) {
        bestValue = value;
        bestIndex = i;
      }
    });
    picks.push(scored.splice(bestIndex, 1)[0].photo);
  }
  return picks.sort(byDate);
}

/** Merge neighbouring years (the pair with the fewest photos first) until there are at most `max` chapters. */
function mergeChapters(chapters, max) {
  const list = chapters.map((chapter) => ({ ...chapter }));
  while (list.length > max) {
    let bestIndex = 0;
    let bestCount = Infinity;
    for (let i = 0; i < list.length - 1; i += 1) {
      const combined = list[i].images.length + list[i + 1].images.length;
      if (combined < bestCount) {
        bestCount = combined;
        bestIndex = i;
      }
    }
    const [a, b] = list.slice(bestIndex, bestIndex + 2);
    list.splice(bestIndex, 2, { from: a.from, to: b.to, images: [...a.images, ...b.images], count: a.count + b.count });
  }
  return list;
}

function bestCover(list, favoriteIds, prefer) {
  let best = null;
  let bestValue = -Infinity;
  for (const photo of list) {
    if (photo.isVideo) continue;
    const value = prefer(photo) + highlightScore(photo, favoriteIds) * 0.1;
    if (value > bestValue) {
      bestValue = value;
      best = photo;
    }
  }
  return best;
}

export function buildPersonStory(person, photos, favoriteIds) {
  const ownKeys = new Set([person?.id, person?.name && personKey(person.name)].filter(Boolean));
  const all = photos || [];
  const images = all.filter((photo) => !photo.isVideo && !photo.isAudio);
  const videoCount = all.filter((photo) => photo.isVideo).length;
  const dated = images.filter((photo) => photo.displayDate).sort(byDate);
  const undated = images.filter((photo) => !photo.displayDate);
  const ranked = [...images].sort((a, b) => highlightScore(b, favoriteIds) - highlightScore(a, favoriteIds));

  const first = dated[0] || ranked[0] || null;
  const last = dated.length > 1 ? dated[dated.length - 1] : null;

  // Years, oldest first. Videos count towards a year, only images are shown.
  const years = new Map();
  for (const photo of all) {
    if (!photo.displayDate) continue;
    const year = photo.displayDate.getFullYear();
    const entry = years.get(year) || { from: year, to: year, images: [], count: 0 };
    entry.count += 1;
    if (!photo.isVideo && !photo.isAudio) entry.images.push(photo);
    years.set(year, entry);
  }
  const yearList = [...years.values()].sort((a, b) => a.from - b.from);
  const firstYear = yearList[0]?.from ?? null;
  const lastYear = yearList[yearList.length - 1]?.to ?? null;

  // The first and latest photos have slides of their own: leave them out of the chapters.
  const shownAlone = new Set([first?.id, last?.id].filter(Boolean));
  const chapterSource = yearList
    .map((year) => ({ ...year, images: year.images.filter((photo) => !shownAlone.has(photo.id)) }))
    .filter((year) => year.images.length);
  const merged = mergeChapters(chapterSource, CHAPTER_BUDGET);

  // One photo per chapter, then extra photos for the busiest chapters while the budget lasts.
  const allowance = merged.map((chapter) => Math.min(1, chapter.images.length));
  let spare = CHAPTER_BUDGET - allowance.reduce((sum, n) => sum + n, 0);
  const busiest = merged.map((chapter, i) => i).sort((a, b) => merged[b].images.length - merged[a].images.length);
  for (let round = 1; round < MAX_PER_CHAPTER && spare > 0; round += 1) {
    for (const i of busiest) {
      if (spare <= 0) break;
      // Extra photos only for chapters with enough to choose from.
      if (allowance[i] < merged[i].images.length && merged[i].images.length >= round * 3) {
        allowance[i] += 1;
        spare -= 1;
      }
    }
  }
  const chapters = merged.map((chapter, i) => ({
    key: chapter.from === chapter.to ? String(chapter.from) : `${chapter.from}-${chapter.to}`,
    label: chapter.from === chapter.to ? String(chapter.from) : `${chapter.from}–${chapter.to}`,
    count: chapter.count,
    photos: pickPhotos(chapter.images, allowance[i], favoriteIds),
  }));
  // Undated photos (rare) get a short chapter of their own at the end, if there's room.
  const extra = undated.filter((photo) => !shownAlone.has(photo.id));
  if (extra.length && chapters.length < CHAPTER_BUDGET) {
    extra.sort((a, b) => highlightScore(b, favoriteIds) - highlightScore(a, favoriteIds));
    chapters.push({ key: 'undated', label: 'Undated', count: undated.length, photos: extra.slice(0, 2) });
  }

  // Often seen with: others tagged in the same photos.
  const companions = new Map();
  for (const photo of all) {
    photo.people?.forEach((name, i) => {
      const key = photo.peopleKeys?.[i] || personKey(name);
      if (!key || ownKeys.has(key)) return;
      const entry = companions.get(key) || { key, name, count: 0, cover: null };
      entry.count += 1;
      // Cover: a photo of just the two of them if there is one, otherwise the smallest group.
      if (!photo.isVideo && (!entry.cover || (photo.people?.length || 0) < (entry.cover.people?.length || 0))) entry.cover = photo;
      companions.set(key, entry);
    });
  }
  const topCompanions = [...companions.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 5);

  // Favourite events: albums this person appears in most.
  const albums = new Map();
  for (const photo of all) {
    if (!photo.albumId && !photo.albumName) continue;
    const key = photo.albumId || photo.albumName;
    const entry = albums.get(key) || { id: key, name: photo.albumName || 'Untitled event', count: 0, list: [] };
    entry.count += 1;
    entry.list.push(photo);
    albums.set(key, entry);
  }
  const topAlbums = [...albums.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 4)
    .map(({ list, ...album }) => ({ ...album, cover: bestCover(list, favoriteIds, (photo) => (photo.cover ? 5 : 0)) }));

  return {
    person,
    photos: all,
    images,
    imageCount: images.length,
    videoCount,
    yearCount: yearList.length,
    albumCount: albums.size,
    firstYear,
    lastYear,
    first,
    last,
    hero: ranked[0] || null,
    mosaic: ranked.slice(0, 6),
    chapters,
    topCompanions,
    topAlbums,
  };
}

const birthdayFormatter = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' });

/** { month: 1–12, day } → "14 March" (in the visitor's locale). Empty for anything invalid. */
export function formatBirthday(birthday) {
  const month = Number(birthday?.month);
  const day = Number(birthday?.day);
  if (!month || !day || month < 1 || month > 12 || day < 1 || day > 31) return '';
  // A leap year, so 29 February works.
  return birthdayFormatter.format(new Date(2000, month - 1, day));
}
