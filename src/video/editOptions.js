/**
 * Editing options for the highlight video studio, on top of the chosen style:
 * pacing, transitions, camera motion, photo fit, text, colour adjustments, music start and quality.
 * The defaults reproduce the style exactly, so nothing changes until an option is touched.
 */

export const DEFAULT_EDIT = {
  pace: 'normal', // slow | normal | fast
  transition: 'auto', // auto (the style's mix) or one transition for every cut
  motion: 'normal', // none | gentle | normal | strong
  fit: 'auto', // auto | fill | whole
  length: 'auto', // auto (fit the song, or up to 3 minutes) or seconds as a string
  order: 'story', // story | newest | shuffle (automatic picks only)
  titleStyle: 'auto',
  subtitle: '', // '' = automatic (dates · moments)
  showSubtitle: true,
  captions: true,
  dates: true,
  dateStamp: false,
  endTitle: '', // '' = the video title
  endLine: 'Made with Memories',
  corner: '',
  beatSync: true,
  beatZoom: 'auto', // auto | on | off
  quality: '1080', // 1080 | 720
};

export const DEFAULT_ADJUST = {
  brightness: 0, // -100 … 100
  contrast: 0,
  saturation: 0,
  warmth: 0, // cool -100 … 100 warm
  vignette: null, // null = the style's amount, otherwise 0 … 100
  grain: null,
};

export const PACES = [
  { key: 'slow', label: 'Slow', factor: 1.6 },
  { key: 'normal', label: 'Normal', factor: 1 },
  { key: 'fast', label: 'Fast', factor: 0.6 },
];

export const TRANSITIONS = [
  { key: 'auto', label: 'Style mix' },
  { key: 'crossfade', label: 'Crossfade', beats: 1.4 },
  { key: 'blurDissolve', label: 'Soft blur', beats: 1.6 },
  { key: 'whip', label: 'Slide (whip pan)', beats: 0.5 },
  { key: 'zoomThrough', label: 'Zoom through', beats: 0.7 },
  { key: 'flash', label: 'White flash', beats: 0.6 },
  { key: 'lightLeak', label: 'Light leak', beats: 1.6 },
  { key: 'filmBurn', label: 'Film burn', beats: 1.4 },
  { key: 'cut', label: 'Straight cut', beats: 0.6 },
];

export const MOTIONS = [
  { key: 'none', label: 'Still', factor: 0 },
  { key: 'gentle', label: 'Gentle', factor: 0.5 },
  { key: 'normal', label: 'Normal', factor: 1 },
  { key: 'strong', label: 'Strong', factor: 1.7 },
];

export const FITS = [
  { key: 'auto', label: 'Auto', hint: 'Fill the frame, or float photos that are a very different shape' },
  { key: 'fill', label: 'Fill', hint: 'Every photo fills the frame (edges may be cropped)' },
  { key: 'whole', label: 'Whole', hint: 'Show every photo in full over a blurred background' },
];

export const LENGTHS = [
  { key: 'auto', label: 'Auto' },
  { key: '15', label: '15s' },
  { key: '30', label: '30s' },
  { key: '60', label: '1 min' },
  { key: '90', label: '90s' },
];

export const ORDERS = [
  { key: 'story', label: 'Oldest first' },
  { key: 'newest', label: 'Newest first' },
  { key: 'shuffle', label: 'Shuffle' },
];

export const TITLE_STYLES = [
  { key: 'auto', label: 'Style default' },
  { key: 'pop', label: 'Pop (glowing capitals)' },
  { key: 'bold', label: 'Bold capitals' },
  { key: 'serif', label: 'Classic italic' },
  { key: 'serifLight', label: 'Light serif' },
];

export const QUALITIES = [
  { key: '1080', label: 'Full HD 1080p', hint: 'Sharpest' },
  { key: '720', label: 'HD 720p', hint: 'Smaller file, faster to make' },
];

/** Per-photo time on screen, chosen in the photo list. */
export const HOLDS = [
  { key: 'auto', label: 'Auto', factor: 1 },
  { key: 'short', label: 'Short', factor: 0.5 },
  { key: 'long', label: 'Long', factor: 2 },
];

const VIGNETTE_MAX = 0.8;
const GRAIN_MAX = 0.2;

const factorOf = (list, key) => list.find((item) => item.key === key)?.factor ?? 1;
export const paceFactor = (key) => factorOf(PACES, key);
export const holdFactor = (key) => factorOf(HOLDS, key);

/** Slider position (0–100) for the style's own vignette and grain. */
export const styleVignette = (style) => Math.round((style.vignette / VIGNETTE_MAX) * 100);
export const styleGrain = (style) => Math.round((style.grain / GRAIN_MAX) * 100);

/** The style with the edit's overrides applied: what the timeline and renderer work from. */
export function applyEdit(style, edit, adjust) {
  const chosen = edit.transition === 'auto' ? null : TRANSITIONS.find((item) => item.key === edit.transition);
  return {
    ...style,
    transitions: chosen ? [chosen.key] : style.transitions,
    // One transition everywhere gets its own natural length (a whip is quick, a dissolve slow).
    transitionBeats: chosen ? chosen.beats : style.transitionBeats,
    motion: style.motion * factorOf(MOTIONS, edit.motion),
    punch: edit.beatZoom === 'auto' ? style.punch : edit.beatZoom === 'on',
    titleStyle: edit.titleStyle === 'auto' ? style.titleStyle : edit.titleStyle,
    vignette: adjust.vignette === null ? style.vignette : (adjust.vignette / 100) * VIGNETTE_MAX,
    grain: adjust.grain === null ? style.grain : (adjust.grain / 100) * GRAIN_MAX,
  };
}

const round = (value) => Math.round(value * 1000) / 1000;

/** The colour look with brightness, contrast, saturation and warmth added. */
export function adjustLook(look, adjust) {
  const { brightness, contrast, saturation, warmth } = adjust;
  if (!brightness && !contrast && !saturation && !warmth) return look;
  const extra = [
    brightness ? `brightness(${round(1 + brightness / 250)})` : '',
    contrast ? `contrast(${round(1 + contrast / 250)})` : '',
    saturation ? `saturate(${round(1 + saturation / 100)})` : '',
  ].filter(Boolean);
  const strength = round((Math.abs(warmth) / 100) * 0.32);
  return {
    ...look,
    filter: [look.filter, ...extra].filter(Boolean).join(' ') || undefined,
    warmth: warmth ? [warmth > 0 ? `rgba(255,146,52,${strength})` : `rgba(52,136,255,${strength})`, 'soft-light'] : undefined,
  };
}

/** The song from `start` seconds on, with its beats moved to match. */
export function trimMusic(music, start) {
  if (!music || !start || start <= 0) return music;
  const { buffer } = music;
  const offset = Math.min(Math.floor(start * buffer.sampleRate), buffer.length - buffer.sampleRate);
  if (offset <= 0) return music;
  const trimmed = new AudioBuffer({ length: buffer.length - offset, numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate });
  for (let c = 0; c < buffer.numberOfChannels; c += 1) trimmed.copyToChannel(buffer.getChannelData(c).subarray(offset), c);
  const seconds = offset / buffer.sampleRate;
  const beats = [];
  const strength = [];
  music.beats.forEach((time, i) => {
    if (time < seconds) return;
    beats.push(time - seconds);
    if (music.strength?.length) strength.push(music.strength[i]);
  });
  return { ...music, buffer: trimmed, beats, strength, duration: trimmed.duration, start: seconds };
}

/** The export size for a shape at the chosen quality (even numbers, as encoders need). */
export function exportFormat(format, quality) {
  if (quality !== '720') return format;
  const scale = 720 / Math.min(format.width, format.height);
  const even = (value) => Math.round((value * scale) / 2) * 2;
  return { ...format, width: even(format.width), height: even(format.height) };
}
