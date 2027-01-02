import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MoreHorizontal } from 'lucide-react';

/**
 * A "More" button with a small menu of actions.
 * items: [{ key, label, icon, onClick, disabled, hint, divider }]  (divider: a line above the item)
 * `placement` 'up' opens above the button (for bars at the bottom of the screen).
 */
export default function MoreMenu({ items, label = 'More', className = 'btn-ghost', placement = 'down', showLabel = false, disabled = false }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const menuId = useId();
  const visible = items.filter(Boolean);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (event.type === 'keydown') {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
      } else if (rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close, true);
    // Focus the first item, so the menu works from the keyboard.
    requestAnimationFrame(() => rootRef.current?.querySelector('[role=menuitem]:not([disabled])')?.focus());
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close, true);
    };
  }, [open]);

  const moveFocus = (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const entries = [...rootRef.current.querySelectorAll('[role=menuitem]:not([disabled])')];
    const index = entries.indexOf(document.activeElement);
    entries[(index + (event.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length]?.focus();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        disabled={disabled}
        className={`${className} disabled:cursor-not-allowed disabled:opacity-50`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={showLabel ? undefined : label}
        title={label}
      >
        <MoreHorizontal className="h-4 w-4" />
        {showLabel && <span>{label}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={moveFocus}
            initial={{ opacity: 0, y: placement === 'up' ? 6 : -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: placement === 'up' ? 6 : -6 }}
            transition={{ duration: 0.16 }}
            className={`absolute right-0 z-50 w-60 overflow-hidden rounded-2xl border border-line bg-paper p-1.5 text-ink shadow-lift ${placement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'}`}
          >
            {visible.map(({ key, label: itemLabel, icon: Icon, onClick, disabled: itemDisabled, hint, divider }) => (
              <div key={key}>
                {divider && <div className="my-1 h-px bg-line" role="separator" />}
                <button
                  type="button"
                  role="menuitem"
                  disabled={itemDisabled}
                  title={hint}
                  onClick={() => {
                    setOpen(false);
                    onClick();
                  }}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-sand focus:bg-sand focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  {Icon && <Icon className="h-4 w-4 shrink-0 text-muted" />}
                  <span className="min-w-0 flex-1">{itemLabel}</span>
                </button>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
