import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, EyeOff, LoaderCircle, Sparkles, Star, X, ZapOff } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { BLUR_LEVELS, analysePhoto, findDuplicateGroups, keepRank } from '../cleanup/imageAnalysis.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { formatCount, formatDate, getThumbnailSources } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';

const CONCURRENCY = 6;

function Thumb({ photo, selected, onToggle, badge, footer }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      className={`group relative block aspect-square w-full cursor-pointer overflow-hidden rounded-xl bg-white/5 ring-2 transition-all ${selected ? 'ring-rose-400' : 'ring-transparent hover:ring-white/40'}`}
    >
      <FallbackImage sources={getThumbnailSources(photo, 320)} rotate={photo.rotate} alt={photo.title} className={`h-full w-full object-cover transition-all duration-300 ${selected ? 'scale-95 opacity-60' : ''}`} />
      <span className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 ${selected ? 'border-rose-400 bg-rose-400 text-white' : 'border-white/80 bg-black/30'}`}>
        {selected && <EyeOff className="h-3.5 w-3.5" />}
      </span>
      {badge}
      {footer && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-5 text-left text-[11px] text-white/85">{footer}</span>}
    </button>
  );
}

/** Editors: find near-duplicate and blurry photos and hide the extras in one go. */
export default function CleanUp({ photos, favoriteIds, editor, onClose }) {
  const apiKey = getDriveConfig().apiKey;
  const images = useMemo(() => photos.filter((photo) => !photo.isVideo && !photo.hidden), [photos]);
  const [phase, setPhase] = useState('scanning'); // scanning | done
  const [progress, setProgress] = useState(0);
  const [analysed, setAnalysed] = useState([]); // [{ photo, analysis }]
  const [failed, setFailed] = useState(0);
  const [tab, setTab] = useState('duplicates');
  const [blurLevel, setBlurLevel] = useState('normal');
  const [selected, setSelected] = useState(() => new Set());
  const [hiddenNow, setHiddenNow] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const abortRef = useRef(null);
  const touchedRef = useRef(false); // once the editor changes the selection, stop auto-selecting

  useEffect(() => lockScroll(), []);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    const list = [];
    let next = 0;
    let done = 0;
    let bad = 0;
    const worker = async () => {
      while (next < images.length && !controller.signal.aborted) {
        const photo = images[next++];
        try {
          const analysis = await analysePhoto(photo, apiKey, controller.signal);
          if (analysis) list.push({ photo, analysis });
          else bad += 1;
        } catch {
          return;
        }
        done += 1;
        if (done % 12 === 0 || done === images.length) {
          setProgress(done / images.length);
          setAnalysed([...list]);
          setFailed(bad);
        }
      }
    };
    Promise.all(Array.from({ length: Math.min(CONCURRENCY, images.length || 1) }, worker)).then(() => {
      if (controller.signal.aborted) return;
      setAnalysed([...list]);
      setFailed(bad);
      setProgress(1);
      setPhase('done');
    });
    return () => controller.abort();
    // Scan once per opening: later edits (hiding) are reflected through `hiddenNow`.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => analysed.filter((item) => !hiddenNow.has(item.photo.id)), [analysed, hiddenNow]);
  const groups = useMemo(() => {
    if (phase !== 'done') return [];
    return findDuplicateGroups(visible).map((group) => {
      const ranked = [...group].sort((a, b) => keepRank(b, favoriteIds) - keepRank(a, favoriteIds));
      return { keep: ranked[0].photo.id, items: [...group].sort((a, b) => (a.photo.displayDate?.getTime() || 0) - (b.photo.displayDate?.getTime() || 0)) };
    });
  }, [visible, phase, favoriteIds]);
  const threshold = BLUR_LEVELS.find((level) => level.key === blurLevel).threshold;
  const blurry = useMemo(() => visible.filter((item) => item.analysis.sharpness < threshold).sort((a, b) => a.analysis.sharpness - b.analysis.sharpness), [visible, threshold]);

  // Suggest a selection when the scan finishes: the extras of every duplicate group.
  useEffect(() => {
    if (phase !== 'done' || touchedRef.current) return;
    setSelected(new Set(groups.flatMap((group) => group.items.filter((item) => item.photo.id !== group.keep).map((item) => item.photo.id))));
  }, [phase, groups]);

  const toggle = (id) => {
    touchedRef.current = true;
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllBlurry = () => {
    touchedRef.current = true;
    setSelected((current) => new Set([...current, ...blurry.filter((item) => !favoriteIds.has(item.photo.id) && !item.photo.featured).map((item) => item.photo.id)]));
  };

  const hideSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    setSaving(true);
    const ok = await editor.setHidden(ids, true);
    setSaving(false);
    if (ok) {
      setHiddenNow((current) => new Set([...current, ...ids]));
      setSelected(new Set());
    }
  };

  const close = useCallback(() => {
    abortRef.current?.abort();
    onClose();
  }, [onClose]);

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape' && !saving) {
        event.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [close, saving]);

  const duplicateExtras = groups.reduce((sum, group) => sum + group.items.length - 1, 0);

  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Clean up photos" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white">
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <Sparkles className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Clean up</p>
            <p className="truncate text-xs text-white/55">
              {phase === 'scanning'
                ? `Checking photos on this device… ${Math.round(progress * 100)}%`
                : `${formatCount(visible.length)} photos checked${failed ? ` · ${formatCount(failed)} couldn’t be read` : ''}`}
            </p>
          </div>
        </div>
        <button type="button" onClick={close} disabled={saving} className="icon-btn-dark bg-white/10 disabled:opacity-40" aria-label="Close">
          <X className="h-5 w-5" />
        </button>
      </header>
      {phase === 'scanning' && (
        <div className="h-1 bg-white/10">
          <motion.div className="h-full bg-white" animate={{ width: `${Math.max(3, progress * 100)}%` }} />
        </div>
      )}

      <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3 sm:px-6" role="tablist">
        {[
          { key: 'duplicates', label: 'Duplicates', icon: Copy, count: phase === 'done' ? duplicateExtras : null },
          { key: 'blurry', label: 'Blurry', icon: ZapOff, count: phase === 'done' ? blurry.length : null },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`flex h-10 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors ${tab === item.key ? 'bg-white text-stone-900' : 'text-white/70 hover:bg-white/10'}`}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
            {item.count !== null && <span className={`rounded-full px-2 text-xs ${tab === item.key ? 'bg-stone-900/10' : 'bg-white/10'}`}>{formatCount(item.count)}</span>}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 pb-32 sm:px-6">
        {phase === 'scanning' ? (
          <div className="flex flex-col items-center gap-3 py-24 text-sm text-white/65">
            <LoaderCircle className="h-8 w-8 animate-spin" />
            Comparing {formatCount(images.length)} photos. Nothing is uploaded.
          </div>
        ) : tab === 'duplicates' ? (
          <div className="mx-auto max-w-5xl space-y-6">
            {!groups.length && <p className="py-20 text-center text-sm text-white/60">No near-duplicates found. Nice and tidy.</p>}
            {groups.map((group, g) => (
              <section key={group.keep} className="rounded-2xl border border-white/10 p-3 sm:p-4">
                <p className="mb-3 text-xs text-white/55">
                  {formatCount(group.items.length)} similar photos
                  {group.items[0].photo.displayDate ? ` · ${formatDate(group.items[0].photo.displayDate, { short: true })}` : ''} · tap a photo to change what gets hidden
                </p>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-6">
                  {group.items.map((item) => (
                    <Thumb
                      key={item.photo.id}
                      photo={item.photo}
                      selected={selected.has(item.photo.id)}
                      onToggle={() => toggle(item.photo.id)}
                      badge={
                        item.photo.id === group.keep && (
                          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-emerald-400/90 px-2 py-0.5 text-[10px] font-semibold text-emerald-950">
                            <Check className="h-3 w-3" />
                            Best
                          </span>
                        )
                      }
                      footer={favoriteIds.has(item.photo.id) ? <Star className="h-3.5 w-3.5 fill-current text-amber-300" /> : null}
                    />
                  ))}
                </div>
                {g === 0 && <p className="mt-3 text-[11px] text-white/40">“Best” is the sharpest, largest photo, or one you’ve favourited, featured or tagged.</p>}
              </section>
            ))}
          </div>
        ) : (
          <div className="mx-auto max-w-5xl">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1 rounded-full bg-white/10 p-1" role="radiogroup" aria-label="How blurry">
                {BLUR_LEVELS.map((level) => (
                  <button
                    key={level.key}
                    type="button"
                    role="radio"
                    aria-checked={blurLevel === level.key}
                    onClick={() => setBlurLevel(level.key)}
                    className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium ${blurLevel === level.key ? 'bg-white text-stone-900' : 'text-white/70 hover:text-white'}`}
                  >
                    {level.label}
                  </button>
                ))}
              </div>
              {blurry.length > 0 && (
                <button type="button" onClick={selectAllBlurry} className="h-9 cursor-pointer rounded-full bg-white/10 px-4 text-sm font-medium hover:bg-white/15">
                  Select all {formatCount(blurry.length)}
                </button>
              )}
            </div>
            {!blurry.length && <p className="py-20 text-center text-sm text-white/60">No blurry photos at this level.</p>}
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-6">
              {blurry.map((item) => (
                <Thumb
                  key={item.photo.id}
                  photo={item.photo}
                  selected={selected.has(item.photo.id)}
                  onToggle={() => toggle(item.photo.id)}
                  footer={
                    <span className="flex items-center gap-1.5">
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                        <span className="block h-full rounded-full bg-amber-300" style={{ width: `${Math.min(100, (item.analysis.sharpness / threshold) * 100)}%` }} />
                      </span>
                      sharpness
                    </span>
                  }
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <AnimatePresence>
        {selected.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            className="fixed inset-x-3 bottom-4 z-[71] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-full border border-white/10 bg-stone-900/95 p-2 pl-5 shadow-2xl backdrop-blur"
          >
            <span className="text-sm">
              <strong>{formatCount(selected.size)}</strong> to hide
              <button type="button" onClick={() => { touchedRef.current = true; setSelected(new Set()); }} className="ml-3 cursor-pointer text-white/55 underline-offset-4 hover:text-white hover:underline">
                Clear
              </button>
            </span>
            <button type="button" onClick={hideSelected} disabled={saving} className="flex h-10 cursor-pointer items-center gap-2 rounded-full bg-rose-400 px-5 text-sm font-semibold text-rose-950 disabled:opacity-60">
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <EyeOff className="h-4 w-4" />}
              Hide from the site
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
