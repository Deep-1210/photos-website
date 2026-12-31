import { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { LoaderCircle, X } from 'lucide-react';

/**
 * Small modal for editor actions: asks for text (with name suggestions) or just a confirmation.
 * `onConfirm(value)` may return a promise; the dialog shows a spinner and closes when it resolves to true.
 */
export default function PromptDialog({
  title,
  message,
  label,
  placeholder,
  initialValue = '',
  suggestions = [],
  withInput = true,
  confirmLabel = 'Save',
  tone = 'default',
  onConfirm,
  onClose,
}) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const listId = useId();

  useEffect(() => {
    const timer = setTimeout(() => (withInput ? inputRef.current?.select() : null), 50);
    return () => clearTimeout(timer);
  }, [withInput]);

  // Capture phase, so keys don't reach a viewer underneath.
  useEffect(() => {
    const handleKey = (event) => {
      event.stopPropagation();
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [busy, onClose]);

  const submit = async (event) => {
    event.preventDefault();
    if (busy || (withInput && !value.trim())) return;
    setBusy(true);
    try {
      const done = await onConfirm(value.trim());
      if (done !== false) onClose();
    } finally {
      setBusy(false);
    }
  };

  const danger = tone === 'danger';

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
        onSubmit={submit}
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-md rounded-[1.75rem] border border-line bg-paper p-7 text-ink shadow-lift"
      >
        <button type="button" onClick={onClose} disabled={busy} className="absolute right-4 top-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink" aria-label="Close">
          <X className="h-4.5 w-4.5" />
        </button>
        <h2 className="pr-8 font-display text-3xl font-semibold">{title}</h2>
        {message && <p className="mt-2 text-sm leading-relaxed text-muted">{message}</p>}

        {withInput && (
          <label className="mt-5 block">
            {label && <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-muted">{label}</span>}
            <input
              ref={inputRef}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={placeholder}
              list={suggestions.length ? listId : undefined}
              disabled={busy}
              autoComplete="off"
              className="h-12 w-full rounded-2xl border border-line bg-canvas px-4 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-accent"
            />
            {suggestions.length > 0 && (
              <datalist id={listId}>
                {suggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            )}
          </label>
        )}

        <div className="mt-7 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="btn-ghost">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || (withInput && !value.trim())}
            className={`btn-primary disabled:cursor-not-allowed disabled:opacity-50 ${danger ? '!bg-red-600 !text-white' : ''}`}
          >
            {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </motion.form>
    </motion.div>
  );
}
