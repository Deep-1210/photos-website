import { motion } from 'framer-motion';
import { UserMinus, UserPlus, X } from 'lucide-react';
import { formatCount } from '../utils/imageHelpers.js';

/** Action bar for select mode: tag or untag many photos at once. */
export default function SelectionBar({ count, total, onSelectAll, onClear, onAddPeople, onRemovePeople, onDone, busy }) {
  const allSelected = count > 0 && count === total;
  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 30 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-x-3 bottom-4 z-50 mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-3xl border border-line bg-paper/95 p-2 pl-5 shadow-lift backdrop-blur-xl sm:rounded-full"
      role="toolbar"
      aria-label="Selected photos"
    >
      <div className="flex items-center gap-3 text-sm">
        <span className="font-semibold text-ink">{formatCount(count)} selected</span>
        <button type="button" onClick={allSelected ? onClear : onSelectAll} className="cursor-pointer text-muted underline-offset-4 hover:text-ink hover:underline">
          {allSelected ? 'Clear' : `Select all ${formatCount(total)}`}
        </button>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onAddPeople} disabled={!count || busy} className="btn-primary py-2 disabled:cursor-not-allowed disabled:opacity-50">
          <UserPlus className="h-4 w-4" />
          Add people
        </button>
        <button type="button" onClick={onRemovePeople} disabled={!count || busy} className="btn-ghost py-2 disabled:cursor-not-allowed disabled:opacity-50">
          <UserMinus className="h-4 w-4" />
          <span className="hidden sm:inline">Remove people</span>
        </button>
        <button type="button" onClick={onDone} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink" aria-label="Exit select mode" title="Done">
          <X className="h-5 w-5" />
        </button>
      </div>
    </motion.div>
  );
}
