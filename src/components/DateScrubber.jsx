import { useCallback, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useT } from '../i18n/index.jsx';

const MIN_LABEL_GAP = 0.055; // of the track height, so year labels never overlap

/**
 * A fast-scroll bar beside the gallery, like a phone's photo app: years along a track, a bubble
 * with the month while dragging, and a jump straight to that month on release.
 *
 * months: [{ key, label, shortLabel, year, start, count }] in gallery order; `total` photos in all.
 */
export default function DateScrubber({ months, total, activeKey, visible, onJump }) {
  const t = useT();
  const trackRef = useRef(null);
  const [drag, setDrag] = useState(null); // { fraction, month }
  const [hover, setHover] = useState(null);

  const positioned = useMemo(() => months.map((month) => ({ ...month, at: total ? month.start / total : 0 })), [months, total]);
  const years = useMemo(() => {
    const result = [];
    let lastAt = -1;
    positioned.forEach((month, i) => {
      if (i > 0 && month.year === positioned[i - 1].year) return;
      const label = month.year === 'undated' ? '—' : month.year;
      if (month.at - lastAt < MIN_LABEL_GAP && result.length) return;
      result.push({ key: month.key, label, at: month.at });
      lastAt = month.at;
    });
    return result;
  }, [positioned]);

  const monthAt = useCallback(
    (fraction) => {
      const index = Math.min(total - 1, Math.max(0, Math.floor(fraction * total)));
      let found = positioned[0];
      for (const month of positioned) {
        if (month.start <= index) found = month;
        else break;
      }
      return found;
    },
    [positioned, total],
  );

  const fractionFromEvent = (event) => {
    const rect = trackRef.current.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  };

  const activeIndex = Math.max(0, positioned.findIndex((month) => month.key === activeKey));
  const active = positioned[activeIndex];
  const thumbAt = drag ? drag.fraction : active ? active.at + (active.count / total) * 0.5 : 0;
  const bubble = drag?.month || hover?.month;
  const bubbleAt = drag ? drag.fraction : hover?.fraction;

  const onKeyDown = (event) => {
    let next = null;
    if (event.key === 'ArrowDown' || event.key === 'PageDown') next = positioned[Math.min(positioned.length - 1, activeIndex + 1)];
    else if (event.key === 'ArrowUp' || event.key === 'PageUp') next = positioned[Math.max(0, activeIndex - 1)];
    else if (event.key === 'Home') next = positioned[0];
    else if (event.key === 'End') next = positioned[positioned.length - 1];
    if (next) {
      event.preventDefault();
      onJump(next.key);
    }
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 12 }}
          transition={{ duration: 0.25 }}
          className="pointer-events-none fixed bottom-8 right-1 top-28 z-30 flex w-14 justify-end sm:right-3 lg:top-32"
        >
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label={t('Jump to a date')}
            aria-valuemin={0}
            aria-valuemax={Math.max(0, positioned.length - 1)}
            aria-valuenow={activeIndex}
            aria-valuetext={active?.label || ''}
            onKeyDown={onKeyDown}
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              const fraction = fractionFromEvent(event);
              setDrag({ fraction, month: monthAt(fraction) });
            }}
            onPointerMove={(event) => {
              const fraction = fractionFromEvent(event);
              if (drag) setDrag({ fraction, month: monthAt(fraction) });
              else if (event.pointerType === 'mouse') setHover({ fraction, month: monthAt(fraction) });
            }}
            onPointerUp={() => {
              if (drag?.month) onJump(drag.month.key);
              setDrag(null);
            }}
            onPointerCancel={() => setDrag(null)}
            onPointerLeave={() => setHover(null)}
            className="group pointer-events-auto relative h-full w-7 cursor-pointer sm:w-10 touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {/* Track */}
            <span className="absolute bottom-0 right-3 top-0 w-px bg-line transition-colors group-hover:bg-muted/50" />
            {years.map((year) => (
              <span
                key={year.key}
                className="absolute right-5 -translate-y-1/2 select-none text-[10px] font-semibold tabular-nums text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                style={{ top: `${year.at * 100}%` }}
              >
                {year.label}
              </span>
            ))}
            {years.map((year) => (
              <span key={`dot-${year.key}`} className="absolute right-[10px] h-[5px] w-[5px] -translate-y-1/2 rounded-full bg-muted/60" style={{ top: `${year.at * 100}%` }} />
            ))}
            {/* Thumb */}
            <motion.span
              className="absolute right-[5px] h-9 w-[15px] -translate-y-1/2 rounded-full border border-line bg-paper shadow-lift"
              animate={{ top: `${thumbAt * 100}%` }}
              transition={drag ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 40 }}
            />
            {/* Month bubble */}
            <AnimatePresence>
              {bubble && (
                <motion.span
                  key="bubble"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="absolute right-9 -translate-y-1/2 whitespace-nowrap rounded-full bg-ink px-3.5 py-1.5 text-sm font-semibold text-canvas shadow-lift"
                  style={{ top: `${(bubbleAt ?? 0) * 100}%` }}
                >
                  {bubble.label}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
