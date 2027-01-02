import { useEffect, useId, useState } from 'react';
import { motion } from 'framer-motion';
import { BriefcaseBusiness, Cake, LoaderCircle, X } from 'lucide-react';
import { MONTHS } from '../utils/peopleDates.js';

const fieldClass = 'h-11 w-full rounded-2xl border border-line bg-canvas px-3 text-sm text-ink outline-none transition-colors focus:border-accent disabled:opacity-50';
const daysIn = (month, year) => new Date(year || 2000, month, 0).getDate();

/** Day, month and (optional or required) year, as three selects/inputs. value = { month, day, year? } | null */
function DateFields({ legend, icon: Icon, value, onChange, yearRequired = false, yearHint, disabled }) {
  const id = useId();
  const [month, setMonth] = useState(value?.month || '');
  const [day, setDay] = useState(value?.day || '');
  const [year, setYear] = useState(value?.year ? String(value.year) : '');
  const thisYear = new Date().getFullYear();

  useEffect(() => {
    const y = /^\d{4}$/.test(year) ? Number(year) : undefined;
    const okYear = y === undefined ? !yearRequired && !year : y >= 1900 && y <= thisYear;
    if (month && day && okYear && Number(day) <= daysIn(Number(month), y)) onChange({ month: Number(month), day: Number(day), ...(y ? { year: y } : {}) });
    else onChange(month || day || year ? 'invalid' : null);
  }, [month, day, year]); // eslint-disable-line react-hooks/exhaustive-deps

  const clear = () => {
    setMonth('');
    setDay('');
    setYear('');
  };

  return (
    <fieldset className="mt-5" disabled={disabled}>
      <legend className="mb-2 flex w-full items-center justify-between text-xs font-semibold uppercase tracking-[0.16em] text-muted">
        <span className="inline-flex items-center gap-2">
          <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          {legend}
        </span>
        {(month || day || year) && (
          <button type="button" onClick={clear} className="cursor-pointer text-[11px] font-medium normal-case tracking-normal text-accent hover:underline">
            Remove
          </button>
        )}
      </legend>
      <div className="grid grid-cols-[4.5rem_1fr_5.5rem] gap-2">
        <label className="sr-only" htmlFor={`${id}-d`}>{`${legend} day`}</label>
        <select id={`${id}-d`} value={day} onChange={(e) => setDay(e.target.value)} className={fieldClass}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i + 1} value={i + 1}>{i + 1}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor={`${id}-m`}>{`${legend} month`}</label>
        <select id={`${id}-m`} value={month} onChange={(e) => setMonth(e.target.value)} className={fieldClass}>
          <option value="">Month</option>
          {MONTHS.map((name, i) => (
            <option key={name} value={i + 1}>{name}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor={`${id}-y`}>{`${legend} year${yearRequired ? '' : ' (optional)'}`}</label>
        <input
          id={`${id}-y`}
          inputMode="numeric"
          maxLength={4}
          placeholder={yearRequired ? 'Year' : 'Year?'}
          value={year}
          onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))}
          className={fieldClass}
        />
      </div>
      {yearHint && <p className="mt-1.5 text-xs text-muted">{yearHint}</p>}
    </fieldset>
  );
}

/**
 * Set a person's birthday and work anniversary (saved in the main Drive folder's description).
 * onSave({ birthday, anniversary }) → Promise<boolean>; null removes a date.
 */
export default function PeopleDatesDialog({ person, dates, onSave, onClose }) {
  const [birthday, setBirthday] = useState(dates?.birthday || null);
  const [anniversary, setAnniversary] = useState(dates?.anniversary || null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const handleKey = (event) => {
      event.stopPropagation();
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [busy, onClose]);

  const invalid = birthday === 'invalid' || anniversary === 'invalid';
  const unchanged = JSON.stringify(birthday) === JSON.stringify(dates?.birthday || null) && JSON.stringify(anniversary) === JSON.stringify(dates?.anniversary || null);

  const submit = async (event) => {
    event.preventDefault();
    if (busy || invalid || unchanged) return;
    setBusy(true);
    try {
      const ok = await onSave({ birthday, anniversary });
      if (ok !== false) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-sm"
      onClick={(event) => event.target === event.currentTarget && !busy && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={`Dates for ${person.name}`}
    >
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-[1.75rem] border border-line bg-paper p-7 text-ink shadow-lift"
      >
        <button type="button" onClick={onClose} disabled={busy} className="absolute right-4 top-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink" aria-label="Close">
          <X className="h-4.5 w-4.5" />
        </button>
        <h2 className="pr-8 font-display text-3xl font-semibold">{person.name}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          The home page celebrates these days with their photos. They are saved in the description of the main Google Drive folder, which anyone with the folder link can read.
        </p>

        <DateFields legend="Birthday" icon={Cake} value={dates?.birthday} onChange={setBirthday} yearHint="The year is optional and never shown as an age." disabled={busy} />
        <DateFields legend="Work anniversary" icon={BriefcaseBusiness} value={dates?.anniversary} onChange={setAnniversary} yearRequired yearHint="The day they joined, to count the years." disabled={busy} />

        {invalid && (
          <p className="mt-4 text-sm text-red-600" role="alert">
            Pick a day and month (and a year for the work anniversary), or press Remove.
          </p>
        )}

        <div className="mt-7 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" disabled={busy || invalid || unchanged} className="btn-primary disabled:cursor-not-allowed disabled:opacity-50">
            {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
            Save
          </button>
        </div>
      </motion.form>
    </motion.div>
  );
}
