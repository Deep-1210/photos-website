import { personKey } from '../utils/peopleHelpers.js';
import { shuffled } from './shared.js';

export const QUIZ_BEST_KEY = 'memories:quiz:best';
export const REVEAL_MS = 8000;
export const MAX_POINTS = 100;
export const MIN_POINTS = 20;
export const MAX_OPTIONS = 4;

/** Points for a right answer after `ms`: 100 straight away, down to 20 once the photo is fully revealed. */
export function pointsFor(ms) {
  const t = Math.min(1, Math.max(0, ms / REVEAL_MS));
  return Math.round(MAX_POINTS - (MAX_POINTS - MIN_POINTS) * t);
}

/** The tagged people of a photo that are also in the people list, as [{ id, name, count }]. */
function taggedPeople(photo, byId) {
  const keys = photo.peopleKeys?.length ? photo.peopleKeys : (photo.people || []).map((name) => personKey(name));
  const seen = new Set();
  const result = [];
  for (const key of keys) {
    const person = byId.get(key);
    if (person && !seen.has(key)) {
      seen.add(key);
      result.push(person);
    }
  }
  return result;
}

/** How many photos could become a round (images with at least one known person, and someone else to pick from). */
export function countQuizPhotos(photos, people) {
  const byId = new Map((people || []).map((person) => [person.id, person]));
  if (byId.size < 2) return 0;
  return photos.filter((photo) => {
    if (photo.isVideo) return false;
    const tagged = taggedPeople(photo, byId);
    return tagged.length > 0 && tagged.length < byId.size;
  }).length;
}

/**
 * Build quiz rounds: [{ photo, answer: person, options: person[] }].
 * Photos with exactly one person come first; answers are spread across people; wrong options are
 * people not tagged in the photo, favouring people with a similar number of photos.
 */
export function buildRounds(photos, people, count = 10, random = Math.random) {
  const list = (people || []).filter((person) => person?.id && person?.name);
  const byId = new Map(list.map((person) => [person.id, person]));
  if (byId.size < 2) return [];

  const singles = new Map(); // person id → photos where they're the only (known) person
  const groups = [];
  for (const photo of photos) {
    if (photo.isVideo) continue;
    const tagged = taggedPeople(photo, byId);
    if (!tagged.length || tagged.length >= byId.size) continue;
    if (tagged.length === 1) {
      const id = tagged[0].id;
      if (!singles.has(id)) singles.set(id, []);
      singles.get(id).push({ photo, tagged });
    } else groups.push({ photo, tagged });
  }

  // Take single-person photos round-robin across people (in random order), so one person doesn't dominate.
  const queues = shuffled([...singles.values()], random).map((items) => shuffled(items, random));
  const picked = [];
  while (picked.length < count && queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      if (picked.length >= count) break;
      if (queue.length) picked.push(queue.pop());
    }
  }
  // Then photos of several people; the answer is whichever of them has been asked about least.
  const asked = new Map();
  picked.forEach(({ tagged }) => asked.set(tagged[0].id, (asked.get(tagged[0].id) || 0) + 1));
  for (const item of shuffled(groups, random)) {
    if (picked.length >= count) break;
    picked.push(item);
  }

  const rounds = picked.map(({ photo, tagged }) => {
    let answer = tagged[0];
    if (tagged.length > 1) {
      const least = Math.min(...tagged.map((person) => asked.get(person.id) || 0));
      const candidates = tagged.filter((person) => (asked.get(person.id) || 0) === least);
      answer = candidates[Math.floor(random() * candidates.length)];
      asked.set(answer.id, (asked.get(answer.id) || 0) + 1);
    }
    const inPhoto = new Set(tagged.map((person) => person.id));
    const others = list.filter((person) => !inPhoto.has(person.id));
    const target = Math.log((answer.count || 1) + 1);
    // Similar photo counts first, with a little randomness; then choose 3 of the closest 6.
    const ranked = others
      .map((person) => ({ person, score: Math.abs(Math.log((person.count || 1) + 1) - target) + random() * 0.6 }))
      .sort((a, b) => a.score - b.score)
      .map((item) => item.person);
    const wrongCount = Math.min(MAX_OPTIONS - 1, ranked.length);
    const wrong = shuffled(ranked.slice(0, Math.max(wrongCount, 6)), random).slice(0, wrongCount);
    return { photo, answer, options: shuffled([answer, ...wrong], random) };
  });
  return shuffled(rounds, random).filter((round) => round.options.length >= 2);
}
