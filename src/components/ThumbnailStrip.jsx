import { memo, useEffect, useRef } from 'react';
import { Play } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { getThumbnailSources } from '../utils/imageHelpers.js';
import { useT } from '../i18n/index.jsx';

// Only render thumbnails near the current photo, so large albums stay fast.
const WINDOW = 40;

function ThumbnailStrip({ photos, index, onSelect }) {
  const t = useT();
  const activeRef = useRef(null);
  const start = Math.max(0, index - WINDOW);
  const end = Math.min(photos.length, index + WINDOW + 1);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [index]);

  if (photos.length < 2) return null;

  return (
    <nav aria-label={t('Photo thumbnails')} className="no-scrollbar overflow-x-auto px-4 pb-4 pt-2">
      <ul className="mx-auto flex w-max gap-1.5">
        {photos.slice(start, end).map((photo, offset) => {
          const photoIndex = start + offset;
          const active = photoIndex === index;
          return (
            <li key={photo.id}>
              <button
                ref={active ? activeRef : undefined}
                type="button"
                onClick={() => onSelect(photoIndex)}
                aria-label={t('Show {name}', { name: photo.name })}
                aria-current={active ? 'true' : undefined}
                className={`relative block h-12 w-12 cursor-pointer overflow-hidden rounded-lg bg-white/5 transition-all duration-300 sm:h-14 sm:w-14 ${
                  active ? 'opacity-100 ring-2 ring-white ring-offset-2 ring-offset-stone-950' : 'opacity-45 hover:opacity-90'
                }`}
              >
                <FallbackImage sources={getThumbnailSources(photo, 160)} rotate={photo.rotate} alt="" className="h-full w-full object-cover" />
                {photo.isVideo && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <Play className="h-4 w-4 text-white" fill="currentColor" />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default memo(ThumbnailStrip);
