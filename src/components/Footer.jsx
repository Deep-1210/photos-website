import { ArrowUp, AtSign, Camera, Download, Globe, Keyboard, LogIn, LogOut, Mail, QrCode } from 'lucide-react';
import { useT } from '../i18n/index.jsx';

// Replace the "#" hrefs with your real profile links.
const SOCIAL_LINKS = [
  { label: 'Instagram', href: '#', icon: Camera },
  { label: 'Website', href: '#', icon: Globe },
  { label: 'Social', href: '#', icon: AtSign },
  { label: 'Email', href: '#', icon: Mail },
];

export default function Footer({ onShareSite, canInstall, onInstall, editor, onShowShortcuts }) {
  const t = useT();
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-line bg-paper">
      <div className="mx-auto flex max-w-7xl flex-col gap-10 px-5 py-14 sm:px-8 md:flex-row md:items-center md:justify-between">
        <div>
          <a href="#home" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-canvas">
              <Camera className="h-4.5 w-4.5" strokeWidth={1.8} />
            </span>
            <span className="font-display text-2xl font-semibold">Memories</span>
          </a>
          <p className="mt-3 max-w-xs text-sm text-muted">{t('Every moment tells a story. Thank you for being part of ours.')}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" onClick={onShareSite} className="btn-ghost py-2">
              <QrCode className="h-4 w-4" />
              {t('Share this site')}
            </button>
            {canInstall && (
              <button type="button" onClick={onInstall} className="btn-ghost py-2">
                <Download className="h-4 w-4" />
                {t('Install app')}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-6 md:items-end">
          <div className="flex gap-2">
            {SOCIAL_LINKS.map(({ label, href, icon: Icon }) => (
              <a
                key={label}
                href={href}
                aria-label={t(label)}
                title={t(label)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-line text-muted transition-all duration-300 hover:-translate-y-0.5 hover:border-muted/50 hover:text-ink"
              >
                <Icon className="h-4 w-4" strokeWidth={1.8} />
              </a>
            ))}
          </div>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="group inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink"
          >
            {t('Back to top')}
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sand transition-transform duration-300 group-hover:-translate-y-1">
              <ArrowUp className="h-4 w-4" />
            </span>
          </button>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted sm:px-8">
          <p>{t('© {year} Memories. All photographs belong to their respective owners.', { year })}</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {onShowShortcuts && (
              <button type="button" onClick={onShowShortcuts} className="inline-flex cursor-pointer items-center gap-1.5 hover:text-ink">
                <Keyboard className="h-3.5 w-3.5" />
                {t('Keyboard shortcuts')}
              </button>
            )}
            {editor?.enabled &&
              (editor.isSignedIn ? (
                <button type="button" onClick={editor.signOut} className="inline-flex cursor-pointer items-center gap-1.5 hover:text-ink">
                  <LogOut className="h-3.5 w-3.5" />
                  {t('Sign out of editing')}
                </button>
              ) : (
                <button type="button" onClick={editor.signIn} disabled={editor.signingIn} className="inline-flex cursor-pointer items-center gap-1.5 hover:text-ink">
                  <LogIn className="h-3.5 w-3.5" />
                  {editor.signingIn ? t('Signing in…') : t('Editor sign in')}
                </button>
              ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
