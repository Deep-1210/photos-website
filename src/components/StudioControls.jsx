/** Small dark-theme form controls used by the highlight video studio. */

export function Section({ title, children, aside }) {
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

/** A row of mutually exclusive buttons (a radio group). */
export function Segmented({ label, options, value, onChange, disabled = false }) {
  return (
    <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1" role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const selected = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            title={option.hint}
            onClick={() => onChange(option.key)}
            className={`h-9 min-w-0 flex-1 cursor-pointer truncate rounded-lg px-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed ${selected ? 'bg-white text-stone-900' : 'text-white/70 hover:bg-white/10 hover:text-white'} ${disabled && !selected ? 'opacity-40' : ''}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** A labelled slider with its value shown. `format` turns the value into text. */
export function Slider({ label, value, min, max, step = 1, onChange, disabled = false, format = (v) => (v > 0 ? `+${v}` : String(v)), marker }) {
  return (
    <label className={`block ${disabled ? 'opacity-50' : ''}`}>
      <span className="mb-1.5 flex items-center justify-between text-sm text-white/80">
        {label}
        <span className="text-xs tabular-nums text-white/50">{format(value)}</span>
      </span>
      <span className="relative block">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label={label}
          className="h-1.5 w-full cursor-pointer accent-white disabled:cursor-not-allowed"
        />
        {marker !== undefined && (
          <span className="pointer-events-none absolute -bottom-1.5 h-1 w-px bg-white/40" style={{ left: `${((marker - min) / (max - min)) * 100}%` }} aria-hidden="true" />
        )}
      </span>
    </label>
  );
}

/** An on/off switch with a label and optional hint. */
export function Toggle({ label, hint, checked, onChange, disabled = false, icon: Icon }) {
  return (
    <label className={`flex cursor-pointer items-center justify-between gap-3 py-1 ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}>
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-sm text-white/85">
          {Icon && <Icon className="h-4 w-4 shrink-0" />}
          {label}
        </span>
        {hint && <span className="mt-0.5 block text-[11px] leading-snug text-white/45">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
      <span
        aria-hidden="true"
        className="relative h-6 w-10 shrink-0 rounded-full bg-white/15 transition-colors peer-checked:bg-white peer-focus-visible:ring-2 peer-focus-visible:ring-white/60 after:absolute after:left-1 after:top-1 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4 peer-checked:after:bg-stone-900"
      />
    </label>
  );
}

const fieldClass =
  'h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40 disabled:cursor-not-allowed disabled:opacity-50';

export function TextField({ label, value, onChange, placeholder, maxLength = 40, disabled = false, hideLabel = false }) {
  return (
    <label className="block">
      {!hideLabel && <span className="mb-1.5 block text-sm text-white/80">{label}</span>}
      <input value={value} onChange={(event) => onChange(event.target.value.slice(0, maxLength))} placeholder={placeholder} disabled={disabled} aria-label={label} className={fieldClass} />
    </label>
  );
}

export function SelectField({ label, value, onChange, options, disabled = false, hideLabel = false }) {
  return (
    <label className="block">
      {!hideLabel && <span className="mb-1.5 block text-sm text-white/80">{label}</span>}
      <select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} aria-label={label} className={`${fieldClass} cursor-pointer px-3 [&>option]:bg-stone-900`}>
        {options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
