import { createContext, type ComponentChildren } from 'preact';
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { browserLanguages, detectLanguage, localeFor, readChoice, storeChoice, type LanguageChoice } from './detect';
import { createI18n } from './i18n';

const I18nContext = createContext(createI18n('en'));
const ChoiceContext = createContext<[LanguageChoice, (choice: LanguageChoice) => void]>(['auto', () => undefined]);

/** Texts and formats of the active language. */
export const useI18n = () => useContext(I18nContext);
/** The language that the user chose, and a function to change it. */
export const useLanguageChoice = () => useContext(ChoiceContext);

/** A change only renders the texts again. State, loaded data and the address stay as they are. */
export function LanguageProvider({ children }: { children: ComponentChildren }) {
  const [choice, setChoice] = useState(readChoice);
  const [tags, setTags] = useState(browserLanguages);
  useEffect(() => {
    const read = () => setTags(browserLanguages());
    window.addEventListener('languagechange', read);
    return () => window.removeEventListener('languagechange', read);
  }, []);
  const language = choice === 'auto' ? detectLanguage(tags) : choice;
  const locale = localeFor(language, tags);
  const i18n = useMemo(() => createI18n(language, locale), [language, locale]);
  // Before the first paint, so that no text appears with the wrong language.
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const choose = useCallback((next: LanguageChoice) => {
    storeChoice(next);
    setChoice(next);
  }, []);
  const value = useMemo((): [LanguageChoice, typeof choose] => [choice, choose], [choice, choose]);
  return (
    <ChoiceContext.Provider value={value}>
      <I18nContext.Provider value={i18n}>{children}</I18nContext.Provider>
    </ChoiceContext.Provider>
  );
}
