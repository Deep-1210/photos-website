import { CircleAlert, FolderOpen, Heart, RefreshCw, SearchX, Settings } from 'lucide-react';
import { useT } from '../i18n/index.jsx';

function StateShell({ icon: Icon, tone = 'neutral', title, children, action }) {
  const toneClass = tone === 'error' ? 'bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400' : 'bg-accent-soft text-accent';
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-[2rem] border border-line bg-paper px-8 py-14 text-center shadow-soft">
      <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${toneClass}`}>
        <Icon className="h-6 w-6" strokeWidth={1.8} />
      </span>
      <h3 className="mt-6 font-display text-3xl font-semibold text-ink">{title}</h3>
      <div className="mt-3 text-sm leading-relaxed text-muted">{children}</div>
      {action && <div className="mt-7">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const t = useT();
  return (
    <StateShell
      icon={CircleAlert}
      tone="error"
      title={t('We couldn’t load the photos')}
      action={
        <button type="button" onClick={onRetry} className="btn-primary">
          <RefreshCw className="h-4 w-4" />
          {t('Try again')}
        </button>
      }
    >
      <p>{error?.message ? t(error.message) : t('Something went wrong while contacting Google Drive.')}</p>
    </StateShell>
  );
}

export function UnconfiguredState() {
  const t = useT();
  return (
    <StateShell icon={Settings} title={t('Connect your Google Drive folder')}>
      {/* Setup notes for the site owner; kept in English. */}
      <p lang="en">
        Create a <code className="rounded bg-sand px-1.5 py-0.5 text-ink">.env</code> file in the project root with{' '}
        <code className="rounded bg-sand px-1.5 py-0.5 text-ink">VITE_GOOGLE_API_KEY</code> and{' '}
        <code className="rounded bg-sand px-1.5 py-0.5 text-ink">VITE_DRIVE_FOLDER_ID</code>, then restart the dev server. See the README for step-by-step setup.
      </p>
    </StateShell>
  );
}

export function EmptyState() {
  const t = useT();
  return (
    <StateShell icon={FolderOpen} title={t('No photos yet')}>
      <p>{t('The Drive folder doesn’t contain any images yet. Add some photos to the folder and refresh this page.')}</p>
    </StateShell>
  );
}

export function NoResultsState({ query, onClear }) {
  const t = useT();
  const [before, after] = t('Nothing matches “{query}”. Try a different part of the file name.').split('{query}');
  return (
    <StateShell
      icon={SearchX}
      title={t('No matching photos')}
      action={
        <button type="button" onClick={onClear} className="btn-ghost">
          {t('Clear search')}
        </button>
      }
    >
      <p>
        {before}
        <span className="font-medium text-ink">{query}</span>
        {after}
      </p>
    </StateShell>
  );
}

export function NoFavoritesState({ onBrowseAll }) {
  const t = useT();
  return (
    <StateShell
      icon={Heart}
      title={t('No favorites yet')}
      action={
        <button type="button" onClick={onBrowseAll} className="btn-ghost">
          {t('Browse all photos')}
        </button>
      }
    >
      <p>{t('Tap the heart on any photo to keep it here. Favorites are saved in this browser.')}</p>
    </StateShell>
  );
}
