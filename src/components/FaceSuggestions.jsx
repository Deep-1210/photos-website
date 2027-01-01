import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, LoaderCircle, ScanFace, Square, X } from 'lucide-react';
import FallbackImage from './FallbackImage.jsx';
import { MATCH_DISTANCE, STRONG_DISTANCE, distance, facesInPhoto, loadFaceEngine } from '../faces/faceEngine.js';
import { getDriveConfig } from '../services/googleDriveService.js';
import { formatCount, getThumbnailSources } from '../utils/imageHelpers.js';
import { lockScroll } from '../utils/scrollLock.js';

const REFERENCE_PHOTOS_PER_PERSON = 15;
const DISMISSED_KEY = 'memories:faces:dismissed';

function loadDismissed() {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

/** Learn each tagged person's face from photos already tagged; returns key → { name, descriptors, crop }. */
async function learnPeople(faceapi, images, apiKey, signal, onProgress) {
  const chosen = new Map(); // photo id → photo
  const perPerson = new Map();
  const ordered = images.filter((photo) => photo.people.length).sort((a, b) => a.people.length - b.people.length);
  for (const photo of ordered) {
    photo.peopleKeys.forEach((key) => {
      const count = perPerson.get(key) || 0;
      if (count < REFERENCE_PHOTOS_PER_PERSON) {
        perPerson.set(key, count + 1);
        chosen.set(photo.id, photo);
      }
    });
  }
  const people = new Map();
  const ensure = (key, name) => {
    if (!people.has(key)) people.set(key, { key, name, descriptors: [], crop: null });
    return people.get(key);
  };
  const crowded = [];
  let done = 0;
  for (const photo of chosen.values()) {
    if (signal.aborted) return people;
    const faces = await facesInPhoto(faceapi, photo, apiKey, signal);
    done += 1;
    onProgress(done, chosen.size);
    if (!faces?.length) continue;
    if (photo.people.length === 1 && faces.length === 1) {
      const person = ensure(photo.peopleKeys[0], photo.people[0]);
      person.descriptors.push(faces[0].descriptor);
      person.crop ||= faces[0].crop;
    } else crowded.push({ photo, faces });
  }
  // Group photos: give each face to the closest tagged person we already know (each person once).
  for (const { photo, faces } of crowded) {
    const pairs = [];
    faces.forEach((face, f) =>
      photo.peopleKeys.forEach((key, p) => {
        const known = people.get(key);
        if (known?.descriptors.length) pairs.push({ f, key, name: photo.people[p], d: Math.min(...known.descriptors.map((ref) => distance(ref, face.descriptor))) });
      }),
    );
    pairs.sort((a, b) => a.d - b.d);
    const usedFaces = new Set();
    const usedPeople = new Set();
    for (const pair of pairs) {
      if (pair.d > STRONG_DISTANCE || usedFaces.has(pair.f) || usedPeople.has(pair.key)) continue;
      usedFaces.add(pair.f);
      usedPeople.add(pair.key);
      ensure(pair.key, pair.name).descriptors.push(faces[pair.f].descriptor);
    }
  }
  return people;
}

/** Suggests people for faces in untagged photos, learnt on this device from the tags you already have. */
export default function FaceSuggestions({ photos, editor, onClose }) {
  const apiKey = getDriveConfig().apiKey;
  const images = useMemo(() => photos.filter((photo) => !photo.isVideo), [photos]);
  const taggedCount = useMemo(() => images.filter((photo) => photo.people.length).length, [images]);
  const untagged = useMemo(() => images.filter((photo) => !photo.people.length), [images]);
  const [scope, setScope] = useState('untagged');
  const [phase, setPhase] = useState('intro'); // intro | loading | learning | scanning | done | error
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [groups, setGroups] = useState([]); // [{ key, name, crop, items: [{ photo, face, d }] }]
  const [unknownFaces, setUnknownFaces] = useState(0);
  const [knownCount, setKnownCount] = useState(0);
  const [errorText, setErrorText] = useState('');
  const [saving, setSaving] = useState(() => new Set());
  const abortRef = useRef(null);
  const dismissedRef = useRef(loadDismissed());

  useEffect(() => lockScroll(), []);
  useEffect(() => () => abortRef.current?.abort(), []);

  const close = useCallback(() => {
    abortRef.current?.abort();
    onClose();
  }, [onClose]);

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [close]);

  const start = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    setErrorText('');
    setGroups([]);
    setUnknownFaces(0);
    try {
      setPhase('loading');
      const faceapi = await loadFaceEngine();
      if (signal.aborted) return;

      setPhase('learning');
      setProgress({ done: 0, total: 0 });
      const people = await learnPeople(faceapi, images, apiKey, signal, (done, total) => setProgress({ done, total }));
      const known = [...people.values()].filter((person) => person.descriptors.length);
      setKnownCount(known.length);
      if (signal.aborted) return;
      if (!known.length) {
        setErrorText('No clear faces were found in the photos you’ve tagged yet. Tag a few photos where one person is clearly visible, then try again.');
        setPhase('error');
        return;
      }

      setPhase('scanning');
      const candidates = (scope === 'all' ? images : untagged).slice().sort((a, b) => (b.displayDate?.getTime() || 0) - (a.displayDate?.getTime() || 0));
      setProgress({ done: 0, total: candidates.length });
      const byPerson = new Map();
      let unknown = 0;
      for (let i = 0; i < candidates.length; i += 1) {
        if (signal.aborted) break;
        const photo = candidates[i];
        const faces = await facesInPhoto(faceapi, photo, apiKey, signal);
        const best = new Map(); // person key → closest face in this photo
        faces?.forEach((face) => {
          let match = null;
          for (const person of known) {
            const d = Math.min(...person.descriptors.map((ref) => distance(ref, face.descriptor)));
            if (d < MATCH_DISTANCE && (!match || d < match.d)) match = { person, d };
          }
          if (!match) {
            unknown += 1;
            return;
          }
          const { person, d } = match;
          if (photo.peopleKeys.includes(person.key) || dismissedRef.current.has(`${photo.id}:${person.key}`)) return;
          if (!best.has(person.key) || d < best.get(person.key).d) best.set(person.key, { photo, face, d });
        });
        best.forEach((item, key) => {
          const person = known.find((entry) => entry.key === key);
          if (!byPerson.has(key)) byPerson.set(key, { key, name: person.name, crop: person.crop, items: [] });
          byPerson.get(key).items.push(item);
        });
        setProgress({ done: i + 1, total: candidates.length });
        if (best.size || i % 10 === 0) {
          setGroups([...byPerson.values()].map((group) => ({ ...group, items: [...group.items].sort((a, b) => a.d - b.d) })).sort((a, b) => b.items.length - a.items.length));
          setUnknownFaces(unknown);
        }
      }
      setGroups([...byPerson.values()].map((group) => ({ ...group, items: [...group.items].sort((a, b) => a.d - b.d) })).sort((a, b) => b.items.length - a.items.length));
      setUnknownFaces(unknown);
      setPhase('done');
    } catch (error) {
      if (error.name === 'AbortError') {
        setPhase('done');
        return;
      }
      setErrorText(error.message?.includes('fetch') ? 'Face recognition couldn’t be downloaded. Check your connection and try again.' : error.message || 'Something went wrong.');
      setPhase('error');
    }
  };

  const removeItems = (key, ids) =>
    setGroups((current) => current.map((group) => (group.key === key ? { ...group, items: group.items.filter((item) => !ids.includes(item.photo.id)) } : group)).filter((group) => group.items.length));

  const accept = async (group, items) => {
    const ids = items.map((item) => item.photo.id);
    setSaving((current) => new Set([...current, ...ids.map((id) => `${id}:${group.key}`)]));
    const ok = await editor.addPeople(ids, [group.name]);
    setSaving((current) => {
      const next = new Set(current);
      ids.forEach((id) => next.delete(`${id}:${group.key}`));
      return next;
    });
    if (ok) removeItems(group.key, ids);
  };

  const reject = (group, item) => {
    dismissedRef.current.add(`${item.photo.id}:${group.key}`);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify([...dismissedRef.current].slice(-5000)));
    } catch {
      // storage full: it just may be suggested again
    }
    removeItems(group.key, [item.photo.id]);
  };

  const busy = phase === 'loading' || phase === 'learning' || phase === 'scanning';
  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const suggestionCount = groups.reduce((sum, group) => sum + group.items.length, 0);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Face suggestions"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] flex flex-col bg-stone-950 text-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <ScanFace className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl font-semibold leading-tight sm:text-2xl">Face suggestions</p>
            <p className="truncate text-xs text-white/55">
              {phase === 'intro' && 'Learns faces from photos you’ve tagged, on this device'}
              {phase === 'loading' && 'Loading face recognition…'}
              {phase === 'learning' && `Learning faces from tagged photos… ${progress.done} of ${progress.total}`}
              {phase === 'scanning' && `Looking for ${formatCount(knownCount)} people… ${formatCount(progress.done)} of ${formatCount(progress.total)} photos`}
              {phase === 'done' && `${formatCount(suggestionCount)} suggestions${unknownFaces ? ` · ${formatCount(unknownFaces)} faces not recognised yet` : ''}`}
              {phase === 'error' && 'Couldn’t finish'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {phase === 'scanning' && (
            <button type="button" onClick={() => abortRef.current?.abort()} className="flex h-10 cursor-pointer items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium hover:bg-white/15">
              <Square className="h-3.5 w-3.5" fill="currentColor" />
              Stop
            </button>
          )}
          <button type="button" onClick={close} className="icon-btn-dark bg-white/10" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>
      {busy && (
        <div className="h-1 bg-white/10">
          <motion.div className="h-full bg-white" animate={{ width: phase === 'loading' ? '8%' : `${Math.max(percent, 3)}%` }} transition={{ duration: 0.3 }} />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {phase === 'intro' && (
          <div className="mx-auto max-w-lg px-6 py-14 text-center">
            <ScanFace className="mx-auto h-12 w-12 text-white/70" strokeWidth={1.4} />
            <h2 className="mt-5 font-display text-3xl font-semibold">Let the site spot who’s who</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/65">
              It studies the faces in the {formatCount(taggedCount)} photos you’ve already tagged, then finds those people in other photos and asks you to confirm. Everything runs in your browser. Photos
              and faces are never uploaded anywhere.
            </p>
            {taggedCount === 0 ? (
              <p className="mt-6 rounded-2xl bg-amber-300/10 p-4 text-sm text-amber-100">Tag a few photos first (one person per photo works best). Suggestions learn from those tags.</p>
            ) : (
              <>
                <div className="mt-7 grid grid-cols-2 gap-2.5 text-left" role="radiogroup" aria-label="Which photos to scan">
                  {[
                    { key: 'untagged', title: 'Untagged photos', text: `${formatCount(untagged.length)} photos with nobody tagged` },
                    { key: 'all', title: 'All photos', text: `${formatCount(images.length)} photos, to find missing tags too` },
                  ].map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      role="radio"
                      aria-checked={scope === option.key}
                      onClick={() => setScope(option.key)}
                      className={`cursor-pointer rounded-2xl border p-3.5 transition-colors ${scope === option.key ? 'border-white bg-white/10' : 'border-white/10 hover:border-white/30'}`}
                    >
                      <span className="block text-sm font-semibold">{option.title}</span>
                      <span className="mt-0.5 block text-xs text-white/55">{option.text}</span>
                    </button>
                  ))}
                </div>
                <button type="button" onClick={start} className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-stone-900 transition-transform hover:scale-[1.01]">
                  <ScanFace className="h-4 w-4" />
                  Start scanning
                </button>
                <p className="mt-3 text-xs text-white/40">The first time, about 12 MB of face recognition is downloaded. Photos scanned once are remembered on this device.</p>
              </>
            )}
          </div>
        )}

        {(phase === 'loading' || (phase === 'learning' && !groups.length)) && (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-sm text-white/70">
            <LoaderCircle className="h-8 w-8 animate-spin" />
            {phase === 'loading' ? 'Loading face recognition…' : 'Learning the faces you’ve tagged…'}
          </div>
        )}

        {phase === 'error' && (
          <div className="mx-auto max-w-md px-6 py-20 text-center">
            <p className="text-sm text-white/75">{errorText}</p>
            <button type="button" onClick={() => setPhase('intro')} className="mt-5 h-11 cursor-pointer rounded-full bg-white/10 px-6 text-sm font-medium hover:bg-white/15">
              Back
            </button>
          </div>
        )}

        {(phase === 'scanning' || phase === 'done') && (
          <div className="mx-auto max-w-5xl space-y-10 px-4 py-6 sm:px-6">
            {!groups.length && (
              <p className="py-16 text-center text-sm text-white/60">
                {phase === 'scanning' ? 'Suggestions will appear here as photos are scanned…' : 'No new suggestions. Tag a few more photos of each person to help it learn.'}
              </p>
            )}
            {groups.map((group) => (
              <section key={group.key}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {group.crop && <img src={group.crop} alt="" className="h-11 w-11 rounded-full object-cover ring-2 ring-white/70" />}
                    <div>
                      <h3 className="text-lg font-semibold">Is this {group.name}?</h3>
                      <p className="text-xs text-white/55">{formatCount(group.items.length)} photos</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => accept(group, group.items)}
                    disabled={editor.busyIds?.size > 0}
                    className="flex h-10 cursor-pointer items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-stone-900 disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    Yes to all {formatCount(group.items.length)}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  <AnimatePresence initial={false}>
                    {group.items.map((item) => {
                      const savingItem = saving.has(`${item.photo.id}:${group.key}`);
                      return (
                        <motion.div
                          key={item.photo.id}
                          layout
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.85 }}
                          className="overflow-hidden rounded-2xl bg-stone-900 ring-1 ring-white/10"
                        >
                          <div className="relative aspect-square">
                            <img src={item.face.crop} alt={`Possible ${group.name}`} className="h-full w-full object-cover" />
                            <span className="absolute bottom-2 right-2 h-12 w-12 overflow-hidden rounded-lg shadow-lg ring-2 ring-stone-900">
                              <FallbackImage sources={getThumbnailSources(item.photo, 160)} rotate={item.photo.rotate} alt="" className="h-full w-full object-cover" />
                            </span>
                            <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${item.d < STRONG_DISTANCE ? 'bg-emerald-400/90 text-emerald-950' : 'bg-amber-300/90 text-amber-950'}`}>
                              {item.d < STRONG_DISTANCE ? 'Likely' : 'Maybe'}
                            </span>
                          </div>
                          <div className="flex">
                            <button type="button" onClick={() => reject(group, item)} disabled={savingItem} className="flex h-11 flex-1 cursor-pointer items-center justify-center text-white/70 hover:bg-white/10 hover:text-white" aria-label={`Not ${group.name}`}>
                              <X className="h-5 w-5" />
                            </button>
                            <button type="button" onClick={() => accept(group, [item])} disabled={savingItem} className="flex h-11 flex-1 cursor-pointer items-center justify-center border-l border-white/10 text-emerald-300 hover:bg-emerald-400/10" aria-label={`Yes, ${group.name}`}>
                              {savingItem ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
                            </button>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
