import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Copy, Download, X } from 'lucide-react';
import QRCode from 'qrcode';
import { copyText } from '../utils/shareHelpers.js';
import { useT } from '../i18n/index.jsx';

/** Modal with a scannable QR code for a link, plus copy and download actions. */
export default function QrDialog({ url, title, subtitle, onClose }) {
  const t = useT();
  const [dataUrl, setDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#1c1917', light: '#ffffff' } })
      .then((value) => !cancelled && setDataUrl(value))
      .catch(() => !cancelled && setDataUrl(''));
    return () => {
      cancelled = true;
    };
  }, [url]);

  // Capture phase so Esc closes only this dialog, not a viewer underneath it.
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Tab') return;
      event.stopPropagation();
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [onClose]);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const fileName = `memories-qr-${(title || 'link').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-sm"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={t('QR code for {title}', { title })}
    >
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-sm rounded-[2rem] border border-line bg-paper p-7 text-center text-ink shadow-lift"
      >
        <button type="button" onClick={onClose} className="absolute right-4 top-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink" aria-label={t('Close')}>
          <X className="h-4.5 w-4.5" />
        </button>
        <p className="eyebrow">{t('Scan to open')}</p>
        <h2 className="mt-2 truncate px-6 font-display text-3xl font-semibold">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-muted">{typeof subtitle === 'string' ? t(subtitle) : subtitle}</p>}

        <div className="mx-auto mt-6 aspect-square w-full max-w-64 overflow-hidden rounded-2xl bg-white p-2 ring-1 ring-black/5">
          {dataUrl ? <img src={dataUrl} alt={t('QR code linking to {url}', { url })} className="h-full w-full" /> : <div className="skeleton h-full w-full rounded-xl" />}
        </div>

        <p className="mt-5 truncate rounded-full bg-sand px-4 py-2 text-xs text-muted" title={url}>
          {url}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => copyText(url).then(() => setCopied(true)).catch(() => {})}
            className="btn-ghost w-full"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            {copied ? t('Copied') : t('Copy link')}
          </button>
          <a href={dataUrl || undefined} download={fileName} aria-disabled={!dataUrl} className={`btn-primary w-full py-2.5 ${dataUrl ? '' : 'pointer-events-none opacity-50'}`}>
            <Download className="h-4 w-4" />
            {t('Download')}
          </a>
        </div>
      </motion.div>
    </motion.div>
  );
}
