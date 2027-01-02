import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Clock, ImagePlus, LoaderCircle, Maximize, Minimize, Pause, Play, QrCode, RefreshCw, Settings2, Shuffle, Sparkles, X } from 'lucide-react';
import QRCode from 'qrcode';
import FallbackImage from './FallbackImage.jsx';
import { formatDate, getFullImageSources } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';

/**
 * Live event wall: a full-screen photo display for a TV or projector at a party or wedding.
 * It re-fetches the library every so often (through onRefresh) and shows newly added photos first.
 */

const SETTINGS_KEY = 'memories:eventwall';
const CONTROLS_IDLE_MS = 3000;
const BANNER_MS = 6000;
const LOAD_TIMEOUT_MS = 15000;
const POLAROID_PILE = 8;
const HISTORY_LIMIT = 200;
const MAX_PRIORITY = 40; // at most this many new photos jump the queue at once
const SPOT_SIZE = 2400;
const TILE_SIZE = 1200;

const MODES = [
  { value: 'spotlight', label: 'Spotlight' },
  { value: 'mosaic', label: 'Mosaic' },
  { value: 'polaroids', label: 'Polaroids' },
];
const SPEEDS = [
  { value: 10, label: 'Slow' },
  { value: 7, label: 'Normal' },
  { value: 4, label: 'Fast' },
];
const REFRESH_CHOICES = [
  { value: 30, label: '30 s' },
  { value: 60, label: '1 min' },
  { value: 300, label: '5 min' },
];
const DEFAULT_SETTINGS = { mode: 'spotlight', seconds: 7, refresh: 60, shuffle: false, clock: true, qr: true };

// Ken Burns drifts toward a different corner on each photo.
const KEN_BURNS_ORIGINS = ['20% 30%', '80% 25%', '30% 75%', '75% 70%', '50% 40%'];
// File names straight from a camera or phone say nothing, so they're not shown as a headline.
const CAMERA_NAME = /^(img|dsc|dscn|dscf|pxl|mvimg|vid|photo|image|screenshot|whatsapp|wa\d|signal|gopr|p\d{5,}|\d{4,})/i;

const clockFormatter = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const listFormatter = typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(undefined, { style: 'long', type: 'conjunction' }) : null;

function loadSettings() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || '{}');
    return {
      mode: MODES.some((m) => m.value === saved.mode) ? saved.mode : DEFAULT_SETTINGS.mode,
      seconds: SPEEDS.some((s) => s.value === saved.seconds) ? saved.seconds : DEFAULT_SETTINGS.seconds,
      refresh: REFRESH_CHOICES.some((r) => r.value === saved.refresh) ? saved.refresh : DEFAULT_SETTINGS.refresh,
      shuffle: Boolean(saved.shuffle),
      clock: saved.clock !== false,
      qr: saved.qr !== false,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function readViewport() {
  if (typeof window === 'undefined') return { w: 1280, h: 720 };
  return { w: window.innerWidth || 1280, h: window.innerHeight || 720 };
}

function shuffleArray(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

let sequence = 0;
function nextSeq() {
  sequence += 1;
  return sequence;
}

/** Loads the first source that works (decoded and cached); resolves with its URL, or null. */
function loadFirstSource(sources) {
  return new Promise((resolve) => {
    let index = 0;
    const tryNext = () => {
      if (index >= sources.length) {
        resolve(null);
        return;
      }
      const src = sources[index];
      index += 1;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      let settled = false;
      const timer = setTimeout(() => finish(false), LOAD_TIMEOUT_MS);
      function finish(ok) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok) {
          tryNext();
          return;
        }
        const decoded = typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
        decoded.then(() => resolve(src));
      }
      img.onload = () => finish(true);
      img.onerror = () => finish(false);
      img.src = src;
    };
    tryNext();
  });
}

/** The source that already loaded first, then the rest as fallbacks. */
function entrySources(entry) {
  const all = getFullImageSources(entry.photo, entry.size);
  return [entry.src, ...all.filter((src) => src !== entry.src)];
}

/** Grid for the Mosaic: 3×2 landscape, 2×3 portrait, 4×3 on very large screens; fewer tiles for small libraries. */
function mosaicLayout({ w, h }, available) {
  const portrait = h > w;
  let cols = portrait ? 2 : 3;
  let rows = portrait ? 3 : 2;
  if (!portrait && w >= 1800 && h >= 1000) {
    cols = 4;
    rows = 3;
  }
  const slots = cols * rows;
  const count = Math.min(slots, available);
  if (count < slots) {
    if (portrait) cols = count <= 2 ? 1 : 2;
    else cols = count === 4 ? 2 : Math.min(Math.max(count, 1), 3);
    rows = Math.max(1, Math.ceil(count / cols));
  }
  return { cols, rows, count };
}

function headlineFor(photo) {
  const caption = photo.caption
    ?.split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  if (caption) return caption;
  const title = photo.title?.trim();
  return title && !CAMERA_NAME.test(title) ? title : '';
}

function peopleLine(people) {
  if (!people?.length) return '';
  const names = people.slice(0, 6);
  const text = listFormatter ? listFormatter.format(names) : names.join(', ');
  return `With ${text}${people.length > 6 ? ` +${people.length - 6}` : ''}`;
}

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function exitFullscreen() {
  try {
    const result = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen?.();
    result?.catch?.(() => {});
  } catch {
    // Not supported; nothing to do.
  }
}

// ---- Small pieces ----------------------------------------------------------------------------

function Segmented({ options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-full bg-white/10 p-1 backdrop-blur-md">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors sm:px-3.5 sm:py-2 sm:text-sm ${value === option.value ? 'bg-white text-stone-900' : 'text-white/75 hover:text-white'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange, icon: Icon }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${checked ? 'bg-white text-stone-900' : 'bg-white/10 text-white/75 hover:text-white'}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

function JustAdded({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-amber-300 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-900 shadow-lg sm:text-xs ${className}`}>
      <Sparkles className="h-3 w-3" />
      Just added
    </span>
  );
}

function QrCard({ dataUrl, url, large = false }) {
  return (
    <div className={`rounded-2xl bg-white p-2.5 text-center text-stone-900 shadow-2xl sm:p-3 ${large ? 'w-56 sm:w-72' : 'w-24 sm:w-36 lg:w-44'}`}>
      {dataUrl ? (
        <img src={dataUrl} alt={`QR code linking to ${url}`} className="aspect-square w-full" draggable={false} />
      ) : (
        <div className="aspect-square w-full animate-pulse rounded-lg bg-stone-200" />
      )}
      <p className={`mt-1.5 font-semibold leading-tight ${large ? 'text-lg' : 'text-[11px] sm:text-sm'}`}>Add your photos</p>
      {large && <p className="mt-1 text-sm text-stone-500">Scan with your phone camera</p>}
    </div>
  );
}

// ---- Spotlight -------------------------------------------------------------------------------

function SpotlightSlide({ entry, seconds, viewRatio }) {
  const { photo } = entry;
  const sources = useMemo(() => entrySources(entry), [entry]);
  // Photos close to the screen's shape fill it; others sit over a blurred copy of themselves.
  const fits = Boolean(photo.aspectRatio) && Math.abs(Math.log(photo.aspectRatio / viewRatio)) < 0.2;
  const origin = KEN_BURNS_ORIGINS[entry.seq % KEN_BURNS_ORIGINS.length];

  return (
    <motion.div
      className="absolute inset-0 overflow-hidden"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 1.6, ease: 'easeInOut' }}
    >
      {!fits && (
        <FallbackImage
          sources={sources}
          alt=""
          aria-hidden="true"
          loading="eager"
          rotate={photo.rotate}
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-2xl"
        />
      )}
      <motion.div
        className="absolute inset-0"
        initial={{ scale: 1 }}
        animate={{ scale: 1.1 }}
        transition={{ duration: seconds + 4, ease: 'linear' }}
        style={{ transformOrigin: origin }}
      >
        <FallbackImage
          sources={sources}
          alt={headlineFor(photo) || photo.title || 'Photo'}
          loading="eager"
          rotate={photo.rotate}
          className={`absolute inset-0 h-full w-full ${fits ? 'object-cover' : 'object-contain'}`}
        />
      </motion.div>
    </motion.div>
  );
}

function SpotlightDetails({ entry }) {
  const { photo } = entry;
  const headline = headlineFor(photo);
  const meta = [peopleLine(photo.people), photo.displayDate ? formatDate(photo.displayDate) : '', photo.albumName || ''].filter(Boolean);
  if (!headline && !meta.length && !entry.fresh) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.9, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="absolute bottom-0 left-0 max-w-full"
    >
      {entry.fresh && <JustAdded className="mb-3" />}
      {headline && <p className="line-clamp-2 font-display text-3xl font-semibold leading-tight tracking-tight drop-shadow-lg sm:text-5xl lg:text-6xl">{headline}</p>}
      {meta.length > 0 && (
        <p className="mt-2 text-xs uppercase tracking-[0.2em] text-white/75 drop-shadow sm:text-sm">
          {meta.map((part, index) => (
            <span key={part}>
              {index > 0 && <span className="mx-2 text-white/40">·</span>}
              {part}
            </span>
          ))}
        </p>
      )}
    </motion.div>
  );
}

// ---- Mosaic ----------------------------------------------------------------------------------

function MosaicTile({ entry }) {
  const { photo } = entry;
  const sources = useMemo(() => entrySources(entry), [entry]);
  const headline = headlineFor(photo);
  return (
    <motion.div
      className="absolute inset-0 overflow-hidden"
      initial={{ opacity: 0, scale: 1.12 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
    >
      <motion.div
        className="absolute inset-0"
        initial={{ scale: 1 }}
        animate={{ scale: 1.08 }}
        transition={{ duration: 30, ease: 'linear' }}
        style={{ transformOrigin: KEN_BURNS_ORIGINS[entry.seq % KEN_BURNS_ORIGINS.length] }}
      >
        <FallbackImage sources={sources} alt={headline || photo.title || 'Photo'} loading="eager" rotate={photo.rotate} className="absolute inset-0 h-full w-full object-cover" />
      </motion.div>
      {entry.fresh && <JustAdded className="absolute left-2 top-2 sm:left-3 sm:top-3" />}
      {headline && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-8 sm:px-4 sm:pb-3">
          <p className="truncate font-display text-base font-semibold sm:text-2xl">{headline}</p>
        </div>
      )}
    </motion.div>
  );
}

// ---- Polaroids -------------------------------------------------------------------------------

function Polaroid({ entry, age }) {
  const { photo } = entry;
  const sources = useMemo(() => entrySources(entry), [entry]);
  const ratio = Math.min(Math.max(photo.aspectRatio || 4 / 3, 0.66), 1.6);
  const headline = headlineFor(photo);
  const label = headline || peopleLine(photo.people).replace(/^With /, '');
  return (
    <motion.div
      className="relative bg-[#fbfaf7] p-[3.5%] pb-[14%] shadow-[0_30px_60px_-15px_rgba(0,0,0,0.85)] [grid-area:1/1]"
      style={{ width: `min(72vw, calc(58vh * ${ratio.toFixed(3)}), 80vh)`, zIndex: entry.seq }}
      initial={{ opacity: 0, scale: 1.6, x: entry.dx, y: entry.dy - 60, rotate: entry.tilt * 2.5, filter: 'brightness(1)' }}
      animate={{ opacity: 1, scale: 1, x: entry.dx, y: entry.dy, rotate: entry.tilt, filter: `brightness(${(1 - age * 0.07).toFixed(2)})` }}
      exit={{ opacity: 0, scale: 0.94, transition: { duration: 1.2, ease: 'easeInOut' } }}
      transition={{ default: { type: 'spring', stiffness: 60, damping: 13, mass: 1.1 }, opacity: { duration: 0.5 }, filter: { duration: 1.2 } }}
    >
      <div className="relative w-full overflow-hidden bg-stone-200" style={{ aspectRatio: ratio }}>
        <FallbackImage sources={sources} alt={headline || photo.title || 'Photo'} loading="eager" rotate={photo.rotate} className="absolute inset-0 h-full w-full object-cover" />
      </div>
      {label && (
        <p className="absolute inset-x-0 bottom-0 flex h-[14%] items-center justify-center truncate px-[6%] font-display text-[clamp(0.8rem,2.4vmin,1.75rem)] italic text-stone-700">
          <span className="truncate">{label}</span>
        </p>
      )}
      {entry.fresh && <JustAdded className="absolute -top-3 left-1/2 -translate-x-1/2 -rotate-3" />}
    </motion.div>
  );
}

// ---- The wall --------------------------------------------------------------------------------

export default function EventWall({ photos, title, uploadUrl, onRefresh, onExit }) {
  const rootRef = useRef(null);
  const idleTimerRef = useRef(0);
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const lastFailedRef = useRef(false);
  const knownRef = useRef(null); // ids already seen (present when the wall opened, or since)
  const queueRef = useRef([]); // new ids to show next
  const byIdRef = useRef(new Map());
  const orderRef = useRef([]);
  const cursorRef = useRef(-1);
  const lastSlotRef = useRef(-1);
  const prevShuffleRef = useRef(null);
  const onRefreshRef = useRef(onRefresh);
  const onExitRef = useRef(onExit);

  const images = useMemo(() => (photos || []).filter((photo) => photo && !photo.isVideo), [photos]);

  const [settings, setSettings] = useState(loadSettings);
  const { mode, seconds, refresh, shuffle } = settings;
  const [playing, setPlaying] = useState(true);
  const [step, setStep] = useState(0);
  const [spot, setSpotState] = useState({ items: [], pos: -1 });
  const [tiles, setTilesState] = useState([]);
  const [pile, setPileState] = useState([]);
  const [banner, setBanner] = useState(null);
  const [viewport, setViewport] = useState(readViewport);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [refreshing, setRefreshing] = useState(false);

  const canFullscreen = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const layout = mosaicLayout(viewport, images.length);
  const tileCount = layout.count;

  // State that async steps read without waiting for a render.
  const spotRef = useRef(spot);
  const tilesRef = useRef(tiles);
  const pileRef = useRef(pile);
  const setSpot = useCallback((update) => {
    spotRef.current = typeof update === 'function' ? update(spotRef.current) : update;
    setSpotState(spotRef.current);
  }, []);
  const setTiles = useCallback((update) => {
    tilesRef.current = typeof update === 'function' ? update(tilesRef.current) : update;
    setTilesState(tilesRef.current);
  }, []);
  const setPile = useCallback((update) => {
    pileRef.current = typeof update === 'function' ? update(pileRef.current) : update;
    setPileState(pileRef.current);
  }, []);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
    onExitRef.current = onExit;
  }, [onRefresh, onExit]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Not saved; the defaults are used next time.
    }
  }, [settings]);

  const updateSettings = useCallback((patch) => setSettings((current) => ({ ...current, ...patch })), []);

  // ---- New photos ----------------------------------------------------------------------------
  useEffect(() => {
    const byId = new Map(images.map((photo) => [photo.id, photo]));
    byIdRef.current = byId;
    queueRef.current = queueRef.current.filter((id) => byId.has(id));
    if (!knownRef.current) {
      knownRef.current = new Set(byId.keys());
      return;
    }
    const known = knownRef.current;
    const added = images.filter((photo) => !known.has(photo.id));
    if (!added.length) return;
    added.forEach((photo) => known.add(photo.id));
    // Newest first in the library; play a burst of uploads in the order they were added.
    const ids = added
      .slice(0, MAX_PRIORITY)
      .map((photo) => photo.id)
      .reverse()
      .filter((id) => !queueRef.current.includes(id));
    queueRef.current = [...queueRef.current, ...ids];
    setBanner({ count: added.length, key: Date.now() });
  }, [images]);

  useEffect(() => {
    if (!banner) return undefined;
    const timer = setTimeout(() => setBanner(null), BANNER_MS);
    return () => clearTimeout(timer);
  }, [banner]);

  // Playback order: newest first, or shuffled (kept stable across refreshes; new ids slot in at random).
  useEffect(() => {
    const ids = images.map((photo) => photo.id);
    const toggled = prevShuffleRef.current !== null && prevShuffleRef.current !== shuffle;
    prevShuffleRef.current = shuffle;
    const previous = orderRef.current;
    const currentId = previous[cursorRef.current];
    let next;
    if (!shuffle) next = ids;
    else if (toggled || !previous.length) next = shuffleArray(ids);
    else {
      const present = new Set(ids);
      const inOrder = new Set(previous);
      next = previous.filter((id) => present.has(id));
      ids.filter((id) => !inOrder.has(id)).forEach((id) => next.splice(Math.floor(Math.random() * (next.length + 1)), 0, id));
    }
    orderRef.current = next;
    cursorRef.current = currentId ? next.indexOf(currentId) : -1;
  }, [images, shuffle]);

  /** The next photo to show: new arrivals first, then the regular order. */
  const pickNext = useCallback((exclude) => {
    const byId = byIdRef.current;
    while (queueRef.current.length) {
      const id = queueRef.current.shift();
      const photo = byId.get(id);
      if (photo && !exclude.has(id)) return { photo, fresh: true };
    }
    const order = orderRef.current;
    for (let i = 0; i < order.length; i += 1) {
      cursorRef.current = (cursorRef.current + 1) % order.length;
      const photo = byId.get(order[cursorRef.current]);
      if (photo && !exclude.has(photo.id)) return { photo, fresh: false };
    }
    return null;
  }, []);

  /** Picks and preloads the next photo; skips ones that fail to load. */
  const loadEntry = useCallback(
    async (excludeIds, size) => {
      const skip = new Set(excludeIds);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const pick = pickNext(skip);
        if (!pick) return null;
        const src = await loadFirstSource(getFullImageSources(pick.photo, size));
        if (!mountedRef.current) return null;
        const seq = nextSeq();
        if (src) return { key: `w${seq}`, seq, photo: pick.photo, src, size, fresh: pick.fresh };
        skip.add(pick.photo.id);
      }
      return null;
    },
    [pickNext],
  );

  const finishStep = useCallback((ok) => {
    busyRef.current = false;
    lastFailedRef.current = !ok;
    if (mountedRef.current) setStep((value) => value + 1);
  }, []);

  const advance = useCallback(
    async (dir = 1) => {
      if (busyRef.current || !byIdRef.current.size) return;
      busyRef.current = true;
      let ok = true;
      try {
        if (mode === 'spotlight') {
          const { items, pos } = spotRef.current;
          if (dir < 0) {
            if (pos > 0) setSpot({ items, pos: pos - 1 });
            return;
          }
          // Step forward through history, unless new photos are waiting.
          if (pos < items.length - 1 && !queueRef.current.length) {
            setSpot({ items, pos: pos + 1 });
            return;
          }
          const current = items[pos];
          const entry = await loadEntry(current ? [current.photo.id] : [], SPOT_SIZE);
          if (!entry) {
            ok = false;
            return;
          }
          setSpot((state) => {
            const list = [...state.items.slice(0, state.pos + 1), entry].slice(-HISTORY_LIMIT);
            return { items: list, pos: list.length - 1 };
          });
        } else if (mode === 'mosaic') {
          const visible = tilesRef.current.slice(0, tileCount);
          const entry = await loadEntry(
            visible.map((tile) => tile.photo.id),
            TILE_SIZE,
          );
          if (!entry) {
            ok = false;
            return;
          }
          setTiles((list) => {
            const shown = list.slice(0, tileCount);
            if (shown.length < tileCount) return [...shown, entry];
            // Replace one of the tiles that has been up longest (so a "Just added" tile stays a while).
            const oldest = shown
              .map((tile, index) => ({ index, seq: tile.seq }))
              .sort((a, b) => a.seq - b.seq)
              .slice(0, Math.max(1, Math.ceil(shown.length / 2)))
              .map((item) => item.index);
            const candidates = oldest.length > 1 ? oldest.filter((index) => index !== lastSlotRef.current) : oldest;
            const slot = candidates[Math.floor(Math.random() * candidates.length)];
            lastSlotRef.current = slot;
            const copy = [...shown];
            copy[slot] = entry;
            return copy;
          });
        } else {
          const ids = pileRef.current.map((item) => item.photo.id);
          const exclude = byIdRef.current.size > ids.length ? ids : ids.slice(-1);
          const entry = await loadEntry(exclude, TILE_SIZE);
          if (!entry) {
            ok = false;
            return;
          }
          const spreadX = Math.min(viewport.w * 0.16, 220);
          const spreadY = Math.min(viewport.h * 0.08, 90);
          const tilt = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 8);
          const print = { ...entry, dx: (Math.random() * 2 - 1) * spreadX, dy: (Math.random() * 2 - 1) * spreadY, tilt };
          setPile((list) => [...list, print].slice(-POLAROID_PILE));
        }
      } finally {
        finishStep(ok);
      }
    },
    [mode, tileCount, viewport, loadEntry, setSpot, setTiles, setPile, finishStep],
  );

  /** Fills empty Mosaic tiles at once (loaded in parallel). */
  const fillMosaic = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    let ok = false;
    try {
      const have = tilesRef.current.slice(0, tileCount);
      const exclude = new Set(have.map((tile) => tile.photo.id));
      const picks = [];
      for (let i = have.length; i < tileCount; i += 1) {
        const pick = pickNext(exclude);
        if (!pick) break;
        exclude.add(pick.photo.id);
        picks.push(pick);
      }
      const loaded = await Promise.all(
        picks.map(async (pick) => {
          const src = await loadFirstSource(getFullImageSources(pick.photo, TILE_SIZE));
          if (!src) return null;
          const seq = nextSeq();
          return { key: `w${seq}`, seq, photo: pick.photo, src, size: TILE_SIZE, fresh: pick.fresh };
        }),
      );
      if (!mountedRef.current) return;
      const ready = loaded.filter(Boolean);
      if (ready.length) {
        ok = true;
        setTiles((list) => [...list.slice(0, tileCount), ...ready].slice(0, tileCount));
      }
    } finally {
      finishStep(ok);
    }
  }, [tileCount, pickNext, setTiles, finishStep]);

  // A failed load pauses the instant fill (the timer retries); a new layout or library gets a fresh try.
  useEffect(() => {
    lastFailedRef.current = false;
  }, [mode, images.length]);

  // First content for the current layout (and Mosaic tiles when there's room for more).
  useEffect(() => {
    if (!images.length || busyRef.current || lastFailedRef.current) return;
    if (mode === 'spotlight' && spot.pos < 0) advance(1);
    else if (mode === 'polaroids' && !pile.length) advance(1);
    else if (mode === 'mosaic' && tiles.length < tileCount) fillMosaic();
  }, [mode, images.length, spot.pos, pile.length, tiles.length, tileCount, step, advance, fillMosaic]);

  // The steady rhythm: one change every `seconds`, restarted after each change.
  useEffect(() => {
    if (!playing || !images.length) return undefined;
    const timer = setTimeout(() => advance(1), seconds * 1000);
    return () => clearTimeout(timer);
  }, [playing, images.length, seconds, step, advance]);

  // ---- Refresh -------------------------------------------------------------------------------
  useEffect(() => {
    const id = setInterval(() => {
      try {
        Promise.resolve(onRefreshRef.current?.()).catch(() => {});
      } catch {
        // The next interval tries again.
      }
    }, refresh * 1000);
    return () => clearInterval(id);
  }, [refresh]);

  const checkNow = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([Promise.resolve(onRefreshRef.current?.()), new Promise((resolve) => setTimeout(resolve, 900))]);
    } catch {
      // Shown photos stay as they are.
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, []);

  // ---- QR code, clock, viewport --------------------------------------------------------------
  useEffect(() => {
    if (!uploadUrl) {
      setQrDataUrl('');
      return undefined;
    }
    let cancelled = false;
    QRCode.toDataURL(uploadUrl, { width: 480, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1c1917', light: '#ffffff' } })
      .then((value) => !cancelled && setQrDataUrl(value))
      .catch(() => !cancelled && setQrDataUrl(''));
    return () => {
      cancelled = true;
    };
  }, [uploadUrl]);

  useEffect(() => {
    if (!settings.clock) return undefined;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(id);
  }, [settings.clock]);

  useEffect(() => {
    const handleResize = () => setViewport(readViewport());
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  // ---- Fullscreen, wake lock, scroll lock, focus ---------------------------------------------
  const toggleFullscreen = useCallback(() => {
    try {
      if (fullscreenElement()) {
        exitFullscreen();
        return;
      }
      const node = rootRef.current;
      const result = node?.requestFullscreen ? node.requestFullscreen() : node?.webkitRequestFullscreen?.();
      result?.catch?.(() => {});
    } catch {
      // Not supported here.
    }
  }, []);

  useEffect(() => {
    const handleChange = () => setIsFullscreen(Boolean(fullscreenElement()));
    document.addEventListener('fullscreenchange', handleChange);
    document.addEventListener('webkitfullscreenchange', handleChange);
    const node = rootRef.current;
    return () => {
      document.removeEventListener('fullscreenchange', handleChange);
      document.removeEventListener('webkitfullscreenchange', handleChange);
      if (node && fullscreenElement() === node) exitFullscreen();
    };
  }, []);

  useEffect(() => {
    let lock = null;
    let disposed = false;
    const request = async () => {
      try {
        if (!navigator.wakeLock?.request || document.visibilityState !== 'visible') return;
        if (lock && !lock.released) return;
        const next = await navigator.wakeLock.request('screen');
        if (disposed) next.release().catch(() => {});
        else lock = next;
      } catch {
        // Not supported or not allowed; the screen may sleep.
      }
    };
    request();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') request();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      try {
        lock?.release?.().catch(() => {});
      } catch {
        // Already released.
      }
    };
  }, []);

  useEffect(() => lockScroll(), []);

  useEffect(() => {
    rootRef.current?.focus?.({ preventScroll: true });
  }, []);

  // ---- Controls ------------------------------------------------------------------------------
  const revealControls = useCallback(() => {
    setControlsVisible(true);
    clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => setControlsVisible(false), CONTROLS_IDLE_MS);
  }, []);

  useEffect(() => {
    revealControls();
    return () => clearTimeout(idleTimerRef.current);
  }, [revealControls]);

  useEffect(() => {
    const handleKey = (event) => {
      revealControls();
      const target = event.target;
      const tag = target instanceof HTMLElement ? target.tagName : '';
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return;
      if (event.key === 'Escape') {
        if (fullscreenElement()) return; // the browser leaves fullscreen first
        event.preventDefault();
        if (settingsOpen) setSettingsOpen(false);
        else onExitRef.current?.();
      } else if (event.key === ' ' || event.key === 'Spacebar') {
        if (tag === 'BUTTON') return; // let the focused button handle it
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        advance(1);
      } else if (event.key === 'ArrowLeft' && mode === 'spotlight') {
        event.preventDefault();
        advance(-1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [advance, mode, revealControls, settingsOpen]);

  // ---- Render --------------------------------------------------------------------------------
  const hasPhotos = images.length > 0;
  const keepControls = controlsVisible || settingsOpen || !playing || !hasPhotos;
  const controlsClass = `transition-opacity duration-500 ${keepControls ? 'opacity-100' : 'pointer-events-none opacity-0'}`;
  const small = viewport.w < 640;
  const viewRatio = viewport.w / Math.max(viewport.h, 1);
  const currentSpot = spot.items[spot.pos] || null;
  const showQrCorner = Boolean(uploadUrl) && settings.qr && hasPhotos;
  const liftBottom = keepControls ? (small ? 200 : 120) : small ? 20 : 40;
  const contentReady = mode === 'spotlight' ? Boolean(currentSpot) : mode === 'mosaic' ? tiles.length > 0 : pile.length > 0;

  return (
    <motion.div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Live event wall"
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
      onMouseMove={revealControls}
      onPointerDown={revealControls}
      onTouchStart={revealControls}
      className={`fixed inset-0 z-[80] overflow-hidden bg-black text-white outline-none ${keepControls ? '' : 'cursor-none'}`}
    >
      {/* Stage */}
      {!hasPhotos ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-y-auto px-6 pb-40 pt-20 text-center">
          <motion.div
            animate={{ scale: [1, 1.08, 1], opacity: [0.8, 1, 0.8] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white/10"
          >
            <ImagePlus className="h-7 w-7" />
          </motion.div>
          <div className="max-w-full">
            {title && <p className="break-words font-display text-4xl font-semibold tracking-tight sm:text-6xl">{title}</p>}
            <p className="mt-3 text-base text-white/70 sm:text-xl">Waiting for the first photos…</p>
          </div>
          {uploadUrl && <QrCard dataUrl={qrDataUrl} url={uploadUrl} large />}
        </div>
      ) : mode === 'spotlight' ? (
        <>
          <AnimatePresence>{currentSpot && <SpotlightSlide key={currentSpot.key} entry={currentSpot} seconds={seconds} viewRatio={viewRatio} />}</AnimatePresence>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
          <div
            className="pointer-events-none absolute left-5 z-10 transition-[bottom] duration-500 sm:left-10"
            style={{ bottom: liftBottom, right: showQrCorner ? (small ? 124 : 220) : small ? 20 : 40 }}
          >
            <AnimatePresence>{currentSpot && <SpotlightDetails key={currentSpot.key} entry={currentSpot} />}</AnimatePresence>
          </div>
        </>
      ) : mode === 'mosaic' ? (
        <div
          className="absolute inset-0 grid gap-1.5 p-1.5 sm:gap-3 sm:p-3"
          style={{ gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: tileCount }, (_, slot) => {
            const tile = tiles[slot];
            return (
              <div key={slot} className="relative min-h-0 min-w-0 overflow-hidden rounded-lg bg-white/5 sm:rounded-2xl">
                <AnimatePresence>{tile && <MosaicTile key={tile.key} entry={tile} />}</AnimatePresence>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="absolute inset-0 grid place-items-center overflow-hidden" style={{ background: 'radial-gradient(ellipse at center, #2a2420 0%, #0c0a09 75%)' }}>
          <AnimatePresence>
            {pile.map((print, index) => (
              <Polaroid key={print.key} entry={print} age={pile.length - 1 - index} />
            ))}
          </AnimatePresence>
        </div>
      )}

      {hasPhotos && !contentReady && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <LoaderCircle className="h-8 w-8 animate-spin text-white/60" />
        </div>
      )}

      {/* Title with a "Live" dot */}
      <div className="pointer-events-none absolute left-3 top-3 z-30 flex max-w-[calc(100%-8rem)] items-center gap-2 rounded-full bg-black/40 px-3 py-1.5 text-xs backdrop-blur-md sm:left-6 sm:top-6 sm:max-w-[50%] sm:text-sm">
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
        </span>
        <span className="shrink-0 font-semibold uppercase tracking-[0.18em]">Live</span>
        {title && <span className="truncate text-white/75">{title}</span>}
      </div>

      {/* Clock */}
      {settings.clock && (
        <p className="pointer-events-none absolute right-3 top-2 z-30 font-display text-3xl font-semibold tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)] sm:right-6 sm:top-4 sm:text-5xl" aria-label="Current time">
          {clockFormatter.format(now)}
        </p>
      )}

      {/* "New photos" banner */}
      <AnimatePresence>
        {banner && (
          <motion.div
            key={banner.key}
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-x-0 top-14 z-40 flex justify-center px-4 sm:top-6"
            role="status"
          >
            <p className="flex max-w-full items-center gap-2 rounded-full bg-amber-300 px-4 py-2 text-sm font-semibold text-stone-900 shadow-2xl sm:px-5 sm:py-2.5 sm:text-base">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {banner.count === 1 ? 'A new photo just arrived' : `${banner.count} new photos just arrived`}
              </span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QR card for guests */}
      {showQrCorner && (
        <div className="pointer-events-none absolute right-3 z-30 transition-[bottom] duration-500 sm:right-6" style={{ bottom: liftBottom }}>
          <QrCard dataUrl={qrDataUrl} url={uploadUrl} />
        </div>
      )}

      {/* Controls */}
      <div className={`absolute inset-x-0 bottom-0 z-40 flex flex-col items-center gap-3 bg-gradient-to-t from-black/70 to-transparent px-3 pb-4 pt-16 sm:pb-6 ${controlsClass}`}>
        <AnimatePresence>
          {settingsOpen && (
            <motion.div
              key="settings"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="max-h-[50vh] w-[min(28rem,100%)] space-y-4 overflow-y-auto rounded-3xl border border-white/10 bg-stone-900/90 p-5 backdrop-blur-xl"
              role="group"
              aria-label="Wall settings"
            >
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.16em] text-white/50">Speed</p>
                <Segmented label="Speed" value={seconds} onChange={(value) => updateSettings({ seconds: value })} options={SPEEDS.map((s) => ({ value: s.value, label: `${s.label} · ${s.value}s` }))} />
              </div>
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.16em] text-white/50">Check for new photos every</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Segmented label="Check for new photos every" value={refresh} onChange={(value) => updateSettings({ refresh: value })} options={REFRESH_CHOICES} />
                  <button
                    type="button"
                    onClick={checkNow}
                    disabled={refreshing}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:text-white disabled:cursor-default disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    {refreshing ? 'Checking…' : 'Check now'}
                  </button>
                </div>
              </div>
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.16em] text-white/50">Show</p>
                <div className="flex flex-wrap gap-2">
                  <Toggle label="Clock" icon={Clock} checked={settings.clock} onChange={(value) => updateSettings({ clock: value })} />
                  {uploadUrl && <Toggle label="Upload QR code" icon={QrCode} checked={settings.qr} onChange={(value) => updateSettings({ qr: value })} />}
                  <Toggle label="Shuffle" icon={Shuffle} checked={shuffle} onChange={(value) => updateSettings({ shuffle: value })} />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
          {hasPhotos && (
            <div className="flex items-center gap-1 rounded-full bg-white/10 p-1.5 backdrop-blur-md">
              {mode === 'spotlight' && (
                <button type="button" onClick={() => advance(-1)} disabled={spot.pos <= 0} className="icon-btn-dark disabled:cursor-default disabled:opacity-40" aria-label="Previous photo">
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setPlaying((value) => !value)}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-stone-900 transition-transform hover:scale-105"
                aria-label={playing ? 'Pause wall' : 'Resume wall'}
                title="Pause / resume (Space)"
              >
                {playing ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="ml-0.5 h-5 w-5" fill="currentColor" />}
              </button>
              <button type="button" onClick={() => advance(1)} className="icon-btn-dark" aria-label="Next photo">
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}

          <Segmented label="Wall layout" value={mode} onChange={(value) => updateSettings({ mode: value })} options={MODES} />

          <div className="flex items-center gap-1 rounded-full bg-white/10 p-1.5 backdrop-blur-md">
            <button
              type="button"
              onClick={() => updateSettings({ shuffle: !shuffle })}
              className={`icon-btn-dark ${shuffle ? 'bg-white/20 text-white' : ''}`}
              aria-pressed={shuffle}
              aria-label="Shuffle"
              title="Shuffle"
            >
              <Shuffle className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen((open) => !open)}
              className={`icon-btn-dark ${settingsOpen ? 'bg-white/20 text-white' : ''}`}
              aria-expanded={settingsOpen}
              aria-label="Wall settings"
              title="Speed, updates, clock and QR code"
            >
              <Settings2 className="h-4.5 w-4.5" />
            </button>
            {canFullscreen && (
              <button type="button" onClick={toggleFullscreen} className="icon-btn-dark" aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'} title={isFullscreen ? 'Exit full screen' : 'Full screen'}>
                {isFullscreen ? <Minimize className="h-4.5 w-4.5" /> : <Maximize className="h-4.5 w-4.5" />}
              </button>
            )}
            <button type="button" onClick={() => onExitRef.current?.()} className="icon-btn-dark" aria-label="Exit event wall" title="Exit (Esc)">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
