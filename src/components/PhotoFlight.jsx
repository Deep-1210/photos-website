import { useEffect } from 'react';
import { useAnimate } from 'framer-motion';
import { fitRect, waitForViewerStage } from '../utils/flightHelpers.js';

const EASE = [0.22, 1, 0.36, 1];

/**
 * A copy of the thumbnail that flies between a gallery card and the viewer.
 * flight: { phase: 'open' | 'close', src, from, to?, ratio, radius }
 * Opening: waits for the viewer, flies to where the photo will sit, calls onLanded, then fades out.
 */
export default function PhotoFlight({ flight, onLanded, onDone }) {
  const [scope, animate] = useAnimate();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let target = flight.to;
      if (flight.phase === 'open') {
        const stage = await waitForViewerStage();
        target = stage ? fitRect(stage, flight.ratio) : null;
      }
      if (cancelled) return;
      if (!target || !scope.current) {
        onLanded?.();
        onDone();
        return;
      }
      const opening = flight.phase === 'open';
      await animate(
        scope.current,
        { left: target.left, top: target.top, width: target.width, height: target.height, borderRadius: opening ? 4 : flight.radius },
        { duration: opening ? 0.5 : 0.42, ease: EASE },
      );
      if (cancelled) return;
      onLanded?.();
      await animate(scope.current, { opacity: 0 }, { duration: opening ? 0.25 : 0.12 });
      if (!cancelled) onDone();
    })();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { from } = flight;
  return (
    <img
      ref={scope}
      src={flight.src}
      alt=""
      aria-hidden="true"
      referrerPolicy="no-referrer"
      draggable={false}
      className="pointer-events-none fixed z-[52] object-cover shadow-2xl will-change-[left,top,width,height]"
      style={{ left: from.left, top: from.top, width: from.width, height: from.height, borderRadius: flight.phase === 'open' ? flight.radius : 4 }}
    />
  );
}
