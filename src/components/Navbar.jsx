import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, Download, Heart, Menu, Moon, Search, Sun, X } from 'lucide-react';

function buildNavLinks(hasAlbums, hasPeople, hasPlaces) {
  return [
    { label: 'Home', href: '#home' },
    { label: 'All Photos', href: '#gallery' },
    { label: 'Events', href: hasAlbums ? '#albums' : '#recent' },
    ...(hasPeople ? [{ label: 'People', href: '#people' }] : []),
    ...(hasPlaces ? [{ label: 'Places', href: '#places' }] : []),
    { label: 'About', href: '#about' },
  ];
}

const iconButtonClass = 'relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-ink transition-colors hover:bg-sand';

const MENU_ANIMATION_MS = 300;

export default function Navbar({ onSearchClick, onFavoritesClick, favoritesCount = 0, hasAlbums = false, hasPeople = false, hasPlaces = false, theme, onToggleTheme, canInstall, onInstall }) {
  const navLinks = useMemo(() => buildNavLinks(hasAlbums, hasPeople, hasPlaces), [hasAlbums, hasPeople, hasPlaces]);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState('#home');

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 12);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Highlight the section currently in view.
  useEffect(() => {
    const sections = navLinks.map((link) => document.querySelector(link.href)).filter(Boolean);
    if (!sections.length || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (visible.length) setActive(`#${visible[0].target.id}`);
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [navLinks]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handleKey = (event) => event.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [menuOpen]);

  // Scroll in JS: when the mobile menu is open, wait for its collapse animation to finish,
  // otherwise the browser cancels the smooth scroll midway.
  const handleNavClick = (event, href) => {
    event.preventDefault();
    const wasMenuOpen = menuOpen;
    setMenuOpen(false);
    window.history.replaceState(null, '', href);
    const scroll = () => document.querySelector(href)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (wasMenuOpen) setTimeout(scroll, MENU_ANIMATION_MS + 40);
    else scroll();
  };

  // Close the mobile menu first (if open), then run the action once it has collapsed.
  const afterMenuCloses = (action) => {
    if (menuOpen) {
      setMenuOpen(false);
      setTimeout(action, MENU_ANIMATION_MS + 40);
    } else {
      action();
    }
  };

  const handleSearch = () => afterMenuCloses(onSearchClick);
  const handleFavorites = () => afterMenuCloses(onFavoritesClick);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-all duration-500 ${
        scrolled || menuOpen ? 'border-b border-line/80 bg-canvas/85 backdrop-blur-xl' : 'border-b border-transparent bg-transparent'
      }`}
    >
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8 lg:h-20" aria-label="Main">
        <a href="#home" className="group flex items-center gap-2.5" onClick={(event) => handleNavClick(event, '#home')}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-canvas shadow-soft transition-transform duration-300 group-hover:rotate-[-6deg]">
            <Camera className="h-4.5 w-4.5" strokeWidth={1.8} />
          </span>
          <span className="font-display text-2xl font-semibold tracking-tight">Memories</span>
        </a>

        <ul className="hidden items-center gap-1 md:flex">
          {navLinks.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                onClick={(event) => handleNavClick(event, link.href)}
                className={`relative rounded-full px-4 py-2 text-sm font-medium transition-colors duration-200 ${
                  active === link.href ? 'text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {link.label}
                {active === link.href && (
                  <motion.span layoutId="nav-active" className="absolute inset-x-4 -bottom-0.5 h-px bg-accent" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />
                )}
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleFavorites}
            className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-ink transition-colors hover:bg-sand"
            aria-label={`Favorites (${favoritesCount})`}
            title="Favorites"
          >
            <Heart className={`h-5 w-5 ${favoritesCount ? 'text-rose-500' : ''}`} fill={favoritesCount ? 'currentColor' : 'none'} strokeWidth={1.8} />
            <AnimatePresence>
              {favoritesCount > 0 && (
                <motion.span
                  key={favoritesCount}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.4, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                  className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-ink px-1 text-[10px] font-semibold text-canvas"
                >
                  {favoritesCount > 99 ? '99+' : favoritesCount}
                </motion.span>
              )}
            </AnimatePresence>
          </button>
          {canInstall && (
            <button type="button" onClick={onInstall} className={`${iconButtonClass} hidden md:flex`} aria-label="Install app" title="Install app">
              <Download className="h-5 w-5" strokeWidth={1.8} />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            className={iconButtonClass}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={theme}
                initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.25 }}
              >
                {theme === 'dark' ? <Sun className="h-5 w-5" strokeWidth={1.8} /> : <Moon className="h-5 w-5" strokeWidth={1.8} />}
              </motion.span>
            </AnimatePresence>
          </button>
          <button
            type="button"
            onClick={handleSearch}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-ink transition-colors hover:bg-sand"
            aria-label="Search photos"
          >
            <Search className="h-5 w-5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-ink transition-colors hover:bg-sand md:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: MENU_ANIMATION_MS / 1000, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden md:hidden"
          >
            <ul className="space-y-1 px-5 pb-6 pt-2">
              {navLinks.map((link, i) => (
                <motion.li key={link.href} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}>
                  <a
                    href={link.href}
                    onClick={(event) => handleNavClick(event, link.href)}
                    className={`block rounded-2xl px-4 py-3 font-display text-2xl transition-colors ${active === link.href ? 'bg-sand text-ink' : 'text-muted hover:bg-sand hover:text-ink'}`}
                  >
                    {link.label}
                  </a>
                </motion.li>
              ))}
              {canInstall && (
                <li>
                  <button
                    type="button"
                    onClick={() => afterMenuCloses(onInstall)}
                    className="mt-2 flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left text-base font-medium text-ink hover:bg-sand"
                  >
                    <Download className="h-5 w-5" />
                    Install Memories app
                  </button>
                </li>
              )}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
