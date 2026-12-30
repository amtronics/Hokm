import { createContext, type PropsWithChildren, useContext, useLayoutEffect, useMemo, useState } from 'react';
import { Icon } from './Icon';

export type Language = 'en' | 'fa';

const preference = 'darbar.lang';
const numbers = { en: new Intl.NumberFormat('en'), fa: new Intl.NumberFormat('fa-IR') };

function savedLanguage(): Language {
  try {
    return window.localStorage.getItem(preference) === 'fa' ? 'fa' : 'en';
  } catch {
    return 'en';
  }
}

function languageTools(language: Language, toggleLanguage: () => void) {
  const fa = language === 'fa';
  return {
    language,
    fa,
    t: (english: string, persian: string) => fa ? persian : english,
    number: numbers[language].format,
    toggleLanguage,
  };
}

const LanguageContext = createContext(languageTools('en', () => {}));

export function LanguageProvider({ children, initialLanguage }: PropsWithChildren<{ initialLanguage?: Language }>) {
  const [language, setLanguage] = useState<Language>(() => initialLanguage ?? savedLanguage());
  const value = useMemo(() => languageTools(language, () => {
    const next = language === 'fa' ? 'en' : 'fa';
    setLanguage(next);
    try {
      window.localStorage.setItem(preference, next);
    } catch {
      // The provider keeps the selection across screens even if storage is blocked.
    }
  }), [language]);

  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = value.fa ? 'rtl' : 'ltr';
    document.title = value.t('Darbar · Persian Card Club', 'دربار · باشگاه بازی‌های ورق ایرانی');
  }, [language, value]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguageToggle({ className = 'secondary' }: { className?: string }) {
  const { fa, toggleLanguage } = useLanguage();
  return (
    <button type="button" className={`language ${className}`} data-language-toggle=""
      lang={fa ? 'en' : 'fa'} dir={fa ? 'ltr' : 'rtl'} onClick={toggleLanguage}>
      <Icon name="globe" />{fa ? 'EN' : 'فارسی'}
    </button>
  );
}
