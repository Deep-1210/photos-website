import { useEffect, useRef } from 'react';

/**
 * Calls `onLoadMore` whenever the returned sentinel ref scrolls near the viewport.
 * `trigger` should change after each load (e.g. the visible item count) so the observer
 * re-checks the sentinel — if it is still on screen, the next batch loads immediately.
 */
export default function useInfiniteScroll({ onLoadMore, hasMore, trigger, rootMargin = '900px 0px' }) {
  const sentinelRef = useRef(null);
  const callbackRef = useRef(onLoadMore);

  useEffect(() => {
    callbackRef.current = onLoadMore;
  }, [onLoadMore]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) callbackRef.current?.();
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, trigger, rootMargin]);

  return sentinelRef;
}
