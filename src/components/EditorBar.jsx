import { motion } from 'framer-motion';
import { LogOut, PenLine } from 'lucide-react';

/** Floating reminder that tag editing is on, with a sign-out button. */
export default function EditorBar({ user, onSignOut, hidden }) {
  const name = user?.displayName || user?.emailAddress || 'Editor';
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: hidden ? 0 : 1, y: hidden ? 20 : 0 }}
      exit={{ opacity: 0, y: 20 }}
      className={`fixed bottom-5 left-5 z-40 flex items-center gap-3 rounded-full border border-line bg-paper/95 py-1.5 pl-1.5 pr-2 shadow-lift backdrop-blur ${hidden ? 'pointer-events-none' : ''}`}
    >
      {user?.photoLink ? (
        <img src={user.photoLink} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full object-cover" />
      ) : (
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent">
          <PenLine className="h-4 w-4" />
        </span>
      )}
      <span className="hidden min-w-0 sm:block">
        <span className="block text-[11px] uppercase tracking-[0.14em] text-muted">Editing tags</span>
        <span className="block max-w-48 truncate text-sm font-medium text-ink" title={user?.emailAddress}>
          {name}
        </span>
      </span>
      <button type="button" onClick={onSignOut} className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium text-muted transition-colors hover:bg-sand hover:text-ink" title="Sign out">
        <LogOut className="h-3.5 w-3.5" />
        <span className="sm:hidden">Sign out</span>
      </button>
    </motion.div>
  );
}
