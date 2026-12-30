import { memo, useEffect, useState } from 'react';
import { PLACEHOLDER_IMAGE } from '../utils/imageHelpers.js';

/**
 * <img> that walks through a list of source URLs on error and finally shows a placeholder.
 * Fades in once loaded.
 */
function FallbackImage({ sources, alt, className = '', loading = 'lazy', onLoad, onAllFailed, ...rest }) {
  const sourceKey = sources.join('|');
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setIndex(0);
    setLoaded(false);
  }, [sourceKey]);

  const failed = index >= sources.length;
  const src = failed ? PLACEHOLDER_IMAGE : sources[index];

  return (
    <img
      {...rest}
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      draggable={false}
      onLoad={(event) => {
        setLoaded(true);
        onLoad?.(event);
      }}
      onError={() => {
        if (failed) return;
        const next = index + 1;
        setIndex(next);
        if (next >= sources.length) onAllFailed?.();
      }}
      className={`${className} transition-opacity duration-700 ${loaded ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

export default memo(FallbackImage);
