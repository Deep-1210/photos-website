import { useState } from 'react';
import { LoaderCircle, PenLine } from 'lucide-react';
import { MAX_CAPTION_LENGTH } from '../utils/descriptionHelpers.js';

/** Caption inside the viewer's details panel; signed-in editors can write or change it. */
export default function CaptionEditor({ photo, editor }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(photo.caption || '');
  const canEdit = Boolean(editor?.isSignedIn);
  const busy = Boolean(editor?.busyIds?.has(photo.id));

  const start = () => {
    setValue(photo.caption || '');
    setEditing(true);
  };

  const save = async (event) => {
    event?.preventDefault();
    if (busy) return;
    if (value.trim() === (photo.caption || '').trim()) {
      setEditing(false);
      return;
    }
    const ok = await editor.setCaption(photo.id, value);
    if (ok) setEditing(false);
  };

  if (editing) {
    return (
      <form onSubmit={save}>
        <textarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) save(event);
            if (event.key === 'Escape') {
              event.stopPropagation();
              setEditing(false);
            }
          }}
          rows={3}
          maxLength={MAX_CAPTION_LENGTH}
          autoFocus
          disabled={busy}
          placeholder="What’s happening in this photo?"
          aria-label="Caption"
          className="w-full resize-y rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm leading-relaxed text-white outline-none placeholder:text-white/35 focus:border-white/40"
        />
        <div className="mt-2 flex items-center gap-2">
          <button type="submit" disabled={busy} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-stone-900 disabled:opacity-50">
            {busy && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)} disabled={busy} className="h-8 cursor-pointer rounded-full px-3 text-xs font-medium text-white/70 hover:bg-white/10 hover:text-white">
            Cancel
          </button>
          <span className="ml-auto text-[11px] text-white/35">
            {value.length}/{MAX_CAPTION_LENGTH}
          </span>
        </div>
      </form>
    );
  }

  return (
    <div>
      {photo.caption ? <p className="whitespace-pre-line leading-relaxed">{photo.caption}</p> : <p className="text-white/50">No caption yet</p>}
      {canEdit && (
        <button type="button" onClick={start} className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-white/60 underline-offset-4 hover:text-white hover:underline">
          <PenLine className="h-3.5 w-3.5" />
          {photo.caption ? 'Edit caption' : 'Add a caption'}
        </button>
      )}
    </div>
  );
}
