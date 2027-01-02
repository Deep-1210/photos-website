import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Eye, LoaderCircle, RotateCcw, Share2, Sparkles, Trophy, UserRoundSearch, X } from 'lucide-react';
import { ImageStore } from '../video/imageStore.js';
import { loadVideoFonts } from '../video/renderer.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { formatDate, getThumbnailSources } from '../utils/imageHelpers.js';
import FallbackImage from './FallbackImage.jsx';
import { QUIZ_BEST_KEY, REVEAL_MS, buildRounds, countQuizPhotos, pointsFor } from '../games/quiz.js';
import { canvasToJpeg, drawCover, drawEyebrow, readJson, sans, serif, shareOrDownload, useDialog, usePrefersReducedMotion, writeJson } from '../games/shared.js';
import { Choice, GameHeader, Label, primaryButton, secondaryButton } from '../games/ui.jsx';

const ROUND_CHOICES = [5, 10, 20];
const START_ZOOM = 3;
const START_BLUR = 18; // px
const CARD_W = 1080;
const CARD_H = 1350;

const photoAspect = (photo) => {
  const w = Number(photo?.width) || 4;
  const h = Number(photo?.height) || 3;
  const quarter = photo?.rotate === 90 || photo?.rotate === 270;
  const ratio = quarter ? h / w : w / h;
  return Math.min(2.2, Math.max(0.5, ratio));
};

const bestStreakOf = (answers) => {
  let best = 0;
  let run = 0;
  for (const answer of answers) {
    run = answer?.correct ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
};

/** The share card: a collage of round photos, the score and the quiz name. */
function drawScoreCard(ctx, { images, score, correct, total, streak }) {
  ctx.fillStyle = '#141211';
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const x = 60;
  const y = 60;
  const w = CARD_W - 120;
  const h = 840;
  const gap = 14;
  const r = 28;
  const list = images.slice(0, 4);
  if (list.length <= 1) drawCover(ctx, list[0], x, y, w, h, r);
  else if (list.length === 2) {
    const half = (w - gap) / 2;
    drawCover(ctx, list[0], x, y, half, h, r);
    drawCover(ctx, list[1], x + half + gap, y, half, h, r);
  } else if (list.length === 3) {
    const big = (w - gap) * 0.6;
    const small = w - gap - big;
    const halfH = (h - gap) / 2;
    drawCover(ctx, list[0], x, y, big, h, r);
    drawCover(ctx, list[1], x + big + gap, y, small, halfH, r);
    drawCover(ctx, list[2], x + big + gap, y + halfH + gap, small, halfH, r);
  } else {
    const halfW = (w - gap) / 2;
    const halfH = (h - gap) / 2;
    list.forEach((image, index) => drawCover(ctx, image, x + (index % 2) * (halfW + gap), y + Math.floor(index / 2) * (halfH + gap), halfW, halfH, r));
  }

  // a question-mark badge over the collage
  ctx.save();
  ctx.fillStyle = '#f5f0ea';
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 30;
  ctx.beginPath();
  ctx.arc(CARD_W / 2, y + h, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#141211';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = serif(92);
  ctx.fillText('?', CARD_W / 2, y + h + 4);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#d9b38c';
  drawEyebrow(ctx, 'Memories quiz', CARD_W / 2, 1010, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = serif(120);
  ctx.fillText(`${score} points`, CARD_W / 2, 1125, CARD_W - 120);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = sans(36, 500);
  const streakText = streak > 1 ? ` · best streak ${streak}` : '';
  ctx.fillText(`${correct} of ${total} right${streakText}`, CARD_W / 2, 1190, CARD_W - 120);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = serif(40, true);
  ctx.fillText('Who’s in this photo?', CARD_W / 2, 1280);
}

/** "Who's in this photo?" — guess the tagged person while the photo zooms out and sharpens. */
export default function PeopleQuiz({ photos, people, onClose, onToast, onOpenPhoto }) {
  const dialogRef = useDialog(onClose);
  const reduceMotion = usePrefersReducedMotion();
  const available = useMemo(() => countQuizPhotos(photos || [], people || []), [photos, people]);
  const [roundCount, setRoundCount] = useState(10);
  const [phase, setPhase] = useState('intro'); // intro | play | done
  const [rounds, setRounds] = useState([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState([]); // [{ choiceId, correct, points, ms }]
  const [loaded, setLoaded] = useState(false);
  const [bests, setBests] = useState(() => readJson(QUIZ_BEST_KEY, {}));
  const [newBest, setNewBest] = useState(false);
  const [saving, setSaving] = useState(false);

  const frameRef = useRef(null);
  const zoomRef = useRef(null);
  const barRef = useRef(null);
  const pointsRef = useRef(null);
  const startRef = useRef(0);
  const nextRef = useRef(null);
  const statusRef = useRef(null);
  const storeRef = useRef(null);
  const scrollRef = useRef(null);

  useEffect(() => () => storeRef.current?.dispose(), []);

  const round = rounds[index] || null;
  const answer = answers[index] || null;
  const answered = Boolean(answer);
  const total = rounds.length;
  const score = answers.reduce((sum, item) => sum + (item?.points || 0), 0);
  const correctCount = answers.filter((item) => item?.correct).length;
  const bestStreak = bestStreakOf(answers);
  let streak = 0;
  for (let i = answers.length - 1; i >= 0 && answers[i]?.correct; i -= 1) streak += 1;

  const start = useCallback(
    (count = roundCount) => {
      const built = buildRounds(photos || [], people || [], count).map((item) => ({
        ...item,
        focusX: 25 + Math.random() * 50,
        focusY: 25 + Math.random() * 50,
      }));
      if (!built.length) return;
      setRounds(built);
      setAnswers([]);
      setIndex(0);
      setLoaded(false);
      setNewBest(false);
      setPhase('play');
    },
    [photos, people, roundCount],
  );

  // ---- the reveal ----
  const applyReveal = useCallback(
    (progress, transition = false) => {
      const node = zoomRef.current;
      if (!node) return;
      const rest = 1 - progress;
      const zoom = reduceMotion ? 1 : 1 + (START_ZOOM - 1) * rest ** 1.6;
      const blur = START_BLUR * rest ** 1.4;
      node.style.transition = transition && !reduceMotion ? 'transform 0.6s ease-out, filter 0.6s ease-out' : transition ? 'filter 0.3s linear' : 'none';
      node.style.transform = `scale(${zoom.toFixed(4)})`;
      node.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none';
    },
    [reduceMotion],
  );

  // New round: start zoomed in and blurred, before the photo has even loaded.
  useLayoutEffect(() => {
    if (phase !== 'play') return;
    applyReveal(0);
    if (barRef.current) barRef.current.style.transform = 'scaleX(1)';
    if (pointsRef.current) pointsRef.current.textContent = '100';
  }, [phase, index, applyReveal]);

  // A photo already in the browser's cache may be complete before onLoad is attached.
  useEffect(() => {
    if (phase !== 'play' || loaded) return undefined;
    const check = () => {
      const img = frameRef.current?.querySelector('img');
      if (img?.complete && img.naturalWidth > 0) setLoaded(true);
    };
    check();
    const timer = setInterval(check, 250);
    return () => clearInterval(timer);
  }, [phase, index, loaded]);

  useEffect(() => {
    if (phase !== 'play' || !loaded || answered) return undefined;
    startRef.current = performance.now();
    let frame = 0;
    const tick = () => {
      const elapsed = performance.now() - startRef.current;
      const progress = Math.min(1, elapsed / REVEAL_MS);
      applyReveal(progress);
      if (barRef.current) barRef.current.style.transform = `scaleX(${(1 - progress).toFixed(4)})`;
      if (pointsRef.current) pointsRef.current.textContent = String(pointsFor(elapsed));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase, index, loaded, answered, applyReveal]);

  // Warm the cache for the next round's photo.
  useEffect(() => {
    const next = rounds[index + 1];
    if (phase !== 'play' || !next) return;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = getThumbnailSources(next.photo, 800)[0];
  }, [phase, rounds, index]);

  const choose = useCallback(
    (person) => {
      if (phase !== 'play' || !round || answered || !loaded) return;
      const ms = performance.now() - startRef.current;
      const correct = person.id === round.answer.id;
      setAnswers((list) => {
        const copy = [...list];
        copy[index] = { choiceId: person.id, correct, points: correct ? pointsFor(ms) : 0, ms };
        return copy;
      });
      applyReveal(1, true);
    },
    [phase, round, answered, loaded, index, applyReveal],
  );

  const next = useCallback(() => {
    if (!answered) return;
    if (index + 1 < rounds.length) {
      setIndex(index + 1);
      setLoaded(false);
    } else setPhase('done');
  }, [answered, index, rounds.length]);

  useEffect(() => {
    if (answered) nextRef.current?.focus();
  }, [answered]);
  useEffect(() => {
    if (phase !== 'play') return;
    scrollRef.current?.scrollTo?.({ top: 0 });
    statusRef.current?.focus({ preventScroll: true });
  }, [phase, index]);

  // Keyboard: 1–4 answer, Enter → next.
  useEffect(() => {
    if (phase !== 'play') return undefined;
    const handleKey = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (/^[1-9]$/.test(event.key) && round && !answered) {
        const person = round.options[Number(event.key) - 1];
        if (person) {
          event.preventDefault();
          choose(person);
        }
      } else if (event.key === 'Enter' && answered && !event.target?.closest?.('button, a, input, textarea, select')) {
        event.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [phase, round, answered, choose, next]);

  // ---- the end ----
  const savedRef = useRef(false);
  useEffect(() => {
    if (phase !== 'done') {
      savedRef.current = false;
      return;
    }
    if (savedRef.current) return;
    savedRef.current = true;
    const key = String(total);
    const stored = readJson(QUIZ_BEST_KEY, {});
    const previous = stored[key];
    if (!previous || score > previous.score) {
      const updated = { ...stored, [key]: { score, correct: correctCount, total, at: new Date().toISOString() } };
      writeJson(QUIZ_BEST_KEY, updated);
      setBests(updated);
      setNewBest(Boolean(previous));
    }
  }, [phase, total, score, correctCount]);

  const shareScore = async () => {
    setSaving(true);
    try {
      if (!storeRef.current) storeRef.current = new ImageStore({ apiKey: getDriveConfig().apiKey, look: null });
      const store = storeRef.current;
      const ordered = [...rounds.filter((_, i) => answers[i]?.correct), ...rounds.filter((_, i) => !answers[i]?.correct)].map((item) => item.photo);
      const chosen = ordered.slice(0, 4);
      await Promise.all([store.ensure(chosen), loadVideoFonts()]);
      const images = chosen.map((photo) => store.get(photo.id)).filter(Boolean);
      const canvas = document.createElement('canvas');
      canvas.width = CARD_W;
      canvas.height = CARD_H;
      drawScoreCard(canvas.getContext('2d'), { images, score, correct: correctCount, total, streak: bestStreak });
      const blob = await canvasToJpeg(canvas);
      await shareOrDownload(blob, `Memories quiz ${score} points`, {
        title: 'Memories quiz',
        text: `I scored ${score} points (${correctCount}/${total}) on “Who’s in this photo?”`,
        onToast,
      });
    } catch {
      onToast?.('The score card couldn’t be made');
    } finally {
      setSaving(false);
    }
  };

  const seePhoto = (photo) => {
    onClose();
    onOpenPhoto?.(photo);
  };

  const bestFor = (count) => bests?.[String(count)] || null;
  const effectiveCount = Math.min(roundCount, available);

  // ---- render ----
  const subtitle =
    phase === 'play' ? `Round ${index + 1} of ${total} · ${score} points` : phase === 'done' ? `${score} points · ${correctCount} of ${total} right` : 'Guess who’s in the photo before it comes into focus';

  let body;
  if (!available) {
    body = (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-16 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/10">
          <UserRoundSearch className="h-8 w-8" aria-hidden="true" />
        </span>
        <h3 className="font-display text-3xl font-semibold">No one to guess yet</h3>
        <p className="text-sm leading-relaxed text-white/70">
          This quiz uses the names tagged on photos. Tag at least two different people on a few photos (for example <span className="whitespace-nowrap font-medium text-white">People: Ravi, Anita</span>) and come back to play.
        </p>
        <button type="button" onClick={onClose} className={`${secondaryButton} mt-2 max-w-xs`}>
          Close
        </button>
      </div>
    );
  } else if (phase === 'intro') {
    const best = bestFor(effectiveCount);
    body = (
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 px-5 py-10 sm:py-14">
        <div className="text-center">
          <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white/10">
            <UserRoundSearch className="h-8 w-8" aria-hidden="true" />
          </span>
          <h3 className="font-display text-3xl font-semibold sm:text-4xl">Who’s in this photo?</h3>
          <p className="mt-3 text-sm leading-relaxed text-white/70">Each photo starts zoomed in and blurry, then slowly comes into focus. Pick the right person — the sooner you answer, the more points you get.</p>
        </div>
        <section>
          <Label>Rounds</Label>
          <Choice
            label="Number of rounds"
            value={roundCount}
            onChange={setRoundCount}
            options={ROUND_CHOICES.map((count) => ({ key: count, name: `${count}${available < count ? '*' : ''}` }))}
          />
          {available < roundCount && (
            <p className="mt-2 text-[11px] leading-snug text-white/50">
              * Only {available} photo{available === 1 ? ' has' : 's have'} people tagged, so this game has {available} round{available === 1 ? '' : 's'}.
            </p>
          )}
        </section>
        <div className="space-y-3">
          <button type="button" onClick={() => start()} className={primaryButton}>
            Start
            <ArrowRight className="h-4 w-4" />
          </button>
          <p className="text-center text-xs text-white/50">
            {best ? (
              <>
                <Trophy className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />
                Your best for {effectiveCount} rounds: {best.score} points
              </>
            ) : (
              'Keys 1–4 pick an answer, Enter goes to the next photo.'
            )}
          </p>
        </div>
      </div>
    );
  } else if (phase === 'play' && round) {
    const ratio = photoAspect(round.photo);
    body = (
      <div className="flex min-h-full w-full flex-col items-center gap-4 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-center lg:gap-10">
        <div className="flex w-full min-w-0 flex-col items-center gap-3 lg:flex-1">
          <div
            ref={frameRef}
            className="relative overflow-hidden rounded-xl bg-stone-900 shadow-2xl ring-1 ring-white/10"
            style={{ aspectRatio: String(ratio), width: `min(100%, calc(min(52vh, 640px) * ${ratio}))` }}
          >
            <div ref={zoomRef} className="absolute inset-0 will-change-transform" style={{ transformOrigin: `${round.focusX}% ${round.focusY}%` }}>
              <FallbackImage
                key={`${index}-${round.photo.id}`}
                sources={getThumbnailSources(round.photo, 800)}
                rotate={round.photo.rotate || 0}
                alt={answered ? `Photo of ${round.answer.name}` : 'A photo — who is in it?'}
                loading="eager"
                className="absolute inset-0 h-full w-full object-cover"
                onLoad={() => setLoaded(true)}
                onAllFailed={() => setLoaded(true)}
              />
            </div>
            {!loaded && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm">
                <LoaderCircle className="h-7 w-7 animate-spin" aria-hidden="true" />
                Loading photo…
              </div>
            )}
            {answered && (
              <motion.div
                initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className={`absolute right-3 top-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold shadow-lg ${answer.correct ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'}`}
                aria-hidden="true"
              >
                {answer.correct ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                {answer.correct ? `+${answer.points}` : '0'}
              </motion.div>
            )}
          </div>
          <div className="w-full" style={{ maxWidth: `min(100%, calc(min(52vh, 640px) * ${ratio}))` }}>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
              <div ref={barRef} className="h-full origin-left rounded-full bg-white/80" style={{ transform: 'scaleX(1)' }} />
            </div>
            {answered && (
              <p className="mt-2 truncate text-center text-xs text-white/55">
                {[round.photo.title, round.photo.albumName, round.photo.displayDate ? formatDate(round.photo.displayDate, { short: true }) : ''].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>

        <div className="flex w-full max-w-md flex-col gap-4 lg:w-[22rem] lg:flex-none">
          <div className="flex items-baseline justify-between gap-3">
            <p ref={statusRef} tabIndex={-1} className="text-sm font-semibold outline-none">
              Round {index + 1} <span className="font-normal text-white/50">of {total}</span>
            </p>
            <p className="text-xs text-white/55">
              {answered ? (
                <>
                  {streak > 1 && <span className="mr-2 text-amber-300">🔥 {streak} in a row</span>}
                  <span className="tabular-nums">{score} pts</span>
                </>
              ) : (
                <>
                  Worth <span ref={pointsRef} className="tabular-nums font-semibold text-white">100</span> pts
                </>
              )}
            </p>
          </div>
          <div role="group" aria-label="Who’s in this photo? Answers" aria-describedby="quiz-feedback" className="grid grid-cols-2 gap-2.5 lg:grid-cols-1">
            {round.options.map((person, optionIndex) => {
              const isAnswer = person.id === round.answer.id;
              const isChoice = answer?.choiceId === person.id;
              let tone = 'border-white/15 bg-white/5 hover:border-white/40 hover:bg-white/10';
              if (answered && isAnswer) tone = 'border-emerald-400 bg-emerald-500/20 text-white';
              else if (answered && isChoice) tone = 'border-rose-400 bg-rose-500/20 text-white';
              else if (answered) tone = 'border-white/10 bg-white/[0.03] text-white/45';
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => choose(person)}
                  disabled={!loaded || answered}
                  aria-keyshortcuts={String(optionIndex + 1)}
                  aria-label={`${optionIndex + 1}: ${person.name}${answered && isAnswer ? ', the right answer' : answered && isChoice ? ', your answer, wrong' : ''}`}
                  className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition-colors disabled:cursor-default ${tone} ${!loaded && !answered ? 'opacity-60' : ''}`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-[11px] tabular-nums text-white/70" aria-hidden="true">
                    {answered && isAnswer ? <Check className="h-3.5 w-3.5" /> : answered && isChoice ? <X className="h-3.5 w-3.5" /> : optionIndex + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{person.name}</span>
                </button>
              );
            })}
          </div>
          <p id="quiz-feedback" aria-live="polite" className="min-h-5 text-center text-sm text-white/80">
            {answered ? (answer.correct ? `Correct — it’s ${round.answer.name}! +${answer.points} points.` : `Not quite — it’s ${round.answer.name}.`) : ''}
          </p>
          {answered && (
            <button ref={nextRef} type="button" onClick={next} className={primaryButton}>
              {index + 1 < total ? 'Next photo' : 'See my score'}
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    );
  } else if (phase === 'done') {
    const best = bestFor(total);
    body = (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-7 px-5 py-8 sm:py-12">
        <motion.div initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
          {newBest && (
            <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              New personal best!
            </p>
          )}
          <p className="font-display text-6xl font-semibold tabular-nums sm:text-7xl">{score}</p>
          <p className="text-sm uppercase tracking-[0.18em] text-white/50">points</p>
          <dl className="mx-auto mt-6 grid max-w-sm grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/5 px-2 py-3">
              <dt className="text-[11px] text-white/50">Right</dt>
              <dd className="text-lg font-semibold tabular-nums">
                {correctCount}/{total}
              </dd>
            </div>
            <div className="rounded-xl bg-white/5 px-2 py-3">
              <dt className="text-[11px] text-white/50">Best streak</dt>
              <dd className="text-lg font-semibold tabular-nums">{bestStreak}</dd>
            </div>
            <div className="rounded-xl bg-white/5 px-2 py-3">
              <dt className="text-[11px] text-white/50">Your best</dt>
              <dd className="text-lg font-semibold tabular-nums">{best ? best.score : score}</dd>
            </div>
          </dl>
        </motion.div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <button type="button" onClick={() => start(roundCount)} className={primaryButton}>
            <RotateCcw className="h-4 w-4" />
            Play again
          </button>
          <button type="button" onClick={shareScore} disabled={saving} className={secondaryButton}>
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            Share my score
          </button>
        </div>

        <section>
          <Label>Your answers</Label>
          <ol className="divide-y divide-white/10 overflow-hidden rounded-xl border border-white/10">
            {rounds.map((item, i) => {
              const result = answers[i];
              const chosen = item.options.find((person) => person.id === result?.choiceId);
              return (
                <li key={`${i}-${item.photo.id}`} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/5">
                    <FallbackImage sources={getThumbnailSources(item.photo, 160)} rotate={item.photo.rotate || 0} alt="" className="h-full w-full object-cover" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{item.answer.name}</span>
                    <span className="block truncate text-xs text-white/50">{result?.correct ? `Right · +${result.points}` : chosen ? `You said ${chosen.name}` : 'Skipped'}</span>
                  </span>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${result?.correct ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                    {result?.correct ? <Check className="h-3.5 w-3.5" aria-label="Right" /> : <X className="h-3.5 w-3.5" aria-label="Wrong" />}
                  </span>
                  {onOpenPhoto && (
                    <button type="button" onClick={() => seePhoto(item.photo)} className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-white/70 hover:bg-white/10 hover:text-white" aria-label={`See photo of ${item.answer.name}`}>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden min-[400px]:inline">See photo</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
          <button type="button" onClick={() => setPhase('intro')} className="mx-auto mt-4 block cursor-pointer text-xs font-medium text-white/55 underline-offset-2 hover:text-white hover:underline">
            Change the number of rounds
          </button>
        </section>
      </div>
    );
  }

  return (
    <motion.div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Who's in this photo? quiz"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.25 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white outline-none"
    >
      <GameHeader icon={UserRoundSearch} title="Who’s in this photo?" subtitle={subtitle} onClose={onClose} />
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{body}</div>
    </motion.div>
  );
}
