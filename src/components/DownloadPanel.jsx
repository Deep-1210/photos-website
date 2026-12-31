import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { CircleAlert, CircleCheck, FolderDown, X } from 'lucide-react';
import { formatCount } from '../utils/imageHelpers.js';

const AUTO_CLOSE_MS = 8000;

/** Progress card for a zip download: download = { label, done, total, failed, status, message } */
export default function DownloadPanel({ download, onCancel, onClose }) {
  const { label, done, total, failed, status } = download;
  const percent = total ? Math.round((done / total) * 100) : 0;

  useEffect(() => {
    if (status !== 'done') return undefined;
    const timer = setTimeout(onClose, AUTO_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [status, onClose]);

  const Icon = status === 'done' ? CircleCheck : status === 'error' ? CircleAlert : FolderDown;
  const heading =
    status === 'done' ? 'Download ready' : status === 'error' ? 'Download failed' : status === 'saving' ? 'Saving zip…' : `Downloading ${formatCount(done)} of ${formatCount(total)}`;
  const detail =
    status === 'error'
      ? download.message || 'Something went wrong.'
      : status === 'done'
        ? `${formatCount(total - failed)} saved${failed ? `, ${formatCount(failed)} couldn’t be downloaded` : ''}`
        : label;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 24, scale: 0.98 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="fixed bottom-4 right-4 z-[45] w-[min(22rem,calc(100vw-2rem))] rounded-3xl border border-line bg-paper/95 p-4 shadow-lift backdrop-blur-xl"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${status === 'error' ? 'bg-red-500/10 text-red-500' : 'bg-accent-soft text-accent'}`}>
          <Icon className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{heading}</p>
          <p className="mt-0.5 truncate text-xs text-muted" title={detail}>
            {detail}
          </p>
        </div>
        <button
          type="button"
          onClick={status === 'running' || status === 'saving' ? onCancel : onClose}
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink"
          aria-label={status === 'running' || status === 'saving' ? 'Cancel download' : 'Close'}
          title={status === 'running' || status === 'saving' ? 'Cancel' : 'Close'}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {(status === 'running' || status === 'saving') && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sand">
          <motion.div className="h-full rounded-full bg-accent" animate={{ width: `${Math.max(percent, 3)}%` }} transition={{ duration: 0.4 }} />
        </div>
      )}
    </motion.div>
  );
}
