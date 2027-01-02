import { memo, useMemo, useState } from 'react';
import { Check, Heart, Play } from 'lucide-react';
import { formatDate, formatDuration, getThumbnailSources } from '../utils/imageHelpers.js';
import FallbackImage from './FallbackImage.jsx';
import HeartBurst from './HeartBurst.jsx';
import { useT } from '../i18n/index.jsx';

function PhotoCard({ photo, index, onOpen, priority = false, isFavorite = false, onToggleFavorite, selectMode = false, selected = false, onToggleSelect }) {
  const t = useT();
  const sources = useMemo(() => getThumbnailSources(photo, 640), [photo]);
  const [naturalRatio, setNaturalRatio] = useState(null);
  const [burstKey, setBurstKey] = useState(0);
  const label = photo.caption ? photo.caption.split('\n')[0] : photo.title;
  const ratio = photo.aspectRatio || naturalRatio;

  return (
    <div
      data-photo-thumb={photo.id}
      className={`group relative w-full overflow-hidden rounded-2xl bg-sand shadow-soft transition-all duration-500 ease-out hover:-translate-y-1 hover:shadow-lift ${
        selected ? 'ring-4 ring-accent ring-offset-2 ring-offset-canvas' : 'ring-1 ring-black/[0.04]'
      }`}
      style={ratio ? { aspectRatio: String(ratio) } : { minHeight: '14rem' }}
    >
      <button
        type="button"
        onClick={() => (selectMode ? onToggleSelect(photo.id) : onOpen(index))}
        className={`absolute inset-0 block h-full w-full ${selectMode ? 'cursor-pointer' : 'cursor-zoom-in'}`}
        aria-label={selectMode ? t(selected ? 'Deselect {name}' : 'Select {name}', { name: photo.name }) : t('Open {name}', { name: photo.name })}
        aria-pressed={selectMode ? selected : undefined}
      >
        {!ratio && <span className="skeleton absolute inset-0" aria-hidden="true" />}
        <FallbackImage
          sources={sources}
          rotate={photo.rotate}
          alt={photo.title}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (!photo.aspectRatio && naturalWidth && naturalHeight) setNaturalRatio(naturalWidth / naturalHeight);
          }}
          className={`absolute inset-0 h-full w-full object-cover transition-transform duration-[900ms] ease-out ${selected ? 'scale-[0.97]' : 'group-hover:scale-[1.04]'}`}
        />
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/0 opacity-0 transition-opacity duration-500 group-hover:opacity-100 group-focus-within:opacity-100" />
        <span className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-2 p-4 text-left opacity-0 transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100">
          <span className="block truncate text-sm font-medium text-white">{label}</span>
          {photo.displayDate && <span className="mt-0.5 block text-xs text-white/75">{formatDate(photo.displayDate, { short: true })}</span>}
        </span>
        {photo.isVideo && (
          <span className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
            <Play className="h-3 w-3" fill="currentColor" />
            {formatDuration(photo.duration) || t('Video')}
          </span>
        )}
      </button>

      {selectMode && (
        <span
          className={`pointer-events-none absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full border-2 transition-all duration-200 ${
            selected ? 'border-accent bg-accent text-white' : 'border-white/90 bg-black/20 text-transparent'
          }`}
          aria-hidden="true"
        >
          <Check className="h-4 w-4" strokeWidth={3} />
        </span>
      )}

      {onToggleFavorite && !selectMode && (
        <button
          type="button"
          onClick={() => {
            if (!isFavorite) setBurstKey(Date.now());
            onToggleFavorite(photo.id);
          }}
          aria-pressed={isFavorite}
          aria-label={t(isFavorite ? 'Remove {name} from favorites' : 'Add {name} to favorites', { name: photo.name })}
          title={isFavorite ? t('Remove from favorites') : t('Add to favorites')}
          className={`absolute right-2.5 top-2.5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full backdrop-blur-md transition-all duration-300 hover:scale-110 active:scale-90 focus-visible:opacity-100 ${
            isFavorite
              ? 'bg-white/90 text-rose-500 opacity-100 shadow-soft'
              : 'bg-black/25 text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-black/40 [@media(hover:none)]:opacity-100'
          }`}
        >
          <Heart className="h-4 w-4" fill={isFavorite ? 'currentColor' : 'none'} strokeWidth={2} />
          <HeartBurst burstKey={burstKey} radius={16} />
        </button>
      )}
    </div>
  );
}

export default memo(PhotoCard);
