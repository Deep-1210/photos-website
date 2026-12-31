import { AnimatePresence, motion } from 'framer-motion';

/** Small status message shown near the top of the screen. `toast` is { id, message } or null. */
export default function Toast({ toast }) {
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
            className="rounded-full bg-ink/95 px-5 py-3 text-sm font-medium text-white shadow-lift ring-1 ring-white/10 backdrop-blur"
          >
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
