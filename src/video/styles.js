/**
 * Editing styles for highlight videos. Each style decides the pacing (beats per photo), the transitions,
 * the colour look, film texture and how titles are animated.
 */

/** Colour looks, applied once to each photo when it is loaded (not per frame). */
export const LOOKS = {
  vivid: { label: 'Vivid', filter: 'saturate(1.35) contrast(1.08) brightness(1.03)' },
  warmFilm: { label: 'Warm Film', filter: 'sepia(0.22) saturate(1.12) contrast(1.06)', tint: ['rgba(255,170,90,0.14)', 'soft-light'], lift: 'rgba(42,28,14,0.10)' },
  golden: { label: 'Golden Hour', filter: 'saturate(1.18) contrast(1.06) brightness(1.04)', tint: ['rgba(255,186,84,0.18)', 'soft-light'] },
  mono: { label: 'Black & White', filter: 'grayscale(1) contrast(1.16) brightness(1.03)' },
  vintage: { label: 'Vintage', filter: 'sepia(0.45) saturate(0.85) contrast(0.95) brightness(1.04)', tint: ['rgba(120,92,60,0.14)', 'multiply'], lift: 'rgba(64,48,32,0.15)' },
  pastel: { label: 'Soft Pastel', filter: 'saturate(0.82) brightness(1.07) contrast(0.9)', tint: ['rgba(255,226,240,0.14)', 'screen'] },
};

export const STYLES = [
  {
    key: 'celebration',
    name: 'Celebration',
    tagline: 'Fast cuts, flashes and vivid colour',
    bestFor: 'Festivals, parties',
    swatch: ['#ff9a3c', '#ff4f7b', '#ffd23f'],
    look: 'vivid',
    beatPattern: [2, 2, 1, 1, 2, 4],
    secondsPerBeat: 0.5, // used when there is no music
    transitions: ['flash', 'zoomThrough', 'cut', 'whip', 'flash', 'cut'],
    transitionBeats: 0.6,
    motion: 0.13,
    punch: true,
    grain: 0,
    vignette: 0.28,
    titleStyle: 'pop',
    accent: '#ffd23f',
  },
  {
    key: 'nostalgic',
    name: 'Nostalgic',
    tagline: 'Slow, warm film look with grain',
    bestFor: 'Family, old memories',
    swatch: ['#c58b4c', '#8a5a3b', '#e9c79a'],
    look: 'warmFilm',
    beatPattern: [4, 4, 4, 6],
    secondsPerBeat: 0.75,
    transitions: ['crossfade', 'lightLeak', 'filmBurn', 'blurDissolve'],
    transitionBeats: 1.6,
    motion: 0.08,
    punch: false,
    grain: 0.1,
    vignette: 0.6,
    titleStyle: 'serif',
    accent: '#f3d3a3',
  },
  {
    key: 'elegant',
    name: 'Elegant',
    tagline: 'Soft fades and pastel tones',
    bestFor: 'Weddings, events',
    swatch: ['#f2d4dc', '#cdb8e6', '#f7ead7'],
    look: 'pastel',
    beatPattern: [4, 4, 4, 4, 6],
    secondsPerBeat: 0.75,
    transitions: ['blurDissolve', 'crossfade', 'lightLeak', 'crossfade'],
    transitionBeats: 1.8,
    motion: 0.07,
    punch: false,
    grain: 0.03,
    vignette: 0.32,
    titleStyle: 'serifLight',
    accent: '#fff4f7',
  },
  {
    key: 'energetic',
    name: 'Energetic',
    tagline: 'Beat-synced punches and whip pans',
    bestFor: 'Trips, team outings',
    swatch: ['#ffb347', '#3fa7ff', '#1b1f3b'],
    look: 'golden',
    beatPattern: [2, 1, 1, 2, 2, 1, 1, 4],
    secondsPerBeat: 0.45,
    transitions: ['whip', 'cut', 'zoomThrough', 'whip', 'flash', 'cut'],
    transitionBeats: 0.45,
    motion: 0.12,
    punch: true,
    grain: 0.025,
    vignette: 0.3,
    titleStyle: 'bold',
    accent: '#ffb347',
  },
];

export const FORMATS = {
  portrait: { label: 'Portrait 9:16', short: 'Portrait', width: 1080, height: 1920, hint: 'Stories, reels, WhatsApp status' },
  landscape: { label: 'Landscape 16:9', short: 'Landscape', width: 1920, height: 1080, hint: 'TV, YouTube, laptops' },
  square: { label: 'Square 1:1', short: 'Square', width: 1080, height: 1080, hint: 'Instagram feed' },
};

export const FPS = 30;
export const MAX_DURATION = 180; // seconds
export const MAX_PHOTOS = 120;

export const getStyle = (key) => STYLES.find((style) => style.key === key) || STYLES[0];
