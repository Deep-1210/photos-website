import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Images, MapPin, Pause, Play, RotateCcw, X } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import FallbackImage from './FallbackImage.jsx';
import { formatCount, getThumbnailSources } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';
import { buildStops, distance } from '../utils/tripStops.js';

const DWELL_SECONDS = 3.6; // time at each stop (at 1× speed)
const PHOTOS_PER_STOP = 4; // cycled in the card while at a stop
const ROUTE_COLOR = '#e0775a';
const dayFormatter = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const SPEEDS = [
  { key: 0.5, label: '0.5×' },
  { key: 1, label: '1×' },
  { key: 2, label: '2×' },
];

const dateRange = (start, end) => {
  const a = dayFormatter.format(start);
  const b = dayFormatter.format(end);
  return a === b ? a : `${a} – ${b}`;
};

function pinIcon(photo) {
  const element = document.createElement('div');
  element.className = 'map-pin';
  const img = document.createElement('img');
  const sources = getThumbnailSources(photo, 160);
  let next = 0;
  img.src = sources[0];
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.onerror = () => {
    next += 1;
    if (next < sources.length) img.src = sources[next];
  };
  element.append(img);
  return L.divIcon({ html: element, className: 'map-pin-wrap', iconSize: [56, 56], iconAnchor: [28, 28] });
}

/**
 * Replays a trip on a map: the route draws itself from stop to stop in date order,
 * and each stop shows its photos. Opened from the Places map or an album's "More" menu.
 */
export default function TripReplay({ photos, title, onClose, onOpenPhotos }) {
  const stops = useMemo(() => buildStops(photos), [photos]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [finished, setFinished] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef(null); // { route, done, dots, pin }
  const frameRef = useRef(0);
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const totalKm = useMemo(() => stops.slice(1).reduce((sum, stop, i) => sum + distance(stops[i].center, stop.center), 0) / 1000, [stops]);
  const days = useMemo(() => {
    if (!stops.length) return 0;
    const first = stops[0].start;
    const last = stops[stops.length - 1].end;
    return Math.max(1, Math.round((new Date(last).setHours(0, 0, 0, 0) - new Date(first).setHours(0, 0, 0, 0)) / 86400000) + 1);
  }, [stops]);

  useEffect(() => lockScroll(), []);

  // Create the map once.
  useEffect(() => {
    const map = L.map(containerRef.current, { zoomControl: false, attributionControl: true, worldCopyJump: true, zoomSnap: 0.25 });
    mapRef.current = map;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);
    L.control.zoom({ position: 'topright' }).addTo(map);
    const all = stops.map((stop) => [stop.center.lat, stop.center.lng]);
    const route = L.polyline(all, { color: ROUTE_COLOR, weight: 3, opacity: 0.35, dashArray: '2 9', lineCap: 'round' }).addTo(map);
    const done = L.polyline([], { color: ROUTE_COLOR, weight: 5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).addTo(map);
    const dots = L.layerGroup().addTo(map);
    layersRef.current = { route, done, dots, pin: null };
    if (all.length) map.fitBounds(L.latLngBounds(all), { padding: [80, 80], maxZoom: 12 });
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(containerRef.current);
    return () => {
      cancelAnimationFrame(frameRef.current);
      resize.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [stops]);

  /** Show the route up to stop `i` (and move the photo pin there), animating the last leg if asked. */
  const showStop = useCallback(
    (i, animate) => {
      const map = mapRef.current;
      const layers = layersRef.current;
      if (!map || !layers || !stops[i]) return 0;
      cancelAnimationFrame(frameRef.current);
      const path = stops.slice(0, i + 1).map((stop) => [stop.center.lat, stop.center.lng]);
      layers.dots.clearLayers();
      stops.slice(0, i).forEach((stop) => L.circleMarker([stop.center.lat, stop.center.lng], { radius: 6, color: '#fff', weight: 2, fillColor: ROUTE_COLOR, fillOpacity: 1 }).addTo(layers.dots));
      const cover = stops[i].photos.find((photo) => !photo.isVideo) || stops[i].photos[0];
      if (layers.pin) layers.pin.remove();
      const target = L.latLng(stops[i].center.lat, stops[i].center.lng);
      const hop = i > 0 ? distance(stops[i - 1].center, stops[i].center) : 0;
      const travel = animate && i > 0 && !reduceMotion ? Math.min(4, 1.1 + Math.log10(1 + hop / 1000) * 0.9) / speed : 0;
      const zoom = hop > 200000 ? 11 : 13;
      if (travel) {
        map.flyTo(target, zoom, { duration: travel });
        const from = stops[i - 1].center;
        const started = performance.now();
        const step = (now) => {
          const p = Math.min(1, (now - started) / (travel * 1000));
          const eased = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
          const point = [from.lat + (stops[i].center.lat - from.lat) * eased, from.lng + (stops[i].center.lng - from.lng) * eased];
          layers.done.setLatLngs([...path.slice(0, -1), point]);
          if (p < 1) frameRef.current = requestAnimationFrame(step);
          else layers.pin = L.marker(target, { icon: pinIcon(cover), keyboard: false, interactive: false }).addTo(map);
        };
        frameRef.current = requestAnimationFrame(step);
      } else {
        layers.done.setLatLngs(path);
        map.setView(target, zoom, { animate: !reduceMotion });
        layers.pin = L.marker(target, { icon: pinIcon(cover), keyboard: false, interactive: false }).addTo(map);
      }
      return travel;
    },
    [stops, speed, reduceMotion],
  );

  // The replay clock: travel to the stop, stay a while, move on.
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    setArrived(false);
    setPhotoIndex(0);
    const travel = showStop(index, playing);
    const timer = setTimeout(() => setArrived(true), travel * 1000 + 50);
    return () => clearTimeout(timer);
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!arrived || !playing || finished) return undefined;
    const stopPhotos = Math.min(PHOTOS_PER_STOP, stops[index]?.photos.length || 1);
    const perPhoto = DWELL_SECONDS / Math.max(1, Math.min(stopPhotos, 2)) / speed;
    const cycle = setInterval(() => setPhotoIndex((value) => (value + 1) % stopPhotos), perPhoto * 1000);
    const next = setTimeout(() => {
      if (index < stops.length - 1) setIndex(index + 1);
      else {
        setFinished(true);
        setPlaying(false);
        const all = stops.map((stop) => [stop.center.lat, stop.center.lng]);
        mapRef.current?.flyToBounds(L.latLngBounds(all), { padding: [80, 80], maxZoom: 12, duration: reduceMotion ? 0 : 1.6 });
      }
    }, (DWELL_SECONDS * Math.max(1, Math.min(stopPhotos, 2))) / speed * 1000);
    return () => {
      clearInterval(cycle);
      clearTimeout(next);
    };
  }, [arrived, playing, finished, index, speed, stops, reduceMotion]);

  const goTo = useCallback(
    (i) => {
      const target = Math.max(0, Math.min(stops.length - 1, i));
      setFinished(false);
      if (target === index) showStop(target, false);
      setIndex(target);
    },
    [index, stops.length, showStop],
  );
  const restart = () => {
    setFinished(false);
    setPlaying(true);
    if (index === 0) showStop(0, false);
    setIndex(0);
  };
  const togglePlay = () => {
    if (finished) restart();
    else setPlaying((value) => !value);
  };

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      } else if (event.key === ' ') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowRight') goTo(index + 1);
      else if (event.key === 'ArrowLeft') goTo(index - 1);
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  });

  const stop = stops[index];
  const stopPhotos = stop ? stop.photos.filter((photo) => !photo.isVideo).slice(0, PHOTOS_PER_STOP) : [];
  const shown = stopPhotos[photoIndex % Math.max(1, stopPhotos.length)] || stop?.photos[0];

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Trip replay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[70] bg-stone-900 text-white"
    >
      <div ref={containerRef} className="absolute inset-0 z-0" role="region" aria-label="Map of the trip" />

      {/* Header */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex items-start justify-between gap-3 bg-gradient-to-b from-black/60 to-transparent p-4 sm:p-6">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">Trip replay</p>
          <h2 className="truncate font-display text-2xl font-semibold sm:text-3xl">{title || 'The journey'}</h2>
          <p className="mt-0.5 text-xs text-white/75">
            {formatCount(stops.length)} stops · {totalKm >= 10 ? formatCount(Math.round(totalKm)) : totalKm.toFixed(1)} km · {days} {days === 1 ? 'day' : 'days'}
          </p>
        </div>
        <button type="button" onClick={onClose} className="icon-btn-dark pointer-events-auto mr-12 bg-black/40 sm:mr-14" aria-label="Close trip replay" title="Close (Esc)">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* The stop's photos */}
      <AnimatePresence mode="wait">
        {stop && (
          <motion.div
            key={index}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: arrived || !playing ? 1 : 0.0, y: arrived || !playing ? 0 : 16 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-x-3 bottom-28 z-[500] mx-auto max-w-sm overflow-hidden rounded-3xl bg-stone-950/85 shadow-2xl ring-1 ring-white/10 backdrop-blur-md sm:inset-x-auto sm:bottom-32 sm:left-6 sm:w-80"
            aria-live="polite"
          >
            <div className="relative aspect-[4/3] overflow-hidden bg-black">
              <AnimatePresence initial={false}>
                {shown && (
                  <motion.div key={shown.id} className="absolute inset-0" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
                    <FallbackImage sources={getThumbnailSources(shown, 800)} rotate={shown.rotate} alt={shown.title} className="h-full w-full object-cover" />
                  </motion.div>
                )}
              </AnimatePresence>
              <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold">
                Stop {index + 1} of {stops.length}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#f4a48c]" />
                  <span className="truncate">{stop.photos[0].albumName || dateRange(stop.start, stop.end)}</span>
                </p>
                <p className="mt-0.5 truncate text-xs text-white/60">
                  {stop.photos[0].albumName ? `${dateRange(stop.start, stop.end)} · ` : ''}
                  {stop.photos.length === 1 ? '1 photo' : `${formatCount(stop.photos.length)} photos`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenPhotos(stop.photos)}
                className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-medium hover:bg-white/20"
                title="Open these photos"
              >
                <Images className="h-3.5 w-3.5" />
                Open
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Controls */}
      <div className="absolute inset-x-0 bottom-0 z-[500] bg-gradient-to-t from-black/70 to-transparent px-4 pb-5 pt-10 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center gap-2 sm:gap-3">
          <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} className="icon-btn-dark bg-black/40 disabled:opacity-30" aria-label="Previous stop">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button type="button" onClick={togglePlay} className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-stone-900 transition-transform hover:scale-105" aria-label={finished ? 'Replay from the start' : playing ? 'Pause' : 'Play'}>
            {finished ? <RotateCcw className="h-5 w-5" /> : playing ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="ml-0.5 h-5 w-5" fill="currentColor" />}
          </button>
          <button type="button" onClick={() => goTo(index + 1)} disabled={index >= stops.length - 1} className="icon-btn-dark bg-black/40 disabled:opacity-30" aria-label="Next stop">
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden px-1" role="group" aria-label="Stops">
            {stops.map((item, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goTo(i)}
                className={`h-2 min-w-[4px] flex-1 cursor-pointer rounded-full transition-colors ${i < index ? 'bg-[#e0775a]' : i === index ? 'bg-white' : 'bg-white/25 hover:bg-white/50'}`}
                aria-label={`Stop ${i + 1}: ${dateRange(item.start, item.end)}`}
                aria-current={i === index ? 'step' : undefined}
              />
            ))}
          </div>
          <div className="flex shrink-0 rounded-full bg-black/40 p-0.5" role="radiogroup" aria-label="Replay speed">
            {SPEEDS.map((option) => (
              <button
                key={option.key}
                type="button"
                role="radio"
                aria-checked={speed === option.key}
                onClick={() => setSpeed(option.key)}
                className={`h-8 cursor-pointer rounded-full px-2 text-xs font-medium sm:px-2.5 ${speed === option.key ? 'bg-white text-stone-900' : 'text-white/75 hover:text-white'}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        {finished && (
          <p className="mt-3 text-center text-sm text-white/80" role="status">
            The end of the journey · {formatCount(stops.reduce((sum, item) => sum + item.photos.length, 0))} photos
          </p>
        )}
      </div>
    </motion.div>
  );
}
