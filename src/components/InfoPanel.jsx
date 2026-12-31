import { motion } from 'framer-motion';
import { Calendar, Camera, Clock, ExternalLink, FileImage, FolderOpen, HardDrive, Maximize2, Upload, Users, X } from 'lucide-react';
import { formatBytes, formatDate, formatDuration, formatImageType, getDriveViewUrl } from '../utils/imageHelpers.js';

const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function Row({ icon: Icon, label, children }) {
  return (
    <div className="flex gap-4 py-3.5">
      <Icon className="mt-0.5 h-4.5 w-4.5 shrink-0 text-white/45" strokeWidth={1.8} />
      <div className="min-w-0">
        <dt className="text-xs uppercase tracking-[0.14em] text-white/45">{label}</dt>
        <dd className="mt-1 break-words text-sm text-white/90">{children}</dd>
      </div>
    </div>
  );
}

export default function InfoPanel({ photo, onClose, onOpenPerson }) {
  const megapixels = photo.width && photo.height ? ((photo.width * photo.height) / 1e6).toFixed(1) : null;

  return (
    <motion.aside
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      aria-label="Photo details"
      className="absolute inset-x-0 bottom-0 z-20 max-h-[65%] overflow-y-auto rounded-t-3xl border-t border-white/10 bg-stone-900/95 px-6 pb-8 pt-5 backdrop-blur-xl sm:static sm:max-h-none sm:w-80 sm:shrink-0 sm:rounded-none sm:border-l sm:border-t-0 sm:bg-stone-900/60"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-semibold text-white">Details</h2>
        <button type="button" onClick={onClose} className="icon-btn-dark h-9 w-9" aria-label="Close details">
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      <dl className="mt-3 divide-y divide-white/10">
        <Row icon={FileImage} label="File name">
          {photo.name}
        </Row>
        {photo.people?.length > 0 && (
          <Row icon={Users} label="People">
            <span className="flex flex-wrap gap-1.5 pt-0.5">
              {photo.people.map((name, i) => (
                <button
                  key={photo.peopleKeys[i]}
                  type="button"
                  onClick={() => onOpenPerson?.(photo.peopleKeys[i])}
                  className="cursor-pointer rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-white/20"
                  title={`See all photos of ${name}`}
                >
                  {name}
                </button>
              ))}
            </span>
          </Row>
        )}
        {photo.albumName && (
          <Row icon={FolderOpen} label="Album">
            {photo.albumName}
          </Row>
        )}
        {photo.isVideo && photo.duration && (
          <Row icon={Clock} label="Duration">
            {formatDuration(photo.duration)}
          </Row>
        )}
        {photo.takenAt && (
          <Row icon={Calendar} label="Date taken">
            {formatDate(photo.takenAt)} · {timeFormatter.format(photo.takenAt)}
          </Row>
        )}
        {photo.createdAt && (
          <Row icon={Upload} label="Uploaded">
            {formatDate(photo.createdAt)}
          </Row>
        )}
        {photo.width && photo.height && (
          <Row icon={Maximize2} label="Dimensions">
            {photo.width.toLocaleString()} × {photo.height.toLocaleString()} px
            {megapixels && <span className="text-white/50"> · {megapixels} MP</span>}
          </Row>
        )}
        {(photo.size || photo.mimeType) && (
          <Row icon={HardDrive} label="File">
            {[formatImageType(photo.mimeType), formatBytes(photo.size)].filter(Boolean).join(' · ')}
          </Row>
        )}
        {photo.camera && (
          <Row icon={Camera} label="Camera">
            {photo.camera}
          </Row>
        )}
      </dl>

      <a
        href={getDriveViewUrl(photo)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/20"
      >
        <ExternalLink className="h-4 w-4" />
        Open in Google Drive
      </a>
    </motion.aside>
  );
}
