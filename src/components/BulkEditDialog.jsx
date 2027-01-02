import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, LoaderCircle, X } from 'lucide-react';
import { setCaption, setDate, setDates } from '../services/driveTagService.js';
import { dateFromSetting } from '../utils/descriptionHelpers.js';
import { formatCount } from '../utils/imageHelpers.js';

const pad = (n) => String(n).padStart(2, '0');
const dayText = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const timeText = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const preview = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const plural = (count) => (count === 1 ? '1 photo' : `${formatCount(count)} photos`);

const inputClass = 'h-12 w-full rounded-2xl border border-line bg-canvas px-4 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-accent';

function Choice({ options, value, onChange, label }) {
  return (
    <div className="flex gap-1 rounded-2xl border border-line bg-canvas p-1" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          role="radio"
          aria-checked={value === option.key}
          onClick={() => onChange(option.key)}
          className={`h-10 flex-1 cursor-pointer rounded-xl px-2 text-sm font-medium transition-colors ${value === option.key ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Editor dialog for many photos at once: one caption for all of them, or their dates
 * (set one date, shift every date when the camera clock was wrong, or go back to the camera's date).
 * `onApply(transform, describe)` saves through the app's Drive update and resolves to true on success.
 */
export default function BulkEditDialog({ kind, photos, onApply, onClose }) {
  const [busy, setBusy] = useState(false);
  const first = photos.find((photo) => photo.displayDate) || null;
  // Caption
  const [captionMode, setCaptionMode] = useState('replace');
  const [caption, setCaptionText] = useState(photos.length === 1 ? photos[0].caption || '' : '');
  // Date
  const [dateMode, setDateMode] = useState(photos.length === 1 ? 'set' : 'shift');
  const [day, setDay] = useState(first ? dayText(first.displayDate) : '');
  const [time, setTime] = useState(photos.length === 1 && first ? timeText(first.displayDate) : '');
  const [keepTimes, setKeepTimes] = useState(photos.length > 1);
  const [shiftDays, setShiftDays] = useState(0);
  const [shiftHours, setShiftHours] = useState(0);

  useEffect(() => {
    const handleKey = (event) => {
      event.stopPropagation();
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [busy, onClose]);

  const shiftMs = (Number(shiftDays) || 0) * 86400000 + (Number(shiftHours) || 0) * 3600000;
  /** The date setting each photo would get, for "set" and "shift". */
  const planned = useMemo(() => {
    const map = new Map();
    if (kind !== 'date') return map;
    for (const photo of photos) {
      if (dateMode === 'shift') {
        if (photo.displayDate && shiftMs) {
          const moved = new Date(photo.displayDate.getTime() + shiftMs);
          map.set(photo.id, `${dayText(moved)} ${timeText(moved)}`);
        }
      } else if (dateMode === 'set' && day) {
        const ownTime = keepTimes && photo.displayDate ? timeText(photo.displayDate) : time;
        map.set(photo.id, ownTime ? `${day} ${ownTime}` : day);
      }
    }
    return map;
  }, [kind, photos, dateMode, shiftMs, day, time, keepTimes]);

  const example = first && planned.get(first.id) ? { before: first.displayDate, after: dateFromSetting(planned.get(first.id)) } : null;
  const canSave =
    kind === 'caption' ? captionMode === 'clear' || caption.trim().length > 0 : dateMode === 'camera' || planned.size > 0;

  const save = async (event) => {
    event.preventDefault();
    if (!canSave || busy) return;
    setBusy(true);
    let ok;
    try {
      if (kind === 'caption') {
        const text = caption.trim();
        const transform =
          captionMode === 'clear'
            ? setCaption('')
            : captionMode === 'append'
              ? (meta) => ({ ...meta, caption: meta.caption ? `${meta.caption}\n${text}` : text })
              : setCaption(text);
        ok = await onApply(transform, (count) => (captionMode === 'clear' ? `Removed the caption from ${plural(count)}` : `Caption saved on ${plural(count)}`));
      } else if (dateMode === 'camera') {
        ok = await onApply(setDate(''), (count) => `${plural(count)} back to the camera’s date`);
      } else {
        ok = await onApply(setDates(planned), (count) => (dateMode === 'shift' ? `Moved the date of ${plural(count)}` : `New date on ${plural(count)}`), [...planned.keys()]);
      }
    } finally {
      setBusy(false);
    }
    if (ok !== false) onClose();
  };

  const title = kind === 'caption' ? (photos.length === 1 ? 'Caption' : `Caption for ${plural(photos.length)}`) : photos.length === 1 ? 'Change the date' : `Dates of ${plural(photos.length)}`;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-sm"
      onClick={(event) => event.target === event.currentTarget && !busy && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <motion.form
        onSubmit={save}
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-[1.75rem] border border-line bg-paper p-6 text-ink shadow-lift sm:p-7"
      >
        <button type="button" onClick={onClose} disabled={busy} className="absolute right-4 top-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink" aria-label="Close">
          <X className="h-4.5 w-4.5" />
        </button>
        <h2 className="pr-8 font-display text-3xl font-semibold">{title}</h2>

        {kind === 'caption' ? (
          <div className="mt-5 space-y-4">
            {photos.length > 1 && (
              <Choice
                label="Caption mode"
                value={captionMode}
                onChange={setCaptionMode}
                options={[
                  { key: 'replace', label: 'Replace' },
                  { key: 'append', label: 'Add to existing' },
                  { key: 'clear', label: 'Remove' },
                ]}
              />
            )}
            {captionMode !== 'clear' && (
              <label className="block">
                <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-muted">Caption</span>
                <textarea
                  value={caption}
                  onChange={(event) => setCaptionText(event.target.value.slice(0, 500))}
                  rows={3}
                  autoFocus
                  placeholder="e.g. Sangeet night at the farmhouse"
                  className="w-full resize-none rounded-2xl border border-line bg-canvas px-4 py-3 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-accent"
                />
              </label>
            )}
            <p className="text-xs leading-relaxed text-muted">
              {captionMode === 'append' ? 'Added as a new line under any caption a photo already has.' : captionMode === 'clear' ? 'Each photo’s caption is removed. People and other settings stay.' : 'Each photo gets this caption instead of its own.'}
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <Choice
              label="Date mode"
              value={dateMode}
              onChange={setDateMode}
              options={[
                { key: 'set', label: 'Set date' },
                { key: 'shift', label: 'Shift' },
                { key: 'camera', label: 'Camera date' },
              ]}
            />
            {dateMode === 'set' && (
              <>
                <div className="grid grid-cols-[1fr_auto] gap-3">
                  <label className="block">
                    <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-muted">Date</span>
                    <input type="date" value={day} onChange={(event) => setDay(event.target.value)} required className={inputClass} />
                  </label>
                  <label className={`block ${keepTimes ? 'opacity-50' : ''}`}>
                    <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-muted">Time</span>
                    <input type="time" value={time} onChange={(event) => setTime(event.target.value)} disabled={keepTimes} aria-label="Time (optional)" className={`${inputClass} w-32`} />
                  </label>
                </div>
                {photos.length > 1 && (
                  <label className="flex cursor-pointer items-center gap-3 text-sm">
                    <input type="checkbox" checked={keepTimes} onChange={(event) => setKeepTimes(event.target.checked)} className="h-4 w-4 cursor-pointer accent-[var(--color-accent)]" />
                    Keep each photo’s time of day (keeps their order)
                  </label>
                )}
              </>
            )}
            {dateMode === 'shift' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-muted">Days</span>
                    <input type="number" value={shiftDays} onChange={(event) => setShiftDays(event.target.value)} step={1} aria-label="Shift by days" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-muted">Hours</span>
                    <input type="number" value={shiftHours} onChange={(event) => setShiftHours(event.target.value)} step={1} aria-label="Shift by hours" className={inputClass} />
                  </label>
                </div>
                <p className="text-xs leading-relaxed text-muted">For a camera with the wrong clock: every photo moves by the same amount, so their order stays. Use minus numbers to go back.</p>
              </>
            )}
            {dateMode === 'camera' && <p className="text-sm leading-relaxed text-muted">Removes dates set on the website, so each photo shows the date its camera recorded (or when it was uploaded).</p>}
            {example && dateMode !== 'camera' && (
              <p className="flex flex-wrap items-center gap-2 rounded-2xl bg-sand px-4 py-3 text-xs text-ink">
                {preview.format(example.before)}
                <ArrowRight className="h-3.5 w-3.5 text-muted" />
                <strong className="font-semibold">{preview.format(example.after)}</strong>
                {photos.length > 1 && <span className="text-muted">(first photo)</span>}
              </p>
            )}
          </div>
        )}

        <div className="mt-7 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" disabled={busy || !canSave} className="btn-primary disabled:cursor-not-allowed disabled:opacity-50">
            {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
            Save
          </button>
        </div>
      </motion.form>
    </motion.div>
  );
}
