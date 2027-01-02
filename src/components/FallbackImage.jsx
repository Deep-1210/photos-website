import { memo, useCallback, useState } from 'react';
import { PLACEHOLDER_IMAGE } from '../utils/imageHelpers.js';

/**
 * <img> that walks through a list of source URLs on error and finally shows a placeholder.
 * Fades in once loaded.
 */
function FallbackImage({ sources, alt, className = '', loading = 'lazy', onLoad, onAllFailed, rotate = 0, style, ...rest }) {
  const sourceKey = sources.join('|');
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [shownKey, setShownKey] = useState(sourceKey);

  // New sources: start over. Done while rendering (not in an effect) so a cached image whose
  // load event fires straight away is not reset to invisible afterwards.
  if (shownKey !== sourceKey) {
    setShownKey(sourceKey);
    setIndex(0);
    setLoaded(false);
  }

  // A cached image can finish before React attaches onLoad: catch that too.
  const checkComplete = useCallback((node) => {
    if (node?.complete && node.naturalWidth > 0) setLoaded(true);
  }, []);

  const failed = index >= sources.length;
  const src = failed ? PLACEHOLDER_IMAGE : sources[index];

  const quarter = rotate === 90 || rotate === 270;
  const image = (
    <img
      {...rest}
      ref={checkComplete}
      style={rotate === 180 ? { ...style, rotate: '180deg' } : quarter ? { ...style, '--rot': `${rotate}deg` } : style}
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
      className={`${className} ${quarter ? 'rot-img' : ''} transition-opacity duration-700 ${loaded ? 'opacity-100' : 'opacity-0'}`}
    />
  );
  // A photo turned a quarter sits in a frame that keeps the layout's shape (see .rot-frame in index.css).
  if (!quarter) return image;
  return <span className={`rot-frame ${/\babsolute\b/.test(className) ? 'absolute inset-0' : ''}`}>{image}</span>;
}

export default memo(FallbackImage);
