import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, Eye, Footprints, Hash, LoaderCircle, Puzzle, RotateCcw, Share2, Shuffle, Sparkles, Trophy } from 'lucide-react';
import { ImageStore } from '../video/imageStore.js';
import { loadVideoFonts } from '../video/renderer.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { getThumbnailSources } from '../utils/imageHelpers.js';
import FallbackImage from './FallbackImage.jsx';
import { PUZZLE_BEST_KEY, PUZZLE_SIZES, bestKey, isSolved, shuffleSliding, shuffleSwap, slide, swap, tileForArrow } from '../games/puzzle.js';
import { canvasToJpeg, drawCover, drawEyebrow, formatClock, readJson, sans, serif, shareOrDownload, shuffled, useDialog, usePrefersReducedMotion, writeJson } from '../games/shared.js';
import { Choice, GameHeader, Label, primaryButton, secondaryButton } from '../games/ui.jsx';

const STRIP_LIMIT = 24;
const TILE_IMAGE_MAX = 1200; // px, the square the tiles are cut from
const CARD_W = 1080;
const CARD_H = 1350;
const MODE_NAMES = { sliding: 'Sliding', swap: 'Swap' };
const CONFETTI_COLOURS = ['#f5d08a', '#f59e8b', '#8bd3c7', '#c4b5fd', '#ffffff', '#fca5a5'];

/** Centre-crop the photo to a square JPEG and return an object URL for the tiles' background. */
async function squareUrl(image) {
  const side = Math.min(TILE_IMAGE_MAX, image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  drawCover(canvas.getContext('2d'), image, 0, 0, side, side);
  const blob = await canvasToJpeg(canvas, 0.9);
  return blob ? URL.createObjectURL(blob) : null;
}

function drawSolvedCard(ctx, { image, size, time, moves, mode }) {
  ctx.fillStyle = '#141211';
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const x = 80;
  const y = 80;
  const side = CARD_W - 160;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 40;
  ctx.fillStyle = '#2a2624';
  ctx.fillRect(x, y, side, side);
  ctx.restore();
  drawCover(ctx, image, x, y, side, side, 20);
  // faint puzzle grid over the photo
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 3;
  for (let i = 1; i < size; i += 1) {
    const offset = (side / size) * i;
    ctx.beginPath();
    ctx.moveTo(x + offset, y);
    ctx.lineTo(x + offset, y + side);
    ctx.moveTo(x, y + offset);
    ctx.lineTo(x + side, y + offset);
    ctx.stroke();
  }
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#d9b38c';
  drawEyebrow(ctx, 'Memories photo puzzle', CARD_W / 2, 1100, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = serif(84);
  ctx.fillText(`I solved it in ${time}`, CARD_W / 2, 1195, CARD_W - 120);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = sans(36, 500);
  ctx.fillText(`${size}×${size} · ${moves} move${moves === 1 ? '' : 's'} · ${MODE_NAMES[mode]} puzzle`, CARD_W / 2, 1260, CARD_W - 120);
}

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 36 }, (_, index) => {
        const angle = (index / 36) * Math.PI * 2 + Math.random() * 0.4;
        const distance = 140 + Math.random() * 220;
        return {
          index,
          x: Math.cos(angle) * distance,
          y: Math.sin(angle) * distance - 60,
          rotate: Math.random() * 720 - 360,
          colour: CONFETTI_COLOURS[index % CONFETTI_COLOURS.length],
          delay: Math.random() * 0.15,
          wide: Math.random() > 0.5,
        };
      }),
    [],
  );
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-visible" aria-hidden="true">
      {pieces.map((piece) => (
        <motion.span
          key={piece.index}
          className="absolute left-1/2 top-1/2 block rounded-[2px]"
          style={{ width: piece.wide ? 12 : 7, height: piece.wide ? 7 : 12, background: piece.colour }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.6 }}
          animate={{ x: piece.x, y: [0, piece.y, piece.y + 180], opacity: [1, 1, 0], rotate: piece.rotate, scale: 1 }}
          transition={{ duration: 1.6, delay: piece.delay, ease: 'easeOut', times: [0, 0.45, 1] }}
        />
      ))}
    </div>
  );
}

/** A photo cut into tiles: slide them back into place (15-puzzle style) or swap pairs of tiles. */
export default function PhotoPuzzle({ photos, initialPhoto, onClose, onToast }) {
  const dialogRef = useDialog(onClose);
  const reduceMotion = usePrefersReducedMotion();
  const stills = useMemo(() => {
    const list = (photos || []).filter((photo) => !photo.isVideo);
    if (initialPhoto && !initialPhoto.isVideo && !list.some((photo) => photo.id === initialPhoto.id)) list.unshift(initialPhoto);
    return list;
  }, [photos, initialPhoto]);

  const [photoId, setPhotoId] = useState(() => {
    if (initialPhoto && !initialPhoto.isVideo) return initialPhoto.id;
    return stills[Math.floor(Math.random() * stills.length)]?.id;
  });
  const photo = stills.find((item) => item.id === photoId) || stills[0] || null;

  // A manageable strip of photos to choose from (the chosen one first).
  const [stripIds, setStripIds] = useState(() => {
    const others = shuffled(stills.filter((item) => item.id !== photoId)).slice(0, STRIP_LIMIT - 1);
    return [photoId, ...others.map((item) => item.id)].filter(Boolean);
  });
  const strip = useMemo(() => stripIds.map((id) => stills.find((item) => item.id === id)).filter(Boolean), [stripIds, stills]);

  const [mode, setMode] = useState('sliding');
  const [size, setSize] = useState(3);
  const [game, setGame] = useState(() => ({ order: shuffleSliding(3), moves: 0, startedAt: null, solvedMs: null, selected: null }));
  const [now, setNow] = useState(() => Date.now());
  const [image, setImage] = useState(null);
  const [tileUrl, setTileUrl] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [peek, setPeek] = useState(false);
  const [numbers, setNumbers] = useState(false);
  const [drag, setDrag] = useState(null); // { pos, dx, dy }
  const [bests, setBests] = useState(() => readJson(PUZZLE_BEST_KEY, {}));
  const [newBest, setNewBest] = useState(false);
  const [saving, setSaving] = useState(false);
  const [store] = useState(() => new ImageStore({ apiKey: getDriveConfig().apiKey, look: null }));
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const boardRef = useRef(null);
  const resultRef = useRef(null);

  useEffect(() => () => store.dispose(), [store]);

  // ---- the photo ----
  useEffect(() => {
    if (!photo) return undefined;
    let cancelled = false;
    let url = null;
    setImage(null);
    setTileUrl(null);
    setLoadError(false);
    store
      .ensure([photo])
      .then(async () => {
        if (cancelled) return;
        const ready = store.get(photo.id);
        if (!ready) {
          setLoadError(true);
          return;
        }
        url = await squareUrl(ready);
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (!url) setLoadError(true);
        setImage(ready);
        setTileUrl(url);
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo, store]);

  // ---- the game ----
  const newGame = useCallback((nextMode = mode, nextSize = size) => {
    setGame({ order: nextMode === 'sliding' ? shuffleSliding(nextSize) : shuffleSwap(nextSize), moves: 0, startedAt: null, solvedMs: null, selected: null });
    setNewBest(false);
    setDrag(null);
    dragRef.current = null;
  }, [mode, size]);

  const changeMode = (value) => {
    setMode(value);
    newGame(value, size);
  };
  const changeSize = (value) => {
    setSize(value);
    newGame(mode, value);
  };
  const choosePhoto = (id) => {
    if (id === photo?.id) return;
    setPhotoId(id);
    newGame();
  };
  const shufflePhoto = () => {
    const others = stills.filter((item) => item.id !== photo?.id);
    if (!others.length) return;
    const pick = others[Math.floor(Math.random() * others.length)];
    setPhotoId(pick.id);
    if (!stripIds.includes(pick.id)) setStripIds((ids) => [pick.id, ...ids].slice(0, STRIP_LIMIT));
    newGame();
  };

  const solved = game.solvedMs !== null;
  const ready = Boolean(tileUrl) && !loadError;
  const playable = ready && !solved;
  const blank = size * size - 1;
  const key = bestKey(mode, size);
  const best = bests?.[key] || null;

  useEffect(() => {
    if (!game.startedAt || solved) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [game.startedAt, solved]);

  const elapsed = solved ? game.solvedMs : game.startedAt ? Math.max(0, now - game.startedAt) : 0;

  /** Apply a new arrangement, count moves, start the clock on the first move and notice a solve. */
  const commit = (order, addMoves) => {
    const time = Date.now();
    const startedAt = game.startedAt ?? time;
    const moves = game.moves + addMoves;
    const done = isSolved(order);
    const solvedMs = done ? Math.max(0, time - startedAt) : null;
    setGame({ order, moves, startedAt, solvedMs, selected: null });
    if (done) {
      const stored = readJson(PUZZLE_BEST_KEY, {});
      const previous = stored[key];
      if (!previous || solvedMs < previous.ms) {
        const updated = { ...stored, [key]: { ms: solvedMs, moves, at: new Date().toISOString() } };
        writeJson(PUZZLE_BEST_KEY, updated);
        setBests(updated);
        setNewBest(Boolean(previous));
      }
    }
  };

  const slideAt = (position) => {
    if (!playable || mode !== 'sliding') return;
    const result = slide(game.order, size, position);
    if (result.moved) commit(result.order, result.moved);
  };

  const swapPositions = (a, b) => {
    if (!playable || a === b) return;
    commit(swap(game.order, a, b), 1);
  };

  const tapSwap = (position) => {
    if (!playable) return;
    if (game.selected === null) setGame((current) => ({ ...current, selected: position }));
    else if (game.selected === position) setGame((current) => ({ ...current, selected: null }));
    else swapPositions(game.selected, position);
  };

  const onTileClick = (position) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (mode === 'sliding') slideAt(position);
    else tapSwap(position);
  };

  // drag to swap
  const onPointerDown = (event, position) => {
    if (mode !== 'swap' || !playable || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { id: event.pointerId, pos: position, x: event.clientX, y: event.clientY, moved: false };
  };
  const onPointerMove = (event) => {
    const current = dragRef.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.moved && Math.hypot(dx, dy) < 6) return;
    current.moved = true;
    setDrag({ pos: current.pos, dx, dy });
  };
  const onPointerUp = (event) => {
    const current = dragRef.current;
    if (!current || current.id !== event.pointerId) return;
    dragRef.current = null;
    setDrag(null);
    if (!current.moved) return;
    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
    const target = document
      .elementsFromPoint(event.clientX, event.clientY)
      .map((el) => el.closest?.('[data-pos]'))
      .find((el) => el && boardRef.current?.contains(el) && Number(el.dataset.pos) !== current.pos);
    if (target) swapPositions(current.pos, Number(target.dataset.pos));
  };
  const onPointerCancel = (event) => {
    if (dragRef.current?.id !== event.pointerId) return;
    dragRef.current = null;
    setDrag(null);
  };

  // Keyboard: arrows slide a tile into the gap (sliding) or move between tiles (swap).
  useEffect(() => {
    const handleKey = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || !playable) return;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      if (event.target?.closest?.('input, textarea, select, [role="radiogroup"], [role="slider"]')) return;
      if (mode === 'sliding') {
        const position = tileForArrow(game.order, size, event.key);
        event.preventDefault();
        if (position >= 0) slideAt(position);
        return;
      }
      const focused = event.target?.closest?.('[data-pos]');
      if (!focused || !boardRef.current?.contains(focused)) return;
      event.preventDefault();
      const position = Number(focused.dataset.pos);
      const row = Math.floor(position / size);
      const col = position % size;
      const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
      const nextRow = Math.min(size - 1, Math.max(0, row + step[0]));
      const nextCol = Math.min(size - 1, Math.max(0, col + step[1]));
      boardRef.current.querySelector(`[data-pos="${nextRow * size + nextCol}"]`)?.focus();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  useEffect(() => {
    if (solved) resultRef.current?.focus({ preventScroll: false });
  }, [solved]);

  // ---- share ----
  const share = async () => {
    if (!image) return;
    setSaving(true);
    try {
      await loadVideoFonts();
      const canvas = document.createElement('canvas');
      canvas.width = CARD_W;
      canvas.height = CARD_H;
      const time = formatClock(game.solvedMs || 0);
      drawSolvedCard(canvas.getContext('2d'), { image, size, time, moves: game.moves, mode });
      const blob = await canvasToJpeg(canvas);
      await shareOrDownload(blob, `Photo puzzle ${size}x${size} ${time.replace(/:/g, '-')}`, {
        title: 'Memories photo puzzle',
        text: `I solved it in ${time} · ${size}×${size} · ${game.moves} moves`,
        onToast,
      });
    } catch {
      onToast?.('The image couldn’t be made');
    } finally {
      setSaving(false);
    }
  };

  // ---- render ----
  const positions = useMemo(() => {
    const list = [];
    game.order.forEach((tile, position) => {
      list[tile] = position;
    });
    return list;
  }, [game.order]);
  const tileCount = size * size;
  const gapPx = size >= 5 ? 1.5 : 2;
  const radius = size >= 5 ? 4 : 6;

  const peekHandlers = {
    onPointerDown: (event) => {
      event.preventDefault();
      setPeek(true);
    },
    onPointerUp: () => setPeek(false),
    onPointerLeave: () => setPeek(false),
    onPointerCancel: () => setPeek(false),
    onKeyDown: (event) => {
      if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
        event.preventDefault();
        setPeek(true);
      }
    },
    onKeyUp: (event) => {
      if (event.key === ' ' || event.key === 'Enter') setPeek(false);
    },
    onBlur: () => setPeek(false),
    onContextMenu: (event) => event.preventDefault(),
  };

  if (!photo) {
    return (
      <motion.div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Photo puzzle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white outline-none">
        <GameHeader icon={Puzzle} title="Photo puzzle" subtitle="Put the pieces back together" onClose={onClose} />
        <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="text-sm text-white/70">There are no photos (only videos) to make a puzzle from yet.</p>
          <button type="button" onClick={onClose} className={`${secondaryButton} max-w-xs`}>
            Close
          </button>
        </div>
      </motion.div>
    );
  }

  const status = solved
    ? `Solved in ${formatClock(game.solvedMs)} with ${game.moves} moves`
    : `${size}×${size} ${MODE_NAMES[mode].toLowerCase()} puzzle${photo.title ? ` · ${photo.title}` : ''}`;

  return (
    <motion.div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Photo puzzle"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.25 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white outline-none"
    >
      <GameHeader icon={Puzzle} title="Photo puzzle" subtitle={status} onClose={onClose} />

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden lg:flex-row lg:overflow-hidden">
        <div className="flex min-w-0 flex-col items-center gap-3 p-4 [justify-content:safe_center] sm:p-6 lg:flex-1 lg:overflow-y-auto">
          {/* stats + tools */}
          <div className="flex w-full items-center justify-between gap-2" style={{ maxWidth: 'min(100%, min(62vh, 640px))' }}>
            <div className="flex min-w-0 items-center gap-3 text-sm tabular-nums">
              <span className="flex items-center gap-1.5" title="Time">
                <Clock className="h-4 w-4 text-white/55" aria-hidden="true" />
                <span className="sr-only">Time </span>
                {formatClock(elapsed)}
              </span>
              <span className="flex items-center gap-1.5" title="Moves">
                <Footprints className="h-4 w-4 text-white/55" aria-hidden="true" />
                {game.moves}
                <span className="sr-only"> moves</span>
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-pressed={numbers}
                onClick={() => setNumbers((value) => !value)}
                className={`icon-btn-dark h-9 w-9 ${numbers ? 'bg-white/20' : 'bg-white/5'}`}
                aria-label="Show tile numbers"
                title="Show tile numbers"
              >
                <Hash className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={!ready}
                {...peekHandlers}
                className={`flex h-9 cursor-pointer select-none items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${peek ? 'bg-white text-stone-900' : 'bg-white/10 hover:bg-white/15'}`}
                aria-label="Peek at the photo (hold)"
                title="Hold to see the whole photo"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                Peek
              </button>
              <button type="button" onClick={() => newGame()} disabled={!ready} className="icon-btn-dark h-9 w-9 bg-white/5 disabled:opacity-40" aria-label="Shuffle the tiles again" title="Start over">
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* the board */}
          <div className="relative w-full" style={{ maxWidth: 'min(100%, min(62vh, 640px))' }}>
            <div
              ref={boardRef}
              role="group"
              aria-label={`Puzzle board, ${size} by ${size}${mode === 'sliding' ? '. Arrow keys slide a tile into the gap.' : '. Choose two tiles to swap them.'}`}
              className={`relative aspect-square w-full select-none overflow-hidden rounded-xl bg-stone-900 shadow-2xl ring-1 ring-white/10 ${mode === 'swap' ? 'touch-none' : ''}`}
            >
              {ready &&
                Array.from({ length: tileCount }, (_, tile) => {
                  const isBlank = mode === 'sliding' && tile === blank;
                  if (isBlank && !solved) return null;
                  const position = positions[tile];
                  const row = Math.floor(position / size);
                  const col = position % size;
                  const homeRow = Math.floor(tile / size);
                  const homeCol = tile % size;
                  const selected = mode === 'swap' && game.selected === position;
                  const dragging = drag?.pos === position;
                  const placed = tile === position;
                  return (
                    <button
                      key={tile}
                      type="button"
                      data-pos={position}
                      tabIndex={solved ? -1 : 0}
                      disabled={solved}
                      onClick={() => onTileClick(position)}
                      onPointerDown={(event) => onPointerDown(event, position)}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={onPointerCancel}
                      aria-label={`Tile ${tile + 1}, row ${row + 1} column ${col + 1}${selected ? ', selected' : ''}`}
                      aria-pressed={mode === 'swap' ? selected : undefined}
                      className={`group absolute cursor-pointer outline-none disabled:cursor-default ${dragging ? 'z-10' : selected ? 'z-[5]' : ''}`}
                      style={{
                        left: `${(col * 100) / size}%`,
                        top: `${(row * 100) / size}%`,
                        width: `${100 / size}%`,
                        height: `${100 / size}%`,
                        transition: reduceMotion || dragging ? 'none' : 'left 0.16s ease-out, top 0.16s ease-out',
                        transform: dragging ? `translate(${drag.dx}px, ${drag.dy}px) scale(1.06)` : undefined,
                      }}
                    >
                      <motion.span
                        initial={isBlank && !reduceMotion ? { opacity: 0 } : false}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.6 }}
                        className={`absolute block bg-stone-800 group-focus-visible:ring-4 group-focus-visible:ring-white/80 ${selected ? 'ring-4 ring-amber-300' : ''} ${dragging ? 'shadow-2xl' : ''}`}
                        style={{
                          inset: solved ? 0 : gapPx,
                          borderRadius: solved ? 0 : radius,
                          backgroundImage: `url("${tileUrl}")`,
                          backgroundSize: `${size * 100}% ${size * 100}%`,
                          backgroundPosition: `${(homeCol / (size - 1)) * 100}% ${(homeRow / (size - 1)) * 100}%`,
                          transition: reduceMotion ? 'none' : 'inset 0.4s ease-out, border-radius 0.4s ease-out',
                        }}
                      />
                      {numbers && !solved && (
                        <span className={`pointer-events-none absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 text-[11px] font-semibold tabular-nums leading-5 ${placed ? 'text-emerald-300' : 'text-white'}`} aria-hidden="true">
                          {tile + 1}
                        </span>
                      )}
                    </button>
                  );
                })}

              {ready && peek && <img src={tileUrl} alt="The whole photo" className="pointer-events-none absolute inset-0 z-30 h-full w-full object-cover" draggable={false} />}

              {!ready && !loadError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm">
                  <LoaderCircle className="h-7 w-7 animate-spin" aria-hidden="true" />
                  Preparing photo…
                </div>
              )}
              {loadError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-stone-950/85 p-6 text-center text-sm text-white/80">
                  The photo couldn’t be downloaded from Google Drive. Check your connection, or try another photo.
                  {stills.length > 1 && (
                    <button type="button" onClick={shufflePhoto} className={`${secondaryButton} max-w-[14rem]`}>
                      <Shuffle className="h-4 w-4" />
                      Another photo
                    </button>
                  )}
                </div>
              )}
            </div>
            {solved && !reduceMotion && <Confetti key={game.startedAt} />}
          </div>

          <p className="sr-only" aria-live="polite">
            {solved ? `Solved! ${formatClock(game.solvedMs)}, ${game.moves} moves.${newBest ? ' New best time.' : ''}` : ''}
          </p>

          {solved ? (
            <motion.section
              ref={resultRef}
              tabIndex={-1}
              aria-label="Puzzle solved"
              initial={reduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full rounded-2xl border border-white/10 bg-white/5 p-4 text-center outline-none sm:p-5"
              style={{ maxWidth: 'min(100%, min(62vh, 640px))' }}
            >
              <p className="font-display text-3xl font-semibold">Solved!</p>
              <p className="mt-1 text-sm text-white/70 tabular-nums">
                {formatClock(game.solvedMs)} · {size}×{size} · {game.moves} move{game.moves === 1 ? '' : 's'}
              </p>
              {newBest ? (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  New best time!
                </p>
              ) : (
                best && (
                  <p className="mt-2 text-xs text-white/50">
                    <Trophy className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />
                    Best {MODE_NAMES[mode].toLowerCase()} {size}×{size}: {formatClock(best.ms)}
                  </p>
                )
              )}
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                <button type="button" onClick={() => newGame()} className={primaryButton}>
                  <RotateCcw className="h-4 w-4" />
                  Play again
                </button>
                <button type="button" onClick={share} disabled={saving || !image} className={secondaryButton}>
                  {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
                  Share
                </button>
              </div>
            </motion.section>
          ) : (
            <p className="text-center text-[11px] text-white/45">
              {mode === 'sliding' ? 'Tap a tile next to the gap (or use the arrow keys) to slide it.' : 'Tap two tiles to swap them, or drag one onto another.'}
            </p>
          )}
        </div>

        <aside className="w-full min-w-0 shrink-0 space-y-7 border-t border-white/10 bg-stone-900/60 p-5 sm:p-6 lg:w-[22rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <section>
            <Label>Puzzle type</Label>
            <Choice
              label="Puzzle type"
              value={mode}
              onChange={changeMode}
              options={[
                { key: 'sliding', name: 'Sliding' },
                { key: 'swap', name: 'Swap' },
              ]}
            />
            <p className="mt-2 text-[11px] leading-snug text-white/45">{mode === 'sliding' ? 'The classic: one gap, slide tiles into it.' : 'Like a jigsaw: swap any two tiles.'}</p>
          </section>

          <section>
            <Label>Difficulty</Label>
            <Choice label="Difficulty" value={size} onChange={changeSize} options={PUZZLE_SIZES.map((value) => ({ key: value, name: `${value}×${value}` }))} />
            <p className="mt-2 text-[11px] text-white/45">
              {best ? (
                <>
                  <Trophy className="mr-1 inline h-3 w-3 align-[-1px]" aria-hidden="true" />
                  Best time: {formatClock(best.ms)} ({best.moves} moves)
                </>
              ) : (
                'No best time yet for this one.'
              )}
            </p>
          </section>

          {stills.length > 1 && (
            <section>
              <Label>Photo</Label>
              <PhotoStrip photos={strip} value={photo?.id} onChange={choosePhoto} />
              <button type="button" onClick={shufflePhoto} className={`${secondaryButton} mt-3 h-10`}>
                <Shuffle className="h-4 w-4" />
                Shuffle photo
              </button>
            </section>
          )}
        </aside>
      </div>
    </motion.div>
  );
}

function PhotoStrip({ photos, value, onChange }) {
  const onKeyDown = (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const index = photos.findIndex((item) => item.id === value);
    const next = photos[(index + step + photos.length) % photos.length];
    if (!next) return;
    onChange(next.id);
    event.currentTarget.querySelectorAll('[role="radio"]')[photos.indexOf(next)]?.focus();
  };
  return (
    <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1" role="radiogroup" aria-label="Puzzle photo" onKeyDown={onKeyDown}>
      {photos.map((item, index) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (!photos.some((p) => p.id === value) && index === 0) ? 0 : -1}
            aria-label={item.title || `Photo ${index + 1}`}
            onClick={() => onChange(item.id)}
            className={`relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-lg transition ${selected ? 'ring-2 ring-white ring-offset-2 ring-offset-stone-900' : 'opacity-60 hover:opacity-100'}`}
          >
            <FallbackImage sources={getThumbnailSources(item, 160)} alt="" rotate={item.rotate || 0} className="h-full w-full object-cover" />
          </button>
        );
      })}
    </div>
  );
}
