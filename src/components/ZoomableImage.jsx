import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ImageOff, LoaderCircle } from 'lucide-react';
import { getDriveViewUrl, getFullImageSources, getThumbnailUrl } from '../utils/imageHelpers.js';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 300;
const SWIPE_DISTANCE = 70;
const TAP_SLOP = 6;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** Turns its contents by the photo's website rotation, keeping the box the photo is fitted into. */
function Turned({ rotate = 0, children }) {
  if (rotate === 90 || rotate === 270) {
    return (
      <span className="rot-frame">
        <span className="rot-img block" style={{ '--rot': `${rotate}deg` }}>
          {children}
        </span>
      </span>
    );
  }
  if (rotate === 180) return <span className="relative block h-full w-full" style={{ rotate: '180deg' }}>{children}</span>;
  return children;
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Point relative to the element's centre. */
function relativePoint(element, clientX, clientY) {
  const rect = element.getBoundingClientRect();
  return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
}

/**
 * High-resolution image with zoom and pan:
 * mouse wheel / trackpad pinch, double-click or double-tap, two-finger pinch, and drag to pan.
 * At normal size, a horizontal swipe calls onSwipe(±1) and a tap outside the photo calls onBackdropTap.
 */
const ZoomableImage = forwardRef(function ZoomableImage({ photo, onSwipe, onBackdropTap, onZoomChange }, ref) {
  const sources = useMemo(() => getFullImageSources(photo), [photo]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [swipeX, setSwipeX] = useState(0);
  const [gesturing, setGesturing] = useState(false);

  const containerRef = useRef(null);
  const imageRef = useRef(null);
  const viewRef = useRef(view);
  const pointersRef = useRef(new Map());
  const gestureRef = useRef(null);
  const lastTapRef = useRef({ time: 0, x: 0, y: 0 });

  const failed = sourceIndex >= sources.length;
  const zoomed = view.scale > 1;

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    onZoomChange?.(zoomed);
  }, [zoomed, onZoomChange]);

  /** Size of the photo as drawn with object-contain inside the container. */
  const renderedSize = useCallback(() => {
    const container = containerRef.current;
    if (!container) return { width: 0, height: 0, boxWidth: 0, boxHeight: 0 };
    const boxWidth = container.clientWidth;
    const boxHeight = container.clientHeight;
    const image = imageRef.current;
    const turned = photo.rotate === 90 || photo.rotate === 270;
    const natural = image?.naturalWidth ? image.naturalWidth / image.naturalHeight : null;
    const ratio = natural ? (turned ? 1 / natural : natural) : photo.aspectRatio || boxWidth / boxHeight;
    let width = boxWidth;
    let height = boxWidth / ratio;
    if (height > boxHeight) {
      height = boxHeight;
      width = boxHeight * ratio;
    }
    return { width, height, boxWidth, boxHeight };
  }, [photo.aspectRatio, photo.rotate]);

  const applyView = useCallback(
    (scale, x, y) => {
      const nextScale = clamp(scale, MIN_SCALE, MAX_SCALE);
      if (nextScale <= 1.001) {
        const reset = { scale: 1, x: 0, y: 0 };
        viewRef.current = reset;
        setView(reset);
        return;
      }
      const { width, height, boxWidth, boxHeight } = renderedSize();
      const maxX = Math.max(0, (width * nextScale - boxWidth) / 2);
      const maxY = Math.max(0, (height * nextScale - boxHeight) / 2);
      const next = { scale: nextScale, x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
      viewRef.current = next;
      setView(next);
    },
    [renderedSize],
  );

  /** Zoom while keeping the point (px, py), relative to the centre, fixed on screen. */
  const zoomAt = useCallback(
    (targetScale, px = 0, py = 0) => {
      const { scale, x, y } = viewRef.current;
      const nextScale = clamp(targetScale, MIN_SCALE, MAX_SCALE);
      const factor = nextScale / scale;
      applyView(nextScale, px - (px - x) * factor, py - (py - y) * factor);
    },
    [applyView],
  );

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => zoomAt(viewRef.current.scale * 1.6),
      zoomOut: () => zoomAt(viewRef.current.scale / 1.6),
      reset: () => applyView(1, 0, 0),
      isZoomed: () => viewRef.current.scale > 1,
    }),
    [zoomAt, applyView],
  );

  // Wheel needs a non-passive listener so the page doesn't try to scroll.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const handleWheel = (event) => {
      event.preventDefault();
      const point = relativePoint(element, event.clientX, event.clientY);
      const sensitivity = event.ctrlKey ? 0.01 : 0.0025; // ctrlKey = trackpad pinch
      zoomAt(viewRef.current.scale * Math.exp(-event.deltaY * sensitivity), point.x, point.y);
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [zoomAt]);

  // Keep the zoomed photo inside its bounds when the window is resized.
  useEffect(() => {
    const handleResize = () => {
      const { scale, x, y } = viewRef.current;
      if (scale > 1) applyView(scale, x, y);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [applyView]);

  const handleTap = (event) => {
    const element = containerRef.current;
    const point = relativePoint(element, event.clientX, event.clientY);
    const now = performance.now();
    const last = lastTapRef.current;

    if (now - last.time < DOUBLE_TAP_MS && distance(point, last) < 30) {
      lastTapRef.current = { time: 0, x: 0, y: 0 };
      if (viewRef.current.scale > 1) applyView(1, 0, 0);
      else zoomAt(DOUBLE_TAP_SCALE, point.x, point.y);
      return;
    }
    lastTapRef.current = { time: now, x: point.x, y: point.y };

    if (viewRef.current.scale === 1) {
      const { width, height } = renderedSize();
      const outsidePhoto = Math.abs(point.x) > width / 2 || Math.abs(point.y) > height / 2;
      if (outsidePhoto) onBackdropTap?.();
    }
  };

  const startSinglePointerGesture = (x, y, extra = {}) => {
    const current = viewRef.current;
    gestureRef.current = {
      type: current.scale > 1 ? 'pan' : 'swipe',
      startX: x,
      startY: y,
      originX: current.x,
      originY: current.y,
      moved: false,
      ...extra,
    };
  };

  const handlePointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointersRef.current.values()];

    if (points.length === 2) {
      const [a, b] = points;
      const current = viewRef.current;
      gestureRef.current = {
        type: 'pinch',
        startDistance: distance(a, b) || 1,
        startScale: current.scale,
        originX: current.x,
        originY: current.y,
        startMid: relativePoint(containerRef.current, (a.x + b.x) / 2, (a.y + b.y) / 2),
      };
      setSwipeX(0);
    } else if (points.length === 1) {
      startSinglePointerGesture(event.clientX, event.clientY);
    }
    setGesturing(true);
  };

  const handlePointerMove = (event) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = gestureRef.current;
    if (!gesture) return;

    if (gesture.type === 'pinch') {
      const [a, b] = [...pointersRef.current.values()];
      if (!b) return;
      const nextScale = clamp((gesture.startScale * distance(a, b)) / gesture.startDistance, MIN_SCALE, MAX_SCALE);
      const factor = nextScale / gesture.startScale;
      const mid = relativePoint(containerRef.current, (a.x + b.x) / 2, (a.y + b.y) / 2);
      applyView(nextScale, mid.x - (gesture.startMid.x - gesture.originX) * factor, mid.y - (gesture.startMid.y - gesture.originY) * factor);
      return;
    }

    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (Math.abs(dx) + Math.abs(dy) > TAP_SLOP) gesture.moved = true;
    if (gesture.type === 'pan') applyView(viewRef.current.scale, gesture.originX + dx, gesture.originY + dy);
    else if (!gesture.fromPinch) setSwipeX(dx);
  };

  const handlePointerEnd = (event) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.delete(event.pointerId);
    const gesture = gestureRef.current;

    // Lifting one finger of a pinch: continue panning with the other.
    if (pointersRef.current.size === 1 && gesture?.type === 'pinch') {
      const [remaining] = [...pointersRef.current.values()];
      startSinglePointerGesture(remaining.x, remaining.y, { moved: true, fromPinch: true });
      return;
    }
    if (pointersRef.current.size > 0) return;

    gestureRef.current = null;
    setGesturing(false);
    setSwipeX(0);
    if (!gesture) return;

    if (gesture.type === 'swipe' && !gesture.fromPinch) {
      const dx = event.clientX - gesture.startX;
      if (Math.abs(dx) > SWIPE_DISTANCE && event.type === 'pointerup') {
        onSwipe?.(dx < 0 ? 1 : -1);
        return;
      }
    }
    if (!gesture.moved && event.type === 'pointerup') handleTap(event);
  };

  const cursor = zoomed ? (gesturing ? 'grabbing' : 'grab') : 'zoom-in';

  return (
    <div
      ref={containerRef}
      data-viewer-stage=""
      className="relative h-full w-full touch-none select-none overflow-hidden"
      style={{ cursor: failed ? 'default' : cursor }}
      onPointerDown={failed ? undefined : handlePointerDown}
      onPointerMove={failed ? undefined : handlePointerMove}
      onPointerUp={failed ? undefined : handlePointerEnd}
      onPointerCancel={failed ? undefined : handlePointerEnd}
    >
      {failed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-white/70">
          <ImageOff className="h-10 w-10" strokeWidth={1.5} />
          <p className="text-sm">This image is unavailable.</p>
          <a href={getDriveViewUrl(photo)} target="_blank" rel="noopener noreferrer" className="text-sm text-white underline underline-offset-4">
            Try opening it in Google Drive
          </a>
        </div>
      ) : (
        <>
          <div
            className="h-full w-full will-change-transform"
            style={{
              transform: `translate3d(${view.x + swipeX}px, ${view.y}px, 0) scale(${view.scale})`,
              transition: gesturing ? 'none' : 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* The cached gallery thumbnail, blurred, while the high-resolution file loads. */}
            <Turned rotate={photo.rotate}>
            {!loaded && (
              <img
                src={getThumbnailUrl(photo, 640)}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                draggable={false}
                className="absolute inset-0 h-full w-full object-contain opacity-70 blur-lg"
              />
            )}
            <img
              ref={imageRef}
              key={sources[sourceIndex]}
              src={sources[sourceIndex]}
              alt={photo.title}
              referrerPolicy="no-referrer"
              draggable={false}
              onLoad={() => setLoaded(true)}
              onError={() => setSourceIndex((value) => value + 1)}
              className={`relative h-full w-full object-contain transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
            />
            </Turned>
          </div>
          {!loaded && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <LoaderCircle className="h-8 w-8 animate-spin text-white/70" />
            </div>
          )}
        </>
      )}
    </div>
  );
});

export default ZoomableImage;
