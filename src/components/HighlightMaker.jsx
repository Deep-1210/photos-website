import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Clapperboard, Download, Film, ListOrdered, LoaderCircle, Music, Pause, Play, RotateCcw, Share2, Sparkles, X } from 'lucide-react';
import PhotoChooser from './PhotoChooser.jsx';
import { FORMATS, LOOKS, STYLES, getStyle } from '../video/styles.js';
import { buildTimeline, isUsableClip } from '../video/timeline.js';
import { HighlightRenderer, loadVideoFonts } from '../video/renderer.js';
import { ImageStore } from '../video/imageStore.js';
import { decodeAudio, findBeats } from '../video/beats.js';
import { canEncodeFast, encodeFast, prepareSoundtrack, recordRealtime } from '../video/encoder.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { formatBytes, formatCount, getMediaUrl } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';

const DEVICE_MUSIC = 'device';
const PREVIEW_SCALE = 0.5; // the preview canvas is half the export size

const formatTime = (seconds) => {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};
const fileName = (title, extension) => `${(title || 'Memories').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Memories'}.${extension}`;

function Section({ title, children, aside }) {
  return (
    <section>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * Highlight video studio: pick a style, look, song, title and shape; preview it live; export an MP4.
 * Everything happens in the browser.
 */
export default function HighlightMaker({ photos, title: initialTitle, tracks = [], favoriteIds, onClose, onToast }) {
  const apiKey = getDriveConfig().apiKey;
  const [styleKey, setStyleKey] = useState('celebration');
  const [lookKey, setLookKey] = useState('auto');
  const [formatKey, setFormatKey] = useState('portrait');
  const [musicKey, setMusicKey] = useState(() => tracks[0]?.id || 'none');
  const [deviceSong, setDeviceSong] = useState(null); // File
  const [titleText, setTitleText] = useState(initialTitle || 'Our memories');
  const [music, setMusic] = useState(null); // findBeats() result + buffer + name
  const [musicStatus, setMusicStatus] = useState('idle'); // idle | loading | error
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [phase, setPhase] = useState('edit'); // edit | preparing | rendering | done | error
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null); // { url, blob, extension, size }
  const [errorText, setErrorText] = useState('');
  const [realtime, setRealtime] = useState(false);
  const [order, setOrder] = useState(null); // photo ids chosen and ordered by hand, or null for automatic
  const [captions, setCaptions] = useState(() => new Map()); // photo id → caption typed here
  const [includeVideos, setIncludeVideos] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const rendererRef = useRef(null);

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const playbackRef = useRef(null); // { raf, source, context, startedAt }
  const timeRef = useRef(-1); // -1 until the first frame: then it opens on the title, not the fade from black

  const style = getStyle(styleKey);
  const look = LOOKS[lookKey === 'auto' ? style.look : lookKey];
  const format = FORMATS[formatKey];
  const [store] = useState(() => new ImageStore({ apiKey, look }));
  store.setLook(look);

  const photoMap = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos]);
  const clipCount = useMemo(() => photos.filter(isUsableClip).length, [photos]);
  const candidates = useMemo(() => photos.filter((photo) => !photo.isVideo || isUsableClip(photo)), [photos]);
  const orderedPhotos = useMemo(() => (order ? order.map((id) => photoMap.get(id)).filter(Boolean) : null), [order, photoMap]);
  const timeline = useMemo(
    () =>
      buildTimeline({
        photos,
        style,
        music,
        format,
        title: titleText.trim() || 'Our memories',
        favoriteIds,
        order: orderedPhotos,
        captions,
        includeVideos: includeVideos || Boolean(orderedPhotos?.some((photo) => photo.isVideo)),
      }),
    [photos, style, music, format, titleText, favoriteIds, orderedPhotos, captions, includeVideos],
  );
  const setCaption = useCallback((id, text) => {
    setCaptions((current) => {
      const next = new Map(current);
      if (text) next.set(id, text);
      else next.delete(id);
      return next;
    });
  }, []);
  // `look` is a dependency so a new look redraws the preview.
  const renderer = useMemo(() => new HighlightRenderer({ timeline, style, store }), [timeline, style, store, look]);
  rendererRef.current = renderer;
  const busy = phase === 'preparing' || phase === 'rendering';
  const locked = busy || phase === 'done'; // settings wait until "Make changes"

  useEffect(() => lockScroll(), []);
  useEffect(() => {
    loadVideoFonts();
  }, []);

  // ---- Music: load the song and find its beat ---------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    if (musicKey === 'none' || (musicKey === DEVICE_MUSIC && !deviceSong)) {
      setMusic(null);
      setMusicStatus('idle');
      return undefined;
    }
    setMusicStatus('loading');
    const track = tracks.find((item) => item.id === musicKey);
    const load = musicKey === DEVICE_MUSIC ? deviceSong.arrayBuffer() : fetch(getMediaUrl(track, apiKey)).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    });
    load
      .then(decodeAudio)
      .then((buffer) => {
        if (cancelled) return;
        setMusic({ ...findBeats(buffer), buffer, name: musicKey === DEVICE_MUSIC ? deviceSong.name : track.title });
        setMusicStatus('idle');
      })
      .catch(() => {
        if (cancelled) return;
        setMusic(null);
        setMusicStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [musicKey, deviceSong, tracks, apiKey]);

  // ---- Preview ----------------------------------------------------------------------------------
  const drawAt = useCallback(
    async (t) => {
      await renderer.prepareFrame(t);
      const canvas = canvasRef.current;
      if (canvas) renderer.draw(canvas.getContext('2d'), t, PREVIEW_SCALE);
    },
    [renderer],
  );

  const stopPlayback = useCallback(() => {
    const playback = playbackRef.current;
    if (!playback) return;
    cancelAnimationFrame(playback.raf);
    try {
      playback.source?.stop();
    } catch {
      // already stopped
    }
    playback.context?.close?.();
    rendererRef.current?.syncClips(0, null); // pause any playing clips
    playbackRef.current = null;
    setPlaying(false);
  }, []);

  const startPlayback = useCallback(async () => {
    stopPlayback();
    const from = timeRef.current >= timeline.duration - 0.1 ? 0 : timeRef.current;
    await renderer.ensure(from, 3);
    const playback = { raf: 0 };
    if (music) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const context = new AudioCtx();
      const source = context.createBufferSource();
      source.buffer = music.buffer;
      source.loop = timeline.duration > music.buffer.duration; // a hand-picked edit can outlast the song
      const gain = context.createGain();
      const fadeAt = Math.max(0, timeline.duration - 2.5 - from);
      gain.gain.setValueAtTime(1, context.currentTime + fadeAt);
      gain.gain.linearRampToValueAtTime(0, context.currentTime + Math.max(fadeAt + 0.01, timeline.duration - from));
      source.connect(gain).connect(context.destination);
      source.start(0, from % music.buffer.duration);
      playback.context = context;
      playback.source = source;
      playback.clock = () => context.currentTime;
    } else {
      playback.clock = () => performance.now() / 1000;
    }
    playback.startedAt = playback.clock() - from;
    playbackRef.current = playback;
    setPlaying(true);
    let lastUi = 0;
    const tick = () => {
      if (playbackRef.current !== playback) return;
      const t = playback.clock() - playback.startedAt;
      if (t >= timeline.duration) {
        timeRef.current = 0;
        setTime(0);
        stopPlayback();
        drawAt(0);
        return;
      }
      renderer.ensure(t + 1.2, 3);
      renderer.syncClips(t, true);
      const canvas = canvasRef.current;
      if (canvas) renderer.draw(canvas.getContext('2d'), t, PREVIEW_SCALE);
      timeRef.current = t;
      if (performance.now() - lastUi > 120) {
        lastUi = performance.now();
        setTime(t);
      }
      playback.raf = requestAnimationFrame(tick);
    };
    playback.raf = requestAnimationFrame(tick);
  }, [music, renderer, timeline.duration, stopPlayback, drawAt]);

  // Any change to the edit stops playback and redraws the current frame.
  useEffect(() => {
    stopPlayback();
    const intro = timeline.segments[0];
    const start = timeRef.current < 0 ? Math.min(1.6, (intro.end - intro.start) * 0.55) : timeRef.current;
    const t = Math.min(start, Math.max(0, timeline.duration - 0.05));
    timeRef.current = t;
    setTime(t);
    drawAt(t);
  }, [timeline, renderer, stopPlayback, drawAt]);

  const seek = (t) => {
    const wasPlaying = Boolean(playbackRef.current);
    stopPlayback();
    timeRef.current = t;
    setTime(t);
    if (wasPlaying) startPlayback();
    else drawAt(t);
  };

  // ---- Export -----------------------------------------------------------------------------------
  const create = async () => {
    stopPlayback();
    const controller = new AbortController();
    abortRef.current = controller;
    setErrorText('');
    setProgress(0);
    setPhase('preparing');
    try {
      await loadVideoFonts();
      const needed = [...new Map(timeline.segments.filter((segment) => segment.photo).map((segment) => [segment.photo.id, segment.photo])).values()];
      await store.preload(needed, (done, total) => setProgress(done / total), controller.signal);
      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      const loaded = await Promise.all(needed.map((photo) => store.fetchBlob(photo)));
      if (!loaded.some(Boolean)) throw new Error('The photos couldn’t be downloaded from Google Drive.');

      setPhase('rendering');
      setProgress(0);
      const soundtrack = music ? await prepareSoundtrack(music.buffer, timeline.duration) : null;
      const exportRenderer = new HighlightRenderer({ timeline, style, store });
      const options = { timeline, renderer: exportRenderer, soundtrack, onProgress: setProgress, signal: controller.signal };
      let output;
      if (canEncodeFast()) {
        try {
          output = await encodeFast(options);
        } catch (error) {
          if (error.name === 'AbortError') throw error;
          setRealtime(true);
          output = await recordRealtime(options);
        }
      } else {
        setRealtime(true);
        output = await recordRealtime(options);
      }
      const url = URL.createObjectURL(output.blob);
      setResult({ ...output, url, size: output.blob.size });
      setPhase('done');
    } catch (error) {
      if (error.name === 'AbortError') {
        setPhase('edit');
        onToast?.('Video cancelled');
      } else {
        setErrorText(error.message || 'Something went wrong while making the video.');
        setPhase('error');
      }
    } finally {
      abortRef.current = null;
      setRealtime(false);
    }
  };

  // Coming back from the finished video remounts the canvas: paint it again.
  useEffect(() => {
    if (phase === 'edit' || phase === 'error') drawAt(Math.max(0, timeRef.current));
  }, [phase, drawAt]);

  const discardResult = useCallback(() => {
    setResult((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
    setPhase('edit');
  }, []);

  const close = useCallback(() => {
    abortRef.current?.abort();
    stopPlayback();
    onClose();
  }, [onClose, stopPlayback]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      store.dispose();
    },
    [store],
  );
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);

  useEffect(() => {
    const handleKey = (event) => {
      const typing = event.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName);
      if (event.key === 'Escape' && choosing) {
        event.stopPropagation();
        setChoosing(false);
      } else if (event.key === 'Escape' && !busy) {
        event.stopPropagation();
        close();
      } else if (event.key === ' ' && !typing && !choosing && phase === 'edit') {
        event.preventDefault();
        if (playbackRef.current) stopPlayback();
        else startPlayback();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [busy, choosing, close, phase, startPlayback, stopPlayback]);

  const share = async () => {
    const file = new File([result.blob], fileName(titleText, result.extension), { type: result.blob.type });
    try {
      await navigator.share({ files: [file], title: titleText });
    } catch {
      // cancelled
    }
  };
  const canShare = Boolean(result && navigator.canShare?.({ files: [new File([result.blob], 'video.' + result.extension, { type: result.blob.type })] }));

  const pickDeviceSong = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setDeviceSong(file);
    setMusicKey(DEVICE_MUSIC);
  };

  const aspect = `${format.width} / ${format.height}`;
  const musicLine =
    musicStatus === 'loading'
      ? 'Finding the beat…'
      : musicStatus === 'error'
        ? 'That song couldn’t be loaded.'
        : music
          ? music.confident
            ? `${music.bpm} BPM. Cuts land on the beat.`
            : 'No clear beat. Using steady timing.'
          : 'Silent video, steady timing.';

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Make a highlight video"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <Clapperboard className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Highlight video</p>
            <p className="truncate text-xs text-white/55">
              {formatCount(timeline.photoCount - timeline.clipCount)} photos{timeline.clipCount ? ` · ${timeline.clipCount} ${timeline.clipCount === 1 ? 'clip' : 'clips'}` : ''} · {formatTime(timeline.duration)}
              {!timeline.manual && timeline.photoCount < timeline.availableCount ? ` · best ${timeline.photoCount} of ${formatCount(timeline.availableCount)} to fit the ${music ? 'song' : 'video'}` : ''}
              {timeline.manual ? ' · your order' : ''}
            </p>
          </div>
        </div>
        <button type="button" onClick={close} disabled={busy} className="icon-btn-dark bg-white/10 disabled:opacity-40" aria-label="Close" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        {/* Preview */}
        <div className="flex flex-col items-center justify-center gap-4 p-4 sm:p-6 lg:min-w-0 lg:flex-1">
          <div className="relative overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-white/10" style={{ aspectRatio: aspect, height: formatKey === 'landscape' ? 'auto' : 'min(62vh, 720px)', width: formatKey === 'landscape' ? 'min(100%, 960px)' : 'auto', maxWidth: '100%' }}>
            {phase === 'done' && result ? (
              <video src={result.url} controls autoPlay playsInline className="h-full w-full bg-black" />
            ) : (
              <canvas ref={canvasRef} width={format.width * PREVIEW_SCALE} height={format.height * PREVIEW_SCALE} className="h-full w-full" onClick={() => (playing ? stopPlayback() : startPlayback())} />
            )}
            {busy && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 backdrop-blur-sm">
                <LoaderCircle className="h-8 w-8 animate-spin text-white/80" />
                <p className="text-sm font-medium">{phase === 'preparing' ? 'Gathering photos…' : realtime ? 'Recording…' : 'Creating your video…'}</p>
                <p className="font-display text-4xl font-semibold">{Math.round(progress * 100)}%</p>
              </div>
            )}
          </div>
          {phase !== 'done' && (
            <div className="flex w-full max-w-xl items-center gap-3">
              <button
                type="button"
                onClick={() => (playing ? stopPlayback() : startPlayback())}
                disabled={busy}
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-stone-900 transition-transform hover:scale-105 disabled:opacity-40"
                aria-label={playing ? 'Pause preview' : 'Play preview'}
              >
                {playing ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="ml-0.5 h-5 w-5" fill="currentColor" />}
              </button>
              <span className="w-10 text-right text-xs tabular-nums text-white/60">{formatTime(time)}</span>
              <input
                type="range"
                min={0}
                max={timeline.duration}
                step={0.05}
                value={time}
                disabled={busy}
                onChange={(event) => seek(Number(event.target.value))}
                aria-label="Preview position"
                className="h-1.5 flex-1 cursor-pointer accent-white"
              />
              <span className="w-10 text-xs tabular-nums text-white/60">{formatTime(timeline.duration)}</span>
            </div>
          )}
        </div>

        {/* Controls */}
        <aside className="w-full shrink-0 space-y-7 border-t border-white/10 bg-stone-900/60 p-5 sm:p-6 lg:w-[25rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <Section title="Style">
            <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Style">
              {STYLES.map((option) => {
                const selected = option.key === styleKey;
                return (
                  <button
                    key={option.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={locked}
                    onClick={() => setStyleKey(option.key)}
                    className={`group relative cursor-pointer overflow-hidden rounded-2xl border p-3 text-left transition-all ${selected ? 'border-white bg-white/10' : 'border-white/10 hover:border-white/30'}`}
                  >
                    <span className="block h-12 rounded-xl transition-transform duration-500 group-hover:scale-[1.03]" style={{ background: `linear-gradient(120deg, ${option.swatch.join(', ')})` }} />
                    <span className="mt-2.5 flex items-center justify-between gap-2 text-sm font-semibold">
                      {option.name}
                      {selected && <Check className="h-4 w-4" />}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-white/55">{option.tagline}</span>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section title="Photos">
            <button
              type="button"
              onClick={() => {
                stopPlayback();
                setChoosing(true);
              }}
              disabled={locked}
              className="flex h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm font-medium transition-colors hover:border-white/35 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex items-center gap-2">
                <ListOrdered className="h-4 w-4" />
                Choose, order &amp; caption
              </span>
              <span className="text-xs text-white/50">{order ? 'By you' : 'Automatic'}</span>
            </button>
            {clipCount > 0 && (
              <label className={`mt-2.5 flex cursor-pointer items-center justify-between gap-3 text-sm ${locked || order ? 'opacity-50' : ''}`}>
                <span className="flex items-center gap-2 text-white/80">
                  <Film className="h-4 w-4" />
                  Include video clips ({formatCount(clipCount)})
                </span>
                <input type="checkbox" checked={includeVideos} disabled={locked || Boolean(order)} onChange={(event) => setIncludeVideos(event.target.checked)} className="h-4 w-4 cursor-pointer accent-white" />
              </label>
            )}
            {captions.size > 0 && <p className="mt-2 text-xs text-white/50">{formatCount(captions.size)} custom {captions.size === 1 ? 'caption' : 'captions'}</p>}
          </Section>

          <Section title="Music" aside={<span className="text-[11px] text-white/45">{musicStatus === 'loading' ? <LoaderCircle className="inline h-3 w-3 animate-spin" /> : null}</span>}>
            <select
              value={musicKey === DEVICE_MUSIC && !deviceSong ? 'none' : musicKey}
              disabled={locked}
              onChange={(event) => (event.target.value === DEVICE_MUSIC ? fileInputRef.current?.click() : setMusicKey(event.target.value))}
              aria-label="Music"
              className="h-11 w-full cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:border-white/40 [&>option]:bg-stone-900"
            >
              <option value="none">No music</option>
              {tracks.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.title}
                </option>
              ))}
              <option value={DEVICE_MUSIC}>{deviceSong ? `On this device: ${deviceSong.name}` : 'Choose a song on this device…'}</option>
            </select>
            <input ref={fileInputRef} type="file" accept="audio/*" className="hidden" onChange={pickDeviceSong} />
            <p className={`mt-2 flex items-center gap-1.5 text-xs ${musicStatus === 'error' ? 'text-amber-300' : 'text-white/55'}`}>
              <Music className="h-3.5 w-3.5" />
              {musicLine}
            </p>
          </Section>

          <Section title="Title">
            <input
              value={titleText}
              onChange={(event) => setTitleText(event.target.value.slice(0, 40))}
              disabled={locked}
              placeholder="Our memories"
              aria-label="Video title"
              className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
            />
          </Section>

          <Section title="Colour look">
            <select
              value={lookKey}
              disabled={locked}
              onChange={(event) => setLookKey(event.target.value)}
              aria-label="Colour look"
              className="h-11 w-full cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:border-white/40 [&>option]:bg-stone-900"
            >
              <option value="auto">Style default ({LOOKS[style.look].label})</option>
              {Object.entries(LOOKS).map(([key, value]) => (
                <option key={key} value={key}>
                  {value.label}
                </option>
              ))}
            </select>
          </Section>

          <Section title="Shape">
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Shape">
              {Object.entries(FORMATS).map(([key, value]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={formatKey === key}
                  disabled={locked}
                  onClick={() => setFormatKey(key)}
                  title={value.hint}
                  className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-2 py-3 text-xs font-medium transition-colors ${formatKey === key ? 'border-white bg-white/10' : 'border-white/10 text-white/70 hover:border-white/30'}`}
                >
                  <span className="rounded-[3px] border-2 border-current" style={{ width: value.width > value.height ? 26 : value.width === value.height ? 18 : 12, height: value.height > value.width ? 22 : value.width === value.height ? 18 : 15 }} />
                  {value.short}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-white/45">{format.hint}</p>
          </Section>

          <div className="space-y-3 border-t border-white/10 pt-6 lg:sticky lg:bottom-0 lg:-mx-6 lg:-mb-6 lg:bg-[#161311] lg:px-6 lg:pb-6">
            {phase === 'done' && result ? (
              <>
                <p className="flex items-center gap-2 text-sm font-medium text-emerald-300">
                  <Check className="h-4 w-4" />
                  Your video is ready · {formatBytes(result.size)} · {result.extension.toUpperCase()}
                </p>
                <a href={result.url} download={fileName(titleText, result.extension)} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01]">
                  <Download className="h-4 w-4" />
                  Download video
                </a>
                {canShare && (
                  <button type="button" onClick={share} className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold transition-colors hover:bg-white/15">
                    <Share2 className="h-4 w-4" />
                    Share
                  </button>
                )}
                <button type="button" onClick={discardResult} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white">
                  <RotateCcw className="h-4 w-4" />
                  Make changes
                </button>
              </>
            ) : busy ? (
              <>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <motion.div className="h-full rounded-full bg-white" animate={{ width: `${Math.max(progress * 100, 2)}%` }} transition={{ duration: 0.3 }} />
                </div>
                <p className="text-xs text-white/55">
                  {phase === 'preparing'
                    ? 'Downloading photos in high resolution…'
                    : realtime
                      ? 'Your browser records in real time. Keep this tab open and visible.'
                      : 'Rendering frames and encoding the video…'}
                </p>
                <button type="button" onClick={() => abortRef.current?.abort()} className="flex h-11 w-full cursor-pointer items-center justify-center rounded-full bg-white/10 text-sm font-medium hover:bg-white/15">
                  Cancel
                </button>
              </>
            ) : (
              <>
                {phase === 'error' && <p className="rounded-xl bg-red-500/15 px-3 py-2 text-xs text-red-200">{errorText}</p>}
                <button
                  type="button"
                  onClick={create}
                  disabled={musicStatus === 'loading' || timeline.photoCount < 1}
                  className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  Create video
                </button>
                <p className="text-center text-[11px] text-white/40">Made on your device. Photos and music never leave your browser.</p>
              </>
            )}
          </div>
        </aside>
      </div>
      <AnimatePresence>
        {choosing && (
          <PhotoChooser
            key="chooser"
            chosen={timeline.chosen}
            candidates={candidates}
            manual={Boolean(order)}
            captions={captions}
            onOrderChange={setOrder}
            onCaption={setCaption}
            onReset={() => {
              setOrder(null);
              setChoosing(false);
            }}
            onClose={() => setChoosing(false)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
