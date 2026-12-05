import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'ja' | 'en';

const STORAGE_KEY = 'hachi.lang';

function stored(): Lang | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'ja' || v === 'en' ? v : null;
  } catch {
    return null;
  }
}

/**
 * The person's own choice first, then their browser's. A facility's country says nothing about the
 * person at the screen: care teams in Japan include staff who read English more easily than Japanese.
 */
function initial(): Lang {
  const chosen = stored();
  if (chosen) return chosen;
  const preferred = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of preferred) {
    const base = tag?.toLowerCase().split('-')[0];
    if (base === 'ja' || base === 'en') return base;
  }
  return 'en';
}

let current: Lang = initial();
if (typeof document !== 'undefined') document.documentElement.lang = current;

/**
 * Module state rather than context alone, so plain helpers (formatters, labels) can translate too.
 * Changing language remounts the screens (see `App`), so nothing keeps text from the other language.
 */
export function getLang(): Lang {
  return current;
}

/** Picks the text for the current language. Call it while rendering, never at module load. */
export function t<T>(en: T, ja: T): T {
  return current === 'ja' ? ja : en;
}

/** For `Intl` and `toLocale*`, so dates read the way the rest of the page does. */
export function dateLocale(): string {
  return current === 'ja' ? 'ja-JP' : 'en-US';
}

const LangContext = createContext<{ lang: Lang; setLang: (lang: Lang) => void }>({ lang: current, setLang: () => {} });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<Lang>(current);
  const setLang = useCallback((next: Lang) => {
    current = next;
    document.documentElement.lang = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private browsing can refuse storage; the choice still holds until the tab closes.
    }
    setState(next);
  }, []);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

/** One press to the other language, labelled in that language so someone who cannot read this one finds it. */
export function LanguageToggle() {
  const { lang, setLang } = useLang();
  const next: Lang = lang === 'ja' ? 'en' : 'ja';
  return (
    <button
      type="button"
      className="ghost lang-toggle"
      lang={next}
      aria-label={next === 'en' ? 'Switch to English' : '日本語に切り替える'}
      onClick={() => setLang(next)}
    >
      {next === 'en' ? 'English' : '日本語'}
    </button>
  );
}
