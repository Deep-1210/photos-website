import { forwardRef, useEffect } from 'react';
import { Search, X } from 'lucide-react';

const SearchBar = forwardRef(function SearchBar({ value, onChange, resultCount, placeholder = 'Search by file name…' }, ref) {
  // Press "/" anywhere to jump to search.
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if (typing) return;
      event.preventDefault();
      ref?.current?.focus();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [ref]);

  return (
    <div className="relative w-full sm:max-w-sm" role="search">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-stone-400" strokeWidth={1.8} />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value) {
            event.stopPropagation();
            onChange('');
          }
        }}
        placeholder={placeholder}
        aria-label="Search photos by file name"
        className="h-12 w-full rounded-full border border-line bg-paper pl-11 pr-20 text-sm text-ink shadow-soft outline-none transition-all duration-300 placeholder:text-stone-400 focus:border-stone-300 focus:shadow-lift [&::-webkit-search-cancel-button]:hidden"
      />
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
        {value ? (
          <>
            <span className="hidden text-xs text-muted sm:inline" aria-live="polite">
              {resultCount}
            </span>
            <button
              type="button"
              onClick={() => {
                onChange('');
                ref?.current?.focus();
              }}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-stone-500 transition-colors hover:bg-sand hover:text-ink"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          </>
        ) : (
          <kbd className="mr-2 hidden rounded-md border border-line bg-canvas px-2 py-0.5 font-sans text-xs text-stone-400 sm:inline">/</kbd>
        )}
      </div>
    </div>
  );
});

export default SearchBar;
