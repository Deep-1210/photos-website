import { useId, useState } from 'react';
import { LoaderCircle, PenLine, X } from 'lucide-react';
import { personKey, splitNames } from '../utils/peopleHelpers.js';

/**
 * People tags inside the viewer's details panel.
 * Everyone can click a name to see that person's photos; signed-in editors can add and remove names.
 */
export default function PeopleEditor({ photo, editor, onOpenPerson }) {
  const [value, setValue] = useState('');
  const listId = useId();
  const canEdit = Boolean(editor?.isSignedIn);
  const busy = Boolean(editor?.busyIds?.has(photo.id));
  const people = photo.people || [];
  const tagged = new Set(photo.peopleKeys || []);
  const suggestions = (editor?.suggestions || []).filter((name) => !tagged.has(personKey(name)));

  const add = async (event) => {
    event.preventDefault();
    const names = splitNames(value);
    if (!names.length || busy) return;
    const ok = await editor.addPeople([photo.id], names);
    if (ok) setValue('');
  };

  return (
    <div>
      <span className="flex flex-wrap gap-1.5 pt-0.5">
        {people.map((name, i) => (
          <span key={photo.peopleKeys[i]} className="inline-flex items-center rounded-full bg-white/10 text-xs font-medium text-white">
            <button
              type="button"
              onClick={() => onOpenPerson?.(photo.peopleKeys[i])}
              className={`cursor-pointer rounded-full py-1 transition-colors hover:bg-white/15 ${canEdit ? 'pl-3 pr-1.5' : 'px-3'}`}
              title={`See all photos of ${name}`}
            >
              {name}
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => editor.removePeople([photo.id], photo.peopleKeys[i], name)}
                disabled={busy}
                className="mr-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/20 hover:text-white disabled:opacity-40"
                aria-label={`Remove ${name} from this photo`}
                title={`Remove ${name}`}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </span>
        ))}
        {!people.length && <span className="text-sm text-white/50">{canEdit ? 'No one tagged yet' : 'No one tagged'}</span>}
        {busy && <LoaderCircle className="h-4 w-4 animate-spin self-center text-white/60" />}
      </span>

      {canEdit ? (
        <form onSubmit={add} className="mt-3 flex gap-2">
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="Add people, e.g. Ravi, Anita"
            list={listId}
            disabled={busy}
            autoComplete="off"
            aria-label="Add people to this photo"
            className="h-9 min-w-0 flex-1 rounded-full border border-white/15 bg-white/5 px-3.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
          />
          <datalist id={listId}>
            {suggestions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <button type="submit" disabled={busy || !value.trim()} className="h-9 cursor-pointer rounded-full bg-white px-4 text-xs font-semibold text-stone-900 transition-opacity disabled:cursor-not-allowed disabled:opacity-40">
            Add
          </button>
        </form>
      ) : (
        editor?.enabled && (
          <button
            type="button"
            onClick={editor.signIn}
            disabled={editor.signingIn}
            className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-white/60 underline-offset-4 hover:text-white hover:underline"
          >
            {editor.signingIn ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <PenLine className="h-3.5 w-3.5" />}
            Sign in to edit people
          </button>
        )
      )}
    </div>
  );
}
