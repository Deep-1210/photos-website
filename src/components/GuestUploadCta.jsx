import { useState } from 'react';
import { motion } from 'framer-motion';
import { ImagePlus, LoaderCircle } from 'lucide-react';
import { useT } from '../i18n/index.jsx';

/** "Were you there? Add your photos" — shown when the Drive folder has a Guest uploads subfolder. */
export default function GuestUploadCta({ folder, onUpload }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  if (!folder) return null;
  const upload = async () => {
    setBusy(true);
    try {
      await onUpload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section id="add-photos" className="scroll-mt-20 py-6" aria-label={t('Add your photos')}>
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7 }}
          className="flex flex-col items-start gap-5 rounded-3xl border border-line bg-paper p-6 shadow-soft sm:flex-row sm:items-center sm:justify-between sm:p-8"
        >
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <ImagePlus className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{t('Were you there? Add your photos')}</h2>
              <p className="mt-1.5 max-w-xl text-sm text-muted">
                {t('Upload straight into “{folder}” with your Google account. They show up here after a refresh.', { folder: folder.name })}
              </p>
            </div>
          </div>
          <button type="button" onClick={upload} disabled={busy} className="btn-primary h-12 shrink-0 disabled:opacity-60">
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            {t('Add photos')}
          </button>
        </motion.div>
      </div>
    </section>
  );
}
