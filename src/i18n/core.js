/**
 * Language state and translation without React, so plain helpers (date formatting, toasts built
 * outside components) can use it too. React code should use `useT()` / `useLanguage()` from
 * './index.jsx', which re-render when the language changes.
 *
 * Keys are the English text itself; `{name}` placeholders are filled from `vars`.
 * A missing translation falls back to the English text.
 */
import hi from './hi.js';
import gu from './gu.js';

export const STORAGE_KEY = 'memories:lang';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'gu', label: 'ગુજરાતી' },
];

const DICTIONARIES = { hi, gu };
// English keeps `undefined` (the browser's own locale), exactly as before.
const LOCALES = { hi: 'hi-IN', gu: 'gu-IN' };

const isSupported = (code) => LANGUAGES.some((language) => language.code === code);

function detectLanguage() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isSupported(saved)) return saved;
  } catch {
    // Storage blocked; fall through to the browser language.
  }
  if (typeof navigator !== 'undefined') {
    const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const tag of preferred) {
      const base = String(tag || '').toLowerCase().split('-')[0];
      if (base === 'hi' || base === 'gu') return base;
      if (base === 'en') return 'en';
    }
  }
  return 'en';
}

let current = typeof window === 'undefined' ? 'en' : detectLanguage();
const listeners = new Set();

function applyToDocument(code) {
  if (typeof document !== 'undefined') document.documentElement.lang = code;
}
applyToDocument(current);

/** The current language code: 'en', 'hi' or 'gu'. */
export function getLanguage() {
  return current;
}

/** The Intl locale for the current language ('hi-IN', 'gu-IN'), or undefined for English (browser default). */
export function getLocale(code = current) {
  return LOCALES[code];
}

export function setLanguage(code) {
  if (!isSupported(code) || code === current) return;
  current = code;
  try {
    window.localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Not remembered next visit; still switches now.
  }
  applyToDocument(code);
  listeners.forEach((listener) => listener(code));
}

/** Call `listener(code)` whenever the language changes. Returns an unsubscribe function. */
export function subscribeLanguage(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function fill(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined || vars[name] === null ? match : String(vars[name])));
}

/** Translate English text into the current language (or `lang`), filling `{name}` placeholders. */
export function translate(english, vars, lang = current) {
  if (english === undefined || english === null) return english;
  const text = String(english);
  const translated = DICTIONARIES[lang]?.[text];
  return fill(typeof translated === 'string' && translated ? translated : text, vars);
}

const numberFormatters = new Map();
/** A number formatted for the current language (same digits as the rest of the site). */
export function formatNumber(value, lang = current) {
  if (!numberFormatters.has(lang)) numberFormatters.set(lang, new Intl.NumberFormat(getLocale(lang)));
  return numberFormatters.get(lang).format(value || 0);
}

/**
 * Pick the singular or plural key by `count` and translate it. `{count}` is filled with the
 * formatted number unless `vars.count` is given.
 *   translatePlural(n, '1 photo', '{count} photos')
 */
export function translatePlural(count, one, other, vars, lang = current) {
  return translate(count === 1 ? one : other, { count: formatNumber(count, lang), ...vars }, lang);
}
