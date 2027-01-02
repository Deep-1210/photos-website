import { AnimatePresence, motion } from 'framer-motion';
import { useT } from '../i18n/index.jsx';

/**
 * Small status message shown near the top of the screen. `toast` is { id, message } or null.
 * A plain English message that has a translation is shown translated; anything else as given.
 */
export default function Toast({ toast }) {
  const t = useT();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-[80] flex justify-center px-4" role="status" aria-live="polite">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25 }}
            className="rounded-full bg-ink/95 px-5 py-3 text-sm font-medium text-canvas shadow-lift ring-1 ring-line backdrop-blur"
          >
            {typeof toast.message === 'string' ? t(toast.message) : toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
