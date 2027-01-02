import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, LoaderCircle, Maximize, Minimize, Music, Pause, Play, Settings2, Shuffle, Volume2, VolumeX, X } from 'lucide-react';
import { formatCount, formatDate, getFullImageSources, getFullImageUrl, getMediaUrl, preloadImage } from '../utils/imageHelpers.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { lockScroll } from '../utils/scrollLock.js';
import { useT } from '../i18n/index.jsx';

const CONTROLS_IDLE_MS = 2800;
const INTRO_MS = 2400;
const MUSIC_VOLUME = 0.8;
const SETTINGS_KEY = 'memories:slideshow';

const TRANSITIONS = [
  { key: 'kenburns', label: 'Ken Burns' },
  { key: 'fade', label: 'Fade' },
  { key: 'slide', label: 'Slide' },
  { key: 'zoom', label: 'Zoom' },
];
const SPEEDS = [3, 5, 8, 12]; // seconds per photo
const DEFAULT_SETTINGS = { transition: 'kenburns', seconds: 5, shuffle: false, music: 'none' };
const DEVICE_MUSIC = 'device';

function loadSettings() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || '{}');
    return {
      transition: TRANSITIONS.some((t) => t.key === saved.transition) ? saved.transition : DEFAULT_SETTINGS.transition,
      seconds: SPEEDS.includes(saved.seconds) ? saved.seconds : DEFAULT_SETTINGS.seconds,
      shuffle: Boolean(saved.shuffle),
      // A song picked from the device can't be remembered across visits.
      music: typeof saved.music === 'string' && saved.music !== DEVICE_MUSIC ? saved.music : 'none',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Indices 0..n-1 in a random order, starting with `first`. */
function shuffledOrder(count, first) {
  const rest = Array.from({ length: count }, (_, i) => i).filter((i) => i !== first);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [first, ...rest];
}

/** Enter/leave animations for each transition style. `custom` is the direction (+1 next, -1 previous). */
const slideVariants = {
  kenburns: { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 1.1, ease: 'easeInOut' } },
  fade: { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.9, ease: 'easeInOut' } },
  slide: {
    initial: (dir) => ({ x: `${dir * 100}%`, opacity: 1 }),
    animate: { x: '0%', opacity: 1 },
    exit: (dir) => ({ x: `${dir * -100}%`, opacity: 1 }),
    transition: { duration: 0.8, ease: [0.65, 0, 0.35, 1] },
  },
  zoom: {
    initial: { opacity: 0, scale: 1.18 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.9 },
    transition: { duration: 1, ease: [0.22, 1, 0.36, 1] },
  },
};

// Ken Burns drifts toward a different corner on each photo.
const KEN_BURNS_ORIGINS = ['20% 30%', '80% 25%', '30% 75%', '75% 70%', '50% 50%'];

function SlideImage({ photo, position, transition, seconds, onReady, onUnavailable }) {
  const sources = useMemo(() => getFullImageSources(photo), [photo]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const kenBurns = transition === 'kenburns';
  const quarter = photo.rotate === 90 || photo.rotate === 270;

  const image = (
    <motion.img
      key={sources[sourceIndex]}
      src={sources[sourceIndex]}
      alt={photo.title}
      referrerPolicy="no-referrer"
      draggable={false}
      onLoad={onReady}
      onError={() => {
        if (sourceIndex + 1 >= sources.length) onUnavailable();
        else setSourceIndex(sourceIndex + 1);
      }}
      initial={{ scale: 1 }}
      animate={{ scale: kenBurns ? 1.09 : 1 }}
      transition={{ duration: seconds + 1.5, ease: 'linear' }}
      style={{
        transformOrigin: kenBurns ? KEN_BURNS_ORIGINS[position % KEN_BURNS_ORIGINS.length] : '50% 50%',
        ...(photo.rotate === 180 ? { rotate: 180 } : {}),
        ...(quarter ? { '--rot': `${photo.rotate}deg` } : {}),
      }}
      className={`h-full w-full select-none object-contain ${quarter ? 'rot-img' : ''}`}
    />
  );
  return quarter ? <span className="rot-frame">{image}</span> : image;
}

function Segmented({ options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-full bg-white/10 p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${value === option.value ? 'bg-white text-stone-900' : 'text-white/75 hover:text-white'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function Slideshow({ photos, startIndex = 0, title, tracks = [], onClose }) {
  const t = useT();
  const containerRef = useRef(null);
  const idleTimerRef = useRef(0);
  const audioRef = useRef(null);
  const fileInputRef = useRef(null);
  const total = photos.length;
  const firstIndex = Math.min(Math.max(startIndex, 0), Math.max(total - 1, 0));

  const [settings, setSettings] = useState(loadSettings);
  const [order, setOrder] = useState(() => (settings.shuffle ? shuffledOrder(total, firstIndex) : null));
  const [position, setPosition] = useState(() => (settings.shuffle ? 0 : firstIndex));
  const [direction, setDirection] = useState(1);
  const [readyPosition, setReadyPosition] = useState(-1);
  const [playing, setPlaying] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showIntro, setShowIntro] = useState(Boolean(title));
  const [muted, setMuted] = useState(false);
  const [deviceSong, setDeviceSong] = useState(null); // { url, name }

  const photoIndex = order ? order[position] : position;
  const photo = photos[photoIndex];
  const isReady = readyPosition === position;
  const { transition, seconds } = settings;

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Not saved; the defaults are used next time.
    }
  }, [settings]);

  const updateSettings = useCallback((patch) => setSettings((current) => ({ ...current, ...patch })), []);

  const toggleShuffle = useCallback(() => {
    // Keep showing the current photo; only what comes after it changes.
    const current = order ? order[position] : position;
    if (settings.shuffle) {
      setOrder(null);
      setPosition(current);
    } else {
      setOrder(shuffledOrder(total, current));
      setPosition(0);
    }
    setReadyPosition(-1);
    updateSettings({ shuffle: !settings.shuffle });
  }, [order, position, settings.shuffle, total, updateSettings]);

  const next = useCallback(() => {
    setDirection(1);
    setPosition((value) => (value + 1) % total);
  }, [total]);
  const prev = useCallback(() => {
    setDirection(-1);
    setPosition((value) => (value - 1 + total) % total);
  }, [total]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else containerRef.current?.requestFullscreen?.().catch(() => {});
  }, []);

  // Advance only after the current slide has loaded and the title card has gone.
  useEffect(() => {
    if (!playing || !isReady || showIntro || total < 2) return undefined;
    const timer = setTimeout(next, seconds * 1000);
    return () => clearTimeout(timer);
  }, [playing, isReady, showIntro, next, total, seconds]);

  useEffect(() => {
    if (!showIntro) return undefined;
    const timer = setTimeout(() => setShowIntro(false), INTRO_MS);
    return () => clearTimeout(timer);
  }, [showIntro]);

  useEffect(() => {
    if (total < 2) return;
    const nextPosition = (position + 1) % total;
    preloadImage(getFullImageUrl(photos[order ? order[nextPosition] : nextPosition]));
  }, [position, order, photos, total]);

  // ---- Music ---------------------------------------------------------------------------------
  const musicUrl = useMemo(() => {
    if (settings.music === DEVICE_MUSIC) return deviceSong?.url || null;
    const track = tracks.find((item) => item.id === settings.music);
    return track ? getMediaUrl(track, getDriveConfig().apiKey) : null;
  }, [settings.music, deviceSong, tracks]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    if (!musicUrl || !playing) {
      audio.pause();
      return undefined;
    }
    // Fade the music in rather than starting at full volume.
    audio.volume = 0;
    let frame = 0;
    const started = performance.now();
    const fade = (now) => {
      // requestAnimationFrame times can be a hair earlier than performance.now(), so clamp at 0.
      audio.volume = Math.min(MUSIC_VOLUME, Math.max(0, ((now - started) / 1500) * MUSIC_VOLUME));
      if (audio.volume < MUSIC_VOLUME) frame = requestAnimationFrame(fade);
    };
    audio.play().then(() => (frame = requestAnimationFrame(fade))).catch(() => {});
    return () => cancelAnimationFrame(frame);
  }, [musicUrl, playing]);

  useEffect(() => () => deviceSong && URL.revokeObjectURL(deviceSong.url), [deviceSong]);

  const pickDeviceSong = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setDeviceSong({ url: URL.createObjectURL(file), name: file.name });
    updateSettings({ music: DEVICE_MUSIC });
  };

  const changeMusic = (value) => {
    if (value === DEVICE_MUSIC) fileInputRef.current?.click();
    else updateSettings({ music: value });
  };

  // ---- Fullscreen, scroll lock, controls ------------------------------------------------------
  useEffect(() => {
    const node = containerRef.current;
    node?.requestFullscreen?.().catch(() => {});
    const handleChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleChange);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, []);

  useEffect(() => lockScroll(), []);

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
      if (target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
      if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') prev();
      else if (event.key === ' ' || event.key === 'k') {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (event.key === 'f') toggleFullscreen();
      else if (event.key === 'm') setMuted((value) => !value);
      else if (event.key === 's') toggleShuffle();
      else if (event.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (!document.fullscreenElement) onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [next, prev, onClose, toggleFullscreen, toggleShuffle, revealControls, settingsOpen]);

  if (!photo) return null;

  const keepControls = controlsVisible || !playing || settingsOpen;
  const controlsClass = `transition-opacity duration-500 ${keepControls ? 'opacity-100' : 'pointer-events-none opacity-0'}`;
  const variant = slideVariants[transition] || slideVariants.fade;
  const hasMusic = Boolean(musicUrl);

  return (
    <motion.div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Photo slideshow')}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      className={`fixed inset-0 z-[60] overflow-hidden bg-black text-white ${keepControls ? '' : 'cursor-none'}`}
    >
      <AnimatePresence initial={false} custom={direction}>
        <motion.div
          key={`${photo.id}-${position}`}
          custom={direction}
          initial={variant.initial}
          animate={variant.animate}
          exit={variant.exit}
          transition={variant.transition}
          className="absolute inset-0 flex items-center justify-center"
        >
          <SlideImage
            photo={photo}
            position={position}
            transition={transition}
            seconds={seconds}
            onReady={() => setReadyPosition(position)}
            onUnavailable={() => (total > 1 ? next() : setReadyPosition(position))}
          />
        </motion.div>
      </AnimatePresence>

      {!isReady && !showIntro && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <LoaderCircle className="h-8 w-8 animate-spin text-white/60" />
        </div>
      )}

      {/* Title card at the start of an album, person or favorites slideshow (shown at once, fades out). */}
      <AnimatePresence initial={false}>
        {showIntro && (
          <motion.div
            key="intro"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8 }}
            className="absolute inset-0 z-10 flex cursor-pointer flex-col items-center justify-center bg-black px-6 text-center"
            onClick={() => setShowIntro(false)}
          >
            <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.15 }} className="font-display text-5xl font-semibold tracking-tight sm:text-7xl">
              {title}
            </motion.p>
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 0.7 }} transition={{ duration: 0.9, delay: 0.5 }} className="mt-4 text-sm uppercase tracking-[0.3em]">
              {t.plural(total, '1 photo', '{count} photos')}
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Progress */}
      <div className="absolute inset-x-0 top-0 h-0.5 bg-white/10">
        {playing && isReady && !showIntro && total > 1 && (
          <motion.div key={position} className="h-full bg-white/80" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: seconds, ease: 'linear' }} />
        )}
      </div>

      <div className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-4 pb-10 pt-4 sm:px-6 ${controlsClass}`}>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{photo.caption ? photo.caption.split('\n')[0] : photo.title}</p>
          <p className="mt-0.5 text-xs text-white/60">
            {formatCount(position + 1)} / {formatCount(total)}
            {photo.displayDate ? ` · ${formatDate(photo.displayDate)}` : ''}
          </p>
        </div>
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label={t('Exit slideshow')} title={t('Exit (Esc)')}>
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className={`absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-3 bg-gradient-to-t from-black/60 to-transparent px-3 pb-6 pt-16 ${controlsClass}`}>
        <AnimatePresence>
          {settingsOpen && (
            <motion.div
              key="settings"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="w-[min(26rem,100%)] space-y-4 rounded-3xl border border-white/10 bg-stone-900/90 p-5 backdrop-blur-xl"
              role="group"
              aria-label={t('Slideshow settings')}
            >
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.16em] text-white/50">{t('Transition')}</p>
                <Segmented label={t('Transition')} value={transition} onChange={(value) => updateSettings({ transition: value })} options={TRANSITIONS.map((item) => ({ value: item.key, label: t(item.label) }))} />
              </div>
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.16em] text-white/50">{t('Time per photo')}</p>
                <Segmented label={t('Time per photo')} value={seconds} onChange={(value) => updateSettings({ seconds: value })} options={SPEEDS.map((s) => ({ value: s, label: t('{seconds}s', { seconds: s }) }))} />
              </div>
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="slideshow-music" className="text-[11px] uppercase tracking-[0.16em] text-white/50">
                  {t('Music')}
                </label>
                <select
                  id="slideshow-music"
                  value={settings.music === DEVICE_MUSIC && !deviceSong ? 'none' : settings.music}
                  onChange={(event) => changeMusic(event.target.value)}
                  className="h-9 min-w-0 max-w-[15rem] flex-1 cursor-pointer rounded-full border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:border-white/40 [&>option]:bg-stone-900"
                >
                  <option value="none">{t('No music')}</option>
                  {tracks.map((track) => (
                    <option key={track.id} value={track.id}>
                      {track.title}
                    </option>
                  ))}
                  <option value={DEVICE_MUSIC}>{deviceSong ? t('On this device: {name}', { name: deviceSong.name }) : t('Choose a song on this device…')}</option>
                </select>
                <input ref={fileInputRef} type="file" accept="audio/*" className="hidden" onChange={pickDeviceSong} />
              </div>
              {!tracks.length && <p className="text-xs text-white/45">{t('Tip: put MP3 files in the Google Drive folder to offer them here for everyone.')}</p>}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex items-center gap-1 rounded-full bg-white/10 p-1.5 backdrop-blur-md">
          <button type="button" onClick={prev} className="icon-btn-dark" aria-label={t('Previous photo')}>
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setPlaying((value) => !value)}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-ink transition-transform hover:scale-105"
            aria-label={playing ? t('Pause slideshow') : t('Play slideshow')}
          >
            {playing ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="ml-0.5 h-5 w-5" fill="currentColor" />}
          </button>
          <button type="button" onClick={next} className="icon-btn-dark" aria-label={t('Next photo')}>
            <ChevronRight className="h-5 w-5" />
          </button>
          <span className="mx-1 h-6 w-px bg-white/20" />
          <button
            type="button"
            onClick={toggleShuffle}
            className={`icon-btn-dark ${settings.shuffle ? 'bg-white/20 text-white' : ''}`}
            aria-pressed={settings.shuffle}
            aria-label={t('Shuffle')}
            title={t('Shuffle (S)')}
          >
            <Shuffle className="h-4.5 w-4.5" />
          </button>
          {hasMusic && (
            <button type="button" onClick={() => setMuted((value) => !value)} className="icon-btn-dark" aria-label={muted ? t('Unmute music') : t('Mute music')} title={t('Mute (M)')}>
              {muted ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSettingsOpen((open) => !open)}
            className={`icon-btn-dark ${settingsOpen ? 'bg-white/20 text-white' : ''}`}
            aria-expanded={settingsOpen}
            aria-label={t('Slideshow settings')}
            title={t('Transition, speed and music')}
          >
            {hasMusic ? <Music className="h-4.5 w-4.5" /> : <Settings2 className="h-4.5 w-4.5" />}
          </button>
          <button type="button" onClick={toggleFullscreen} className="icon-btn-dark" aria-label={isFullscreen ? t('Exit fullscreen') : t('Enter fullscreen')}>
            {isFullscreen ? <Minimize className="h-4.5 w-4.5" /> : <Maximize className="h-4.5 w-4.5" />}
          </button>
        </div>
      </div>

      <audio ref={audioRef} src={musicUrl || undefined} loop muted={muted} preload="auto" />
    </motion.div>
  );
}
