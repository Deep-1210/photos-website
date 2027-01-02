import { X } from 'lucide-react';

/** Header used by the game overlays: icon, title, subtitle and a close button. */
export function GameHeader({ icon: Icon, title, subtitle, onClose, children }) {
  return (
    <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold leading-tight sm:text-2xl">{title}</h2>
          {subtitle && <p className="truncate text-xs text-white/55">{subtitle}</p>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {children}
        <button type="button" onClick={onClose} className="icon-btn-dark bg-white/10" aria-label="Close" title="Close (Esc)" data-autofocus>
          <X className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}

export function Label({ children, id }) {
  return (
    <h3 id={id} className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
      {children}
    </h3>
  );
}

/** A row of radio buttons (role="radiogroup"), with arrow-key movement between options. */
export function Choice({ label, options, value, onChange, disabled = false }) {
  const onKeyDown = (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const enabled = options.filter((option) => !option.disabled);
    const index = enabled.findIndex((option) => option.key === value);
    const next = enabled[(index + step + enabled.length) % enabled.length];
    if (!next) return;
    onChange(next.key);
    const buttons = event.currentTarget.querySelectorAll('[role="radio"]');
    buttons[options.indexOf(next)]?.focus();
  };
  return (
    <div
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {options.map((option) => {
        const checked = value === option.key;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (!options.some((item) => item.key === value) && option === options[0]) ? 0 : -1}
            disabled={disabled || option.disabled}
            title={option.title}
            onClick={() => onChange(option.key)}
            className={`h-10 min-w-0 cursor-pointer truncate rounded-xl border px-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'border-white bg-white/10' : 'border-white/10 text-white/70 hover:border-white/30'}`}
          >
            {option.name}
          </button>
        );
      })}
    </div>
  );
}

export const primaryButton =
  'flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50';
export const secondaryButton =
  'flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/10 px-5 text-sm font-semibold hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50';
