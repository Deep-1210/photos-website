import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { getThumbnailUrl, getVideoEmbedUrl } from '../utils/imageHelpers.js';

/** Plays a Drive video with Drive's own embedded player, sized to the video's aspect ratio. */
export default function VideoPlayer({ photo }) {
  const [loaded, setLoaded] = useState(false);
  const ratio = photo.aspectRatio || 16 / 9;

  return (
    <div className="flex h-full w-full items-center justify-center" style={{ containerType: 'size' }}>
      <div className="relative overflow-hidden rounded-xl bg-black" style={{ width: `min(100cqw, calc(100cqh * ${ratio}))`, aspectRatio: String(ratio) }}>
        {!loaded && (
          <>
            <img src={getThumbnailUrl(photo, 800)} alt="" aria-hidden="true" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover opacity-50 blur-sm" />
            <div className="absolute inset-0 flex items-center justify-center">
              <LoaderCircle className="h-8 w-8 animate-spin text-white/70" />
            </div>
          </>
        )}
        <iframe
          key={photo.id}
          src={getVideoEmbedUrl(photo)}
          title={photo.title}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          onLoad={() => setLoaded(true)}
          className={`relative h-full w-full border-0 transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
    </div>
  );
}
