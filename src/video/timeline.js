import { FPS, MAX_DURATION, MAX_PHOTOS } from './styles.js';

const INTRO_SECONDS = 2.6;
const OUTRO_SECONDS = 3;
const NEAR_DUPLICATE_MS = 4000;
const MIN_SEGMENT = 0.45;
const MAX_SEGMENT = 7;
const MAX_CLIP_SECONDS = 5; // a video clip plays for at most this long
const CAPTION_SECONDS = 2.2; // photos with a caption stay up at least this long
export const MAX_CLIP_BYTES = 250 * 1024 * 1024; // larger videos are too slow to stream and seek

const monthFormatter = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const shortMonth = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });

/** Small seeded random generator, so the same photos and style always give the same edit. */
function seededRandom(seedText) {
  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) seed = Math.imul(seed ^ seedText.charCodeAt(i), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const timeOf = (photo) => photo.displayDate?.getTime() ?? 0;

/** How good a photo is as a highlight: favourites, people, captions and resolution count. */
function score(photo, favoriteIds) {
  let value = 0;
  if (favoriteIds?.has(photo.id)) value += 4;
  value += Math.min(photo.people?.length || 0, 4) * 0.8;
  if (photo.caption) value += 1.2;
  if (photo.width && photo.height) value += Math.min((photo.width * photo.height) / 12e6, 1);
  if (photo.isVideo) value += 3; // asked-for clips should make the cut: they bring the edit to life
  return value;
}

/** Videos that can be used as clips: not too big to stream. */
export const isUsableClip = (item) => item.isVideo && (!item.size || item.size <= MAX_CLIP_BYTES);

/** Oldest → newest, with bursts of near-identical shots reduced to the best one. */
function storyOrder(photos, favoriteIds, includeVideos) {
  const sorted = photos.filter((photo) => (photo.isVideo ? includeVideos && isUsableClip(photo) : true)).sort((a, b) => timeOf(a) - timeOf(b));
  const result = [];
  for (const photo of sorted) {
    const previous = result[result.length - 1];
    const burst = previous && !photo.isVideo && !previous.isVideo && photo.takenAt && previous.takenAt && Math.abs(timeOf(photo) - timeOf(previous)) < NEAR_DUPLICATE_MS && photo.albumId === previous.albumId;
    if (!burst) result.push(photo);
    else if (score(photo, favoriteIds) > score(previous, favoriteIds)) result[result.length - 1] = photo;
  }
  return result;
}

/** Keep `count` photos spread across the whole story, choosing the best one from each stretch. */
function spreadPick(photos, count, favoriteIds) {
  if (photos.length <= count) return photos;
  const picked = [];
  for (let i = 0; i < count; i += 1) {
    const from = Math.floor((i * photos.length) / count);
    const to = Math.floor(((i + 1) * photos.length) / count);
    let best = photos[from];
    for (let j = from; j < to; j += 1) if (score(photos[j], favoriteIds) > score(best, favoriteIds)) best = photos[j];
    picked.push(best);
  }
  return picked;
}

function dateRange(photos) {
  const dated = photos.filter((photo) => photo.displayDate);
  if (!dated.length) return '';
  const first = dated[0].displayDate;
  const last = dated[dated.length - 1].displayDate;
  const a = shortMonth.format(first);
  const b = shortMonth.format(last);
  return a === b ? monthFormatter.format(first) : `${a} – ${b}`;
}

/**
 * How each photo moves on screen, based on its shape compared with the video frame:
 * wide photos pan across, very tall/wide ones float over a blurred copy, the rest push in or out.
 */
function chooseMotion(photo, frameRatio, index, style, random) {
  const ratio = photo.aspectRatio || 1.5;
  const relative = ratio / frameRatio;
  const amount = style.motion;
  const direction = index % 2 ? 1 : -1;
  if (relative > 1.3 && relative < 2.8) return { mode: 'cover', kind: 'panX', direction, amount };
  if (relative < 0.78 && relative > 0.55 && frameRatio > 1) return { mode: 'cover', kind: 'panY', direction, amount };
  if (relative >= 2.8 || relative <= 0.55 || (relative < 0.78 && frameRatio > 1)) return { mode: 'contain', kind: 'float', direction, amount };
  const corners = [
    [-0.6, -0.5],
    [0.6, -0.4],
    [-0.5, 0.5],
    [0.5, 0.45],
    [0, 0],
  ];
  const [fx, fy] = corners[Math.floor(random() * corners.length)];
  return { mode: 'cover', kind: index % 3 === 2 ? 'pushOut' : 'pushIn', focusX: fx, focusY: fy, amount };
}

/**
 * Build the edit: which photos, in what order, when each one starts and ends (on the beat),
 * the transition into it, how it moves, captions, and the opening and closing cards.
 *
 * @param {object} options
 * @param {Array} options.photos candidate photos
 * @param {object} options.style from STYLES
 * @param {object|null} options.music result of findBeats() (+ buffer), or null for no music
 * @param {{ width: number, height: number }} options.format
 * @param {string} options.title
 * @param {Set} [options.favoriteIds]
 * @param {Array} [options.order] photos chosen and ordered by hand (otherwise picked automatically)
 * @param {Map} [options.captions] photo id → caption to show instead of its own ('' for none)
 * @param {boolean} [options.includeVideos] use video clips too
 */
export function buildTimeline({ photos, style, music, format, title, favoriteIds, order = null, captions = null, includeVideos = false }) {
  const random = seededRandom(`${style.key}:${photos.map((photo) => photo.id).join(',')}`);
  const frameRatio = format.width / format.height;
  const multiplier = music ? (music.bpm > 150 ? 2 : music.bpm < 85 ? 0.5 : 1) : 1;
  const period = music ? music.period : style.secondsPerBeat;
  const beats = music ? music.beats : [];
  const beatTime = (k) => {
    if (k < beats.length) return beats[k];
    const last = beats.length ? beats[beats.length - 1] : 0;
    return last + (k - Math.max(beats.length - 1, 0)) * period;
  };
  const firstBeatAtOrAfter = (time) => {
    let k = 0;
    while (beatTime(k) < time - 1e-6) k += 1;
    return k;
  };

  // How many photos fit: within the song (if any) and the overall cap.
  const pattern = style.beatPattern.map((beatsPerPhoto) => Math.max(1, Math.round(beatsPerPhoto * multiplier)));
  const averageSeconds = (pattern.reduce((a, b) => a + b, 0) / pattern.length) * period;
  const limit = Math.min(music ? music.duration : MAX_DURATION, MAX_DURATION);
  const fitCount = Math.max(2, Math.floor((limit - INTRO_SECONDS - OUTRO_SECONDS) / averageSeconds));
  const story = storyOrder(photos, favoriteIds, includeVideos);
  const manual = Boolean(order?.length);
  const chosen = manual ? order.slice(0, MAX_PHOTOS) : spreadPick(story, Math.min(fitCount, MAX_PHOTOS), favoriteIds);
  const stills = chosen.filter((photo) => !photo.isVideo);

  // The best photo opens the video behind the title (the first one, when the order was chosen by hand).
  const hero = manual ? stills[0] || null : [...stills].sort((a, b) => score(b, favoriteIds) - score(a, favoriteIds))[0] || null;
  const sequence = !manual && chosen.length > 3 ? chosen.filter((photo) => photo !== hero) : chosen;

  const segments = [];
  let k = firstBeatAtOrAfter(INTRO_SECONDS);
  segments.push({ kind: 'intro', photo: hero, start: 0, end: beatTime(k), motion: { mode: 'cover', kind: 'pushOut', focusX: 0, focusY: 0, amount: style.motion * 0.8 } });

  let previousMonth = null;
  sequence.forEach((photo, i) => {
    const isLast = i === sequence.length - 1;
    let count = pattern[i % pattern.length];
    if (isLast) count = Math.max(count * 2, Math.round(4 * multiplier)); // a slower, lingering ending
    let end = beatTime(k + count);
    const start = beatTime(k);
    // Keep every photo on screen long enough to see, and not forever.
    while (end - start < MIN_SEGMENT) end = beatTime(k + (count += 1));
    while (end - start > MAX_SEGMENT && count > 1) end = beatTime(k + (count -= 1));
    const caption = captions?.has(photo.id) ? captions.get(photo.id).trim() : photo.caption;
    const customCaption = Boolean(captions?.get(photo.id)?.trim());
    let clip = null;
    if (photo.isVideo) {
      // Clips stay on screen for a few seconds of real footage, skipping a shaky first second.
      const length = (photo.duration || 4000) / 1000;
      const clipStart = length > 6 ? 1 : 0;
      const wanted = Math.min(MAX_CLIP_SECONDS, Math.max(1.5, length - clipStart));
      while (end - start < wanted - 1e-6) end = beatTime(k + (count += 1));
      while (end - start > wanted + period && count > 1) end = beatTime(k + (count -= 1));
      clip = { start: clipStart, length };
    } else if (customCaption) {
      while (end - start < CAPTION_SECONDS) end = beatTime(k + (count += 1));
    }
    k += count;

    const month = photo.displayDate ? monthFormatter.format(photo.displayDate) : null;
    let lower = null;
    if (caption && (customCaption || end - start >= 1.8)) lower = { kind: 'caption', text: caption.split('\n')[0].slice(0, 70) };
    else if (month && month !== previousMonth && end - start >= 1.4) lower = { kind: 'date', text: month };
    if (month) previousMonth = month;

    const motion = chooseMotion(photo, frameRatio, i, style, random);
    if (clip) motion.amount *= 0.35; // footage already moves
    segments.push({ kind: 'photo', photo, start, end, motion, lower, clip });
  });

  const outroStart = beatTime(k);
  const duration = Math.min(outroStart + OUTRO_SECONDS, MAX_DURATION + OUTRO_SECONDS);
  segments.push({ kind: 'outro', photo: [...sequence].reverse().find((photo) => !photo.isVideo) || hero, start: outroStart, end: duration, motion: { mode: 'cover', kind: 'pushIn', focusX: 0, focusY: 0, amount: 0.05 } });

  // Transition into every segment after the first, centred on the cut.
  for (let i = 1; i < segments.length; i += 1) {
    const previous = segments[i - 1];
    const current = segments[i];
    let type;
    if (current.kind === 'outro') type = 'crossfade';
    else if (previous.kind === 'intro') type = style.titleStyle === 'pop' || style.titleStyle === 'bold' ? 'flash' : 'crossfade';
    else type = style.transitions[Math.floor(random() * style.transitions.length)];
    const room = Math.min(current.end - current.start, previous.end - previous.start) * 0.45;
    const wanted = type === 'cut' ? 0 : Math.max(0.2, style.transitionBeats * period);
    current.transition = { type, duration: Math.min(wanted, room, type === 'crossfade' && current.kind === 'outro' ? 1.2 : 99), direction: random() < 0.5 ? -1 : 1 };
  }

  // Accents on the loudest beats (and on hard cuts) for the punchy styles.
  const punches = [];
  if (style.punch) {
    segments.forEach((segment) => segment.transition?.type === 'cut' && punches.push(segment.start));
    if (music?.strength?.length) {
      music.beats.forEach((time, i) => {
        if (time > segments[0].end && time < outroStart && music.strength[i] > 0.8) punches.push(time);
      });
    }
    punches.sort((a, b) => a - b);
  }

  return {
    fps: FPS,
    width: format.width,
    height: format.height,
    duration,
    segments,
    punches,
    title: title || 'Our memories',
    subtitle: [dateRange(chosen), `${chosen.length} moments`].filter(Boolean).join('  ·  '),
    photoCount: chosen.length,
    clipCount: chosen.length - stills.length,
    availableCount: story.length,
    chosen, // in story order, for the "Choose photos" list
    manual,
    bpm: music?.confident ? music.bpm : null,
  };
}
