import { motion } from 'framer-motion';
import { Calendar, CalendarClock, Camera, Clock, ExternalLink, Eye, EyeOff, FileImage, FolderOpen, Gift, HardDrive, ImageUp, LoaderCircle, MapPin, Maximize2, MessageSquareText, RotateCcw, RotateCw, SlidersHorizontal, Star, Upload, Users, X } from 'lucide-react';
import CaptionEditor from './CaptionEditor.jsx';
import PeopleEditor from './PeopleEditor.jsx';
import { formatBytes, formatDate, formatDuration, formatImageType, getDriveViewUrl } from '../utils/imageHelpers.js';
import { useT } from '../i18n/index.jsx';
import { formatTime } from '../i18n/format.js';

const TOOL = 'inline-flex cursor-pointer items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20 disabled:opacity-50';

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

export default function InfoPanel({ photo, onClose, onOpenPerson, editor }) {
  const t = useT();
  const canEdit = Boolean(editor?.isSignedIn);
  const busy = Boolean(editor?.busyIds?.has(photo.id));
  const megapixels = photo.width && photo.height ? ((photo.width * photo.height) / 1e6).toFixed(1) : null;

  return (
    <motion.aside
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      aria-label={t('Photo details')}
      className="absolute inset-x-0 bottom-0 z-20 max-h-[65%] overflow-y-auto rounded-t-3xl border-t border-white/10 bg-stone-900/95 px-6 pb-8 pt-5 backdrop-blur-xl sm:static sm:max-h-none sm:w-80 sm:shrink-0 sm:rounded-none sm:border-l sm:border-t-0 sm:bg-stone-900/60"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-semibold text-white">{t('Details')}</h2>
        <button type="button" onClick={onClose} className="icon-btn-dark h-9 w-9" aria-label={t('Close details')}>
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      <dl className="mt-3 divide-y divide-white/10">
        {(photo.caption || canEdit) && (
          <Row icon={MessageSquareText} label={t('Caption')}>
            <CaptionEditor key={photo.id} photo={photo} editor={editor} />
          </Row>
        )}
        <Row icon={FileImage} label={t('File name')}>
          {photo.name}
        </Row>
        {(photo.people?.length > 0 || editor?.enabled) && (
          <Row icon={Users} label={t('People')}>
            <PeopleEditor photo={photo} editor={editor} onOpenPerson={onOpenPerson} />
          </Row>
        )}
        {photo.albumName && (
          <Row icon={FolderOpen} label={t('Album')}>
            {photo.albumName}
          </Row>
        )}
        {photo.isVideo && photo.duration && (
          <Row icon={Clock} label={t('Duration')}>
            {formatDuration(photo.duration)}
          </Row>
        )}
        {photo.dateSetting && photo.displayDate ? (
          <Row icon={Calendar} label={t('Date')}>
            {formatDate(photo.displayDate)}
            {photo.dateSetting.includes(' ') ? ` · ${formatTime(photo.displayDate)}` : ''}
            <span className="block text-xs text-white/50">
              {t('Set on the website')}
              {photo.takenAt ? ` · ${t('camera says {date}', { date: formatDate(photo.takenAt) })}` : ''}
            </span>
          </Row>
        ) : (
          photo.takenAt && (
            <Row icon={Calendar} label={t('Date taken')}>
              {formatDate(photo.takenAt)} · {formatTime(photo.takenAt)}
            </Row>
          )
        )}
        {photo.createdAt && (
          <Row icon={Upload} label={t('Uploaded')}>
            {formatDate(photo.createdAt)}
          </Row>
        )}
        {photo.width && photo.height && (
          <Row icon={Maximize2} label={t('Dimensions')}>
            {photo.width.toLocaleString()} × {photo.height.toLocaleString()} px
            {megapixels && <span className="text-white/50"> · {megapixels} MP</span>}
          </Row>
        )}
        {(photo.size || photo.mimeType) && (
          <Row icon={HardDrive} label={t('File')}>
            {[formatImageType(photo.mimeType), formatBytes(photo.size)].filter(Boolean).join(' · ')}
          </Row>
        )}
        {photo.location && (
          <Row icon={MapPin} label={t('Location')}>
            <a
              href={`https://www.google.com/maps?q=${photo.location.lat},${photo.location.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-white/30 underline-offset-4 hover:decoration-white"
            >
              {photo.location.lat.toFixed(5)}, {photo.location.lng.toFixed(5)}
            </a>
          </Row>
        )}
        {photo.camera && (
          <Row icon={Camera} label={t('Camera')}>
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
        {t('Open in Google Drive')}
      </a>

      {!photo.isVideo && editor?.tools && (
        <div className="mt-6">
          <p className="text-xs uppercase tracking-[0.14em] text-white/45">{t('Create')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => editor.tools.editPhoto(photo)} className={TOOL}>
              <SlidersHorizontal className="h-4 w-4" />
              {t('Edit photo')}
            </button>
            <button type="button" onClick={() => editor.tools.makeCard(photo)} className={TOOL}>
              <Gift className="h-4 w-4" />
              {t('Make a card')}
            </button>
          </div>
        </div>
      )}

      {canEdit && (
        <div className="mt-6 rounded-2xl border border-white/10 p-4">
          <p className="text-xs text-white/55">{photo.hidden ? t('This photo is hidden. Only editors can see it.') : t('Hide blurry shots or duplicates. The file stays in Drive.')}</p>
          <button
            type="button"
            onClick={() => editor.setHidden([photo.id], !photo.hidden)}
            disabled={busy}
            className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20 disabled:opacity-50"
          >
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : photo.hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            {photo.hidden ? t('Show on the site') : t('Hide from the site')}
          </button>
        </div>
      )}

      {canEdit && !photo.isVideo && (
        <div className="mt-3 rounded-2xl border border-white/10 p-4">
          <p className="text-xs uppercase tracking-[0.14em] text-white/45">{t('Photo tools')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => editor.rotate([photo.id], -90)} disabled={busy} className={TOOL} title={t('Turn left')}>
              <RotateCcw className="h-4 w-4" />
              {t('Left')}
            </button>
            <button type="button" onClick={() => editor.rotate([photo.id], 90)} disabled={busy} className={TOOL} title={t('Turn right')}>
              <RotateCw className="h-4 w-4" />
              {t('Right')}
            </button>
            <button type="button" onClick={() => editor.setFeatured([photo.id], !photo.featured)} disabled={busy} className={`${TOOL} ${photo.featured ? 'bg-amber-300/20 text-amber-200' : ''}`} aria-pressed={photo.featured}>
              <Star className="h-4 w-4" fill={photo.featured ? 'currentColor' : 'none'} />
              {photo.featured ? t('Featured on home') : t('Feature on home')}
            </button>
            {photo.albumId && (
              <button type="button" onClick={() => editor.setAlbumCover(photo, !photo.cover)} disabled={busy} className={`${TOOL} ${photo.cover ? 'bg-sky-300/20 text-sky-200' : ''}`} aria-pressed={photo.cover}>
                <ImageUp className="h-4 w-4" />
                {photo.cover ? t('Album cover') : t('Make album cover')}
              </button>
            )}
            {editor.editDate && (
              <button type="button" onClick={() => editor.editDate(photo)} disabled={busy} className={TOOL}>
                <CalendarClock className="h-4 w-4" />
                {t('Change date')}
              </button>
            )}
          </div>
          <p className="mt-2.5 text-xs text-white/45">{t("Turning only changes how the photo shows on this site. The file in Drive isn't changed.")}</p>
        </div>
      )}
    </motion.aside>
  );
}
