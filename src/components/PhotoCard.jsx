import { memo, useMemo, useState } from 'react';
import { formatDate, getThumbnailSources } from '../utils/imageHelpers.js';
import FallbackImage from './FallbackImage.jsx';

function PhotoCard({ photo, index, onOpen, priority = false }) {
  const sources = useMemo(() => getThumbnailSources(photo, 640), [photo]);
  const [naturalRatio, setNaturalRatio] = useState(null);
  const ratio = photo.aspectRatio || naturalRatio;

  return (
    <button
      type="button"
      onClick={() => onOpen(index)}
      className="group relative block w-full cursor-zoom-in overflow-hidden rounded-2xl bg-sand shadow-soft ring-1 ring-black/[0.04] transition-all duration-500 ease-out hover:-translate-y-1 hover:shadow-lift"
      style={ratio ? { aspectRatio: String(ratio) } : { minHeight: '14rem' }}
      aria-label={`Open ${photo.name}`}
    >
      {!ratio && <span className="skeleton absolute inset-0" aria-hidden="true" />}
      <FallbackImage
        sources={sources}
        alt={photo.title}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        onLoad={(event) => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (!photo.aspectRatio && naturalWidth && naturalHeight) setNaturalRatio(naturalWidth / naturalHeight);
        }}
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.04]"
      />
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/0 opacity-0 transition-opacity duration-500 group-hover:opacity-100 group-focus-visible:opacity-100" />
      <span className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-2 p-4 text-left opacity-0 transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
        <span className="block truncate text-sm font-medium text-white">{photo.title}</span>
        {photo.displayDate && <span className="mt-0.5 block text-xs text-white/75">{formatDate(photo.displayDate, { short: true })}</span>}
      </span>
    </button>
  );
}

export default memo(PhotoCard);
