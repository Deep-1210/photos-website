/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import { LANGUAGES, formatNumber, getLanguage, getLocale, setLanguage, subscribeLanguage, translate, translatePlural } from './core.js';

export { LANGUAGES, formatNumber, getLanguage, getLocale, setLanguage, subscribeLanguage, translate, translatePlural } from './core.js';

const LanguageContext = createContext(null);

// Devanagari and Gujarati fall back to system fonts (the display serif has neither script).
// Their marks sit above and below the line, so give tight display headings a little more room
// and drop the wide letter-spacing used on small all-caps labels, which only suits Latin.
const SCRIPT_CSS = `
:lang(hi) .font-display, :lang(gu) .font-display { line-height: 1.3; letter-spacing: 0; }
:lang(hi) .eyebrow, :lang(gu) .eyebrow, :lang(hi) .tracking-\\[0\\.18em\\], :lang(gu) .tracking-\\[0\\.18em\\] { letter-spacing: 0.04em; }
`;

function injectScriptStyles() {
  if (typeof document === 'undefined' || document.getElementById('memories-i18n-style')) return;
  const style = document.createElement('style');
  style.id = 'memories-i18n-style';
  style.textContent = SCRIPT_CSS;
  document.head.appendChild(style);
}

function useLanguageStore() {
  return useSyncExternalStore(subscribeLanguage, getLanguage, () => 'en');
}

/** Wrap the app once (done in main.jsx). Changing the language re-renders every `useT()` user. */
export function LanguageProvider({ children }) {
  injectScriptStyles();
  const lang = useLanguageStore();
  const value = useMemo(() => ({ lang, setLang: setLanguage, languages: LANGUAGES }), [lang]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

/** { lang, setLang, languages: [{ code, label }] } */
export function useLanguage() {
  const context = useContext(LanguageContext);
  const lang = useLanguageStore();
  return context || { lang, setLang: setLanguage, languages: LANGUAGES };
}

/**
 * `const t = useT();` then `t('Show all {count} albums', { count })`. The English text is the key.
 * Also: `t.plural(count, '1 photo', '{count} photos')`, `t.number(value)`, `t.lang`, `t.locale`.
 */
export function useT() {
  const { lang } = useLanguage();
  const t = useCallback((english, vars) => translate(english, vars, lang), [lang]);
  return useMemo(() => {
    t.plural = (count, one, other, vars) => translatePlural(count, one, other, vars, lang);
    t.number = (value) => formatNumber(value, lang);
    t.lang = lang;
    t.locale = getLocale(lang);
    return t;
  }, [t, lang]);
}
