import { LoaderCircle, RotateCcw, Sparkles, X } from 'lucide-react';
import { formatCount } from '../utils/imageHelpers.js';

const PILL = 'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-xs font-medium transition-colors';

/** Turns smart search (search by what's in the photos) on or off, and shows how far along it is. */
export default function SmartSearchToggle({ smart, matched = 0, query = '' }) {
  if (!smart) return null;
  const { status, progress, done, total, enable, disable } = smart;

  if (status === 'off') {
    return (
      <button
        type="button"
        onClick={enable}
        className={`${PILL} cursor-pointer border-line bg-paper text-muted hover:border-muted/50 hover:text-ink`}
        title="Find photos by what’s in them (beach, cake, dog…), even without tags. Downloads a 150 MB model once and runs on your device; photos never leave it."
      >
        <Sparkles className="h-3.5 w-3.5" />
        Search inside photos
      </button>
    );
  }

  if (status === 'error') {
    return (
      <span className={`${PILL} border-amber-300/60 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200`} role="status">
        Smart search couldn’t load
        <button type="button" onClick={enable} className="inline-flex cursor-pointer items-center gap-1 underline-offset-2 hover:underline">
          <RotateCcw className="h-3 w-3" />
          Try again
        </button>
        <button type="button" onClick={disable} className="cursor-pointer" aria-label="Turn off smart search">
          <X className="h-3.5 w-3.5" />
        </button>
      </span>
    );
  }

  const label =
    status === 'loading'
      ? `Getting smart search ready… ${Math.round(progress * 100)}%`
      : status === 'indexing'
        ? `Smart search · looking at photos ${formatCount(done)} / ${formatCount(total)}`
        : 'Smart search on';
  return (
    <span className={`${PILL} border-accent/40 bg-accent-soft text-ink`} role="status" aria-live="polite">
      {status === 'ready' ? <Sparkles className="h-3.5 w-3.5 text-accent" /> : <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
      {label}
      {query.trim().length > 1 && matched > 0 && <span className="text-muted">· {formatCount(matched)} found by what’s in them</span>}
      <button type="button" onClick={disable} className="ml-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-black/10 hover:text-ink" aria-label="Turn off smart search" title="Turn off smart search">
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}
